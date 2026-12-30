// Migra dados-v1.json -> Supabase (rodar 1x, e de novo é idempotente/upsert).
// Uso (chaves SÓ via ambiente/cofre, nunca commitadas):
//   SUPABASE_URL=https://xxxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=... \
//   ADMIN_USER_ID=<uuid do Cleangelo no Auth> \
//   node scripts/migrate-to-supabase.mjs [caminho/dados-v1.json]
import fs from 'node:fs';
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_USER_ID } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !ADMIN_USER_ID) {
  console.error('Faltam SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e/ou ADMIN_USER_ID (via cofre/ambiente).');
  process.exit(2);
}
const path = process.argv[2] || `${process.env.HOME}/workspace/backup-v1-20261230/dados-v1.json`;
const data = JSON.parse(fs.readFileSync(path, 'utf8'));
const H = { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' };
async function upsert(table, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, { method: 'POST', headers: H, body: JSON.stringify(rows.slice(i, i + 200)) });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
  }
  console.log(table, rows.length, 'linhas');
}
import { profitUsd } from './profit.mjs';
const ops = [], legs = [];
for (const [day, list] of Object.entries(data.operationsByDay)) {
  for (const op of list) {
    ops.push({ id: op.id, user_id: ADMIN_USER_ID, day, status: op.status || 'pendente',
      match: op.match, sport: op.sport, market: op.market, game_time: op.gameTime || null,
      surebet_pct: op.surebetPct ?? null, winner_house: op.winnerHouse || null,
      winner_leg_index: op.winnerLegIndex ?? null, final_score: op.finalScore || null,
      simulated: !!op.simulated, profit_usd: profitUsd(op), payload: op });
    (op.legs || []).forEach((l, i) => legs.push({ user_id: ADMIN_USER_ID, operation_id: op.id,
      leg_index: i, house: l.house, selection: l.selection, odd: l.odd, stake: l.stake,
      currency: l.currency, profit: l.profit, profit_currency: l.profitCurrency || l.currency, payload: l }));
  }
}
// Simuladas: guardadas como dias simulados (payload), marcadas simulated=true,
// geradas a partir de SIMULATED_DAYS igual à v1 (pesos em BRL -> USD a 5,70).
for (const [day, lucroBrl, weights] of data.simulatedDays || []) {
  weights.forEach((w, i) => {
    const id = `sim-${day}-${i + 1}`;
    const p = Number((w / 5.70).toFixed(2));
    const payload = { id, match: 'Operação simulada', sport: 'Simulada', market: 'Histórico simulado (aprovado 26/12)',
      gameTime: '', status: 'concluida', simulated: true, winnerLegIndex: 0,
      legs: [{ id: 'l1', house: 'Simulada', selection: 'Simulada', odd: 2, stake: 0, currency: 'USD', profit: p, profitCurrency: 'USD' }] };
    ops.push({ id, user_id: ADMIN_USER_ID, day, status: 'concluida', match: payload.match,
      sport: 'Simulada', market: payload.market, simulated: true, profit_usd: p, payload });
  });
}
const accounts = (data.caixa?.contas || []).map((c, i) => ({ id: c.id, user_id: ADMIN_USER_ID,
  name: c.conta, currency: c.moeda, balance: c.valorOriginal, status: c.status || '', sort_order: i, payload: c }));
await upsert('operations', ops);
await upsert('operation_legs', legs);
await upsert('accounts', accounts);
await upsert('user_settings', [{ user_id: ADMIN_USER_ID,
  settings: { caixaRates: data.caixa?.rates || { USD: 5.72, EUR: 6.19 }, usdBrlOperations: 5.70, monthlyGoalBrl: 10000 } }]);
console.log('Migração concluída. Confira daily_profit: 2026-12-29 fechado ~102,11; 2026-12-30 travado 57,18.');
