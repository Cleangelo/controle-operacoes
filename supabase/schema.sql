-- Controle de Operações v2 — Supabase schema
-- Rode no SQL Editor do projeto Supabase (uma vez). Idempotente.
-- Segurança: anon key é pública; RLS é a trava. service_role NUNCA no frontend.

create extension if not exists pgcrypto;

-- Perfis: 1 por usuário do Auth. role 'admin' = Cleangelo.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'user' check (role in ('admin','user')),
  created_at timestamptz not null default now()
);

-- Operações: payload jsonb guarda o objeto completo da v1 (legs, boardCols,
-- finalScore etc.) para não perder nenhum campo; colunas promovidas p/ consulta.
create table if not exists public.operations (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,                       -- dia que pegou (não dia do jogo)
  status text not null default 'pendente' check (status in ('pendente','concluida','empate')),
  match text, sport text, market text,
  game_time text,
  surebet_pct numeric,
  winner_house text,
  winner_leg_index int,
  final_score text,
  simulated boolean not null default false,
  profit_usd numeric,                      -- fechado: vencedora; pendente: travado (menor perna)
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists operations_user_day_idx on public.operations(user_id, day);

-- Pernas normalizadas (consulta POR CASA / exposição sem abrir jsonb).
create table if not exists public.operation_legs (
  user_id uuid not null,
  operation_id text not null,
  leg_index int not null,
  house text, selection text,
  odd numeric, stake numeric, currency text,
  profit numeric, profit_currency text,
  payload jsonb not null,
  primary key (user_id, operation_id, leg_index),
  foreign key (user_id, operation_id) references public.operations(user_id,id) on delete cascade
);

-- CASAS / caixa por usuário.
create table if not exists public.accounts (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  currency text not null default 'USD',
  balance numeric not null default 0,
  status text not null default '',
  sort_order int not null default 0,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Config por usuário (cotações caixa, meta, taxa USD/BRL operações...).
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- updated_at automático
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists operations_touch on public.operations;
create trigger operations_touch before update on public.operations
  for each row execute function public.touch_updated_at();
drop trigger if exists accounts_touch on public.accounts;
create trigger accounts_touch before update on public.accounts
  for each row execute function public.touch_updated_at();

-- Perfil automático ao criar usuário no Auth (amigos entram como 'user').
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id,email) values (new.id,new.email)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helper admin (security definer p/ não recursar em RLS de profiles).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid() and role='admin')
$$;

-- ===== RLS: isolamento total por user_id; admin lê tudo (visão geral),
-- mas só grava nas próprias linhas pelo frontend. service_role ignora RLS
-- (usada só pela Muse via cofre, p/ anotar operação do print). =====
alter table public.profiles enable row level security;
alter table public.operations enable row level security;
alter table public.operation_legs enable row level security;
alter table public.accounts enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid() and role = (select role from public.profiles where id=auth.uid()));

drop policy if exists operations_owner on public.operations;
create policy operations_owner on public.operations
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());
-- Nota: admin SELECT em tudo vem do using acima; INSERT/UPDATE/DELETE de
-- linha alheia é barrado pelo with check (user_id precisa ser o próprio).

drop policy if exists legs_owner on public.operation_legs;
create policy legs_owner on public.operation_legs
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

drop policy if exists accounts_owner on public.accounts;
create policy accounts_owner on public.accounts
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

drop policy if exists settings_owner on public.user_settings;
create policy settings_owner on public.user_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Sem sessão (anon): nenhuma policy concede acesso => lista vazia/negado.
revoke all on public.profiles, public.operations, public.operation_legs,
  public.accounts, public.user_settings from anon;
grant select, insert, update, delete on public.profiles, public.operations,
  public.operation_legs, public.accounts, public.user_settings to authenticated;

-- Progressão calculada do banco (sem planilha): lucro por dia/usuário.
create or replace view public.daily_profit with (security_invoker = true) as
select user_id, day,
  count(*) filter (where status <> 'empate') as operations_count,
  coalesce(sum(profit_usd) filter (where status='concluida'),0) as closed_profit_usd,
  coalesce(sum(profit_usd) filter (where status='pendente'),0) as locked_profit_usd,
  coalesce(sum(profit_usd) filter (where status <> 'empate'),0) as total_profit_usd
from public.operations group by user_id, day;
grant select on public.daily_profit to authenticated;

-- Depois de criar o usuário do Cleangelo no Auth, promover a admin:
-- update public.profiles set role='admin', display_name='Cleangelo'
-- where email = '<email dele>';
