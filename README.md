# Controle de Operações v2 (Supabase)

Branch `v2`. A v1 (branch `main`, GitHub Pages) continua em produção sem
nenhuma alteração durante a migração.

## Arquitetura
- **Frontend** (`frontend/index.html`): mesmo visual/funções da v1 (operações,
  placar/mapa/clock ao vivo, prop progress, POR CASA, CASAS, progressão).
  Camada `frontend/supabase-layer.js`: login (e-mail/senha ou link mágico),
  lê operações/contas do banco do usuário logado, grava edições de volta
  (debounce) e escuta realtime — operação anotada pela Muse a partir de
  print aparece sem deploy.
- **Banco** (`supabase/schema.sql`): `profiles` (role admin/user),
  `operations` (payload jsonb completo + colunas promovidas), `operation_legs`,
  `accounts` (CASAS), `user_settings`, view `daily_profit` (progressão
  calculada do banco, sem planilha).
- **Segurança**: anon key pública no `frontend/config.js`; RLS ligado em tudo,
  isolamento por `user_id` (cada amigo só vê/grava o próprio); admin lê tudo
  (visão geral) mas pelo frontend só grava nas próprias linhas; sem sessão =
  nenhum acesso. `service_role` fica só no cofre da Muse (anotar operação
  do print via API), nunca no frontend/repo.
- **Multiusuário**: amigo cria conta no login; trigger cria profile `user`;
  dados nascem isolados. Cleangelo é promovido a `admin` via SQL.

## Passo a passo para ativar (falta o usuário)
1. Criar projeto grátis em supabase.com (login com GitHub).
2. SQL Editor → colar e rodar `supabase/schema.sql`.
3. Authentication → criar usuário do Cleangelo (e-mail/senha) e rodar o
   `update profiles set role='admin'...` do fim do schema.
4. Passar para a Muse **pelo cofre seguro** (nunca no chat/repo):
   Project URL, anon key e service_role key; e o UUID do usuário admin.
5. Muse preenche `frontend/config.js` (URL + anon key), roda
   `scripts/migrate-to-supabase.mjs` com as chaves via ambiente, roda
   `scripts/test-rls.mjs` (anon vazio + isolamento) e publica a v2 para teste.
6. Só depois de aprovar a v2, trocar o Pages para ela. Até lá, v1 intacta.

## Scripts
- `scripts/extract-v1.mjs` — extrai seed/caixa/simuladas do HTML v1 p/ JSON.
- `scripts/migrate-to-supabase.mjs` — upsert idempotente dos dados no banco
  (operações reais 22–30/12, 342 simuladas marcadas, 16 contas do caixa).
- `scripts/test-totals.mjs` — confere totais vs v1 (29/12 fechado 102,11 USD,
  travado 6,89 Rollins; 30/12 travado 57,18 das duas Muramoto/Yamamoto).
- `scripts/test-rls.mjs` — com URL+anon key: sem login deve voltar vazio;
  opcionalmente com 2 usuários de teste, um não lê o outro.

## Pendências conhecidas da v2
- Progressão de Lucro ainda lê o Apps Script da planilha dentro do código v1;
  a view `daily_profit` já existe — trocar a fonte dela é o próximo passo
  após o banco estar no ar e os totais conferidos lado a lado.
- Exclusão de operação pela tela ainda não propaga delete ao banco (upsert
  apenas); tratar junto com a troca da progressão.
