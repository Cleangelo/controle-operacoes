// Teste de isolamento RLS. Uso:
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/test-rls.mjs
// Opcional: TEST_USER_A_EMAIL/PASSWORD e TEST_USER_B_EMAIL/PASSWORD
// (usuários de teste; A não pode ler operações de B e vice-versa).
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) { console.error('Faltam SUPABASE_URL/SUPABASE_ANON_KEY'); process.exit(2); }
const anon = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
for (const t of ['operations','accounts','profiles','daily_profit']) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${t}?select=*&limit=5`, { headers: anon });
  const body = await r.json().catch(() => null);
  const empty = Array.isArray(body) && body.length === 0;
  console.log(`anon ${t}: status ${r.status}, linhas ${Array.isArray(body)?body.length:'-'} ${empty||r.status>=400?'OK (sem acesso)':'FALHA: vazou dado sem login!'}`);
  if (!(empty || r.status >= 400)) process.exitCode = 1;
}
async function login(email, password) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method:'POST', headers:{...anon,'Content-Type':'application/json'}, body:JSON.stringify({email,password}) });
  const j = await r.json(); if (!j.access_token) throw new Error('login falhou: '+JSON.stringify(j));
  return j;
}
const { TEST_USER_A_EMAIL, TEST_USER_A_PASSWORD, TEST_USER_B_EMAIL, TEST_USER_B_PASSWORD } = process.env;
if (TEST_USER_A_EMAIL && TEST_USER_B_EMAIL) {
  const a = await login(TEST_USER_A_EMAIL, TEST_USER_A_PASSWORD);
  const b = await login(TEST_USER_B_EMAIL, TEST_USER_B_PASSWORD);
  for (const [name, me, other] of [['A',a,b],['B',b,a]]) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/operations?select=id,user_id&user_id=eq.${other.user.id}`,
      { headers:{ apikey:SUPABASE_ANON_KEY, Authorization:`Bearer ${me.access_token}` } });
    const rows = await r.json();
    console.log(`usuário ${name} lendo operações do outro: ${Array.isArray(rows)?rows.length:'?'} linhas ${rows?.length===0?'OK (isolado)':'FALHA!'}`);
    if (rows?.length) process.exitCode = 1;
  }
}
console.log('Teste RLS concluído.');
