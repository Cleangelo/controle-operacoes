// Camada Supabase v2 — injetada no index.html (mesmo visual/funções da v1:
// placar, mapa, clock, prop progress continuam do código v1).
// Config: preencher window.__SUPABASE_CONFIG__ em config.js (URL + anon key
// pública). service_role NUNCA aqui. Sem config/sessão: banner claro e
// fallback somente-leitura com a seed embutida (não grava nada).
(function () {
  const cfg = window.__SUPABASE_CONFIG__ || {};
  const banner = (msg, color) => {
    const d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText = `position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;background:${color||'#7c2d12'};color:#fff;padding:10px 12px;border-radius:10px;font:13px system-ui;text-align:center`;
    document.body.appendChild(d); return d;
  };
  if (!cfg.url || !cfg.anonKey) {
    document.addEventListener('DOMContentLoaded', () =>
      banner('v2 aguardando Supabase: preencha frontend/config.js (URL + anon key). Mostrando seed da v1, somente leitura.'));
    return;
  }
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey);
  window.__sb = sb;
  async function requireSession() {
    const { data } = await sb.auth.getSession();
    if (data.session) return data.session;
    // Overlay de login (e-mail/senha ou link mágico)
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(10,15,22,.94);display:flex;align-items:center;justify-content:center';
    ov.innerHTML = `<div style="background:#16202b;border:1px solid #3a4a5c;border-radius:14px;padding:22px;width:min(92vw,360px);color:#fff;font-family:system-ui">
      <h2 style="margin:0 0 6px;font-size:18px">Controle de Operações</h2>
      <p style="margin:0 0 14px;font-size:13px;opacity:.8">Entre para ver suas operações. Cada usuário só enxerga as próprias.</p>
      <input id="sb-email" type="email" placeholder="E-mail" style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:11px;border-radius:9px;border:1px solid #3a4a5c;background:#0f1722;color:#fff;font-size:16px">
      <input id="sb-pass" type="password" placeholder="Senha" style="width:100%;box-sizing:border-box;margin-bottom:10px;padding:11px;border-radius:9px;border:1px solid #3a4a5c;background:#0f1722;color:#fff;font-size:16px">
      <button id="sb-login" style="width:100%;padding:12px;border:0;border-radius:9px;background:#0d9488;color:#fff;font-weight:700">Entrar</button>
      <button id="sb-magic" style="width:100%;padding:10px;margin-top:8px;border:1px solid #3a4a5c;border-radius:9px;background:transparent;color:#fff">Receber link mágico por e-mail</button>
      <p id="sb-err" style="color:#fda4af;font-size:13px;min-height:16px"></p></div>`;
    document.body.appendChild(ov);
    const err = ov.querySelector('#sb-err');
    ov.querySelector('#sb-login').onclick = async () => {
      const { error } = await sb.auth.signInWithPassword({
        email: ov.querySelector('#sb-email').value.trim(),
        password: ov.querySelector('#sb-pass').value });
      if (error) err.textContent = error.message; else location.reload();
    };
    ov.querySelector('#sb-magic').onclick = async () => {
      const { error } = await sb.auth.signInWithOtp({
        email: ov.querySelector('#sb-email').value.trim(),
        options: { emailRedirectTo: location.href } });
      err.textContent = error ? error.message : 'Link enviado, confira seu e-mail.';
    };
    return null;
  }
  const RATES = { USD:1, EUR:1.07, BRL:1/5.70, UAH:.022, RUB:.012, KRW:.00068, USDT:1, USDC:1 };
  const profitUsd = op => {
    const legs = op.legs || [];
    const usd = legs.filter(l => Number(l.profit) && String(l.profitCurrency||l.currency).toUpperCase()==='USD').map(l=>Number(l.profit));
    const w = legs[op.winnerLegIndex];
    if (op.status==='concluida' && w && String(w.profitCurrency||w.currency).toUpperCase()==='USD') return Number(w.profit);
    if (usd.length) return Math.min(...usd);
    const cand = legs.filter(l=>Number(l.profit)).map(l=>Number(l.profit)*(RATES[String(l.profitCurrency||l.currency).toUpperCase()]??1));
    return cand.length ? Math.min(...cand) : 0;
  };
  async function pull(session) {
    const uid = session.user.id;
    const [{ data: ops, error: e1 }, { data: accs }, { data: set }] = await Promise.all([
      sb.from('operations').select('*').eq('user_id', uid).order('day'),
      sb.from('accounts').select('*').eq('user_id', uid).order('sort_order'),
      sb.from('user_settings').select('*').eq('user_id', uid).maybeSingle(),
    ]);
    if (e1) { banner('Erro ao ler do banco: ' + e1.message); return; }
    const byDay = {};
    (ops || []).forEach(r => { (byDay[r.day] = byDay[r.day] || []).push(r.payload); });
    const stamp = JSON.stringify(Object.keys(byDay).sort()) + ':' + (ops||[]).length + ':' +
      Math.max(0, ...(ops||[]).map(r => Date.parse(r.updated_at)||0));
    if (localStorage.getItem('sb_v2_stamp') !== stamp) {
      localStorage.setItem('surebets_operations_by_day_v1', JSON.stringify(byDay));
      if (accs?.length) localStorage.setItem('surebets_caixa_contas_v1',
        JSON.stringify(accs.map(a => a.payload?.conta ? a.payload :
          { id:a.id, conta:a.name, moeda:a.currency, valorOriginal:a.balance, status:a.status })));
      if (set?.settings?.caixaRates) localStorage.setItem('surebets_caixa_rates_v1', JSON.stringify(set.settings.caixaRates));
      localStorage.setItem('sb_v2_stamp', stamp);
      location.reload(); return;
    }
    // Push: edições na tela (localStorage) sobem pro banco, debounced.
    let timer = null;
    const origSet = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k, v) => {
      origSet(k, v);
      if (!['surebets_operations_by_day_v1','surebets_caixa_contas_v1'].includes(k)) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const days = JSON.parse(localStorage.getItem('surebets_operations_by_day_v1') || '{}');
          const rows = [];
          Object.entries(days).forEach(([day, list]) => (list||[]).forEach(op => rows.push({
            id: op.id, user_id: uid, day, status: op.status||'pendente', match: op.match,
            sport: op.sport, market: op.market, game_time: op.gameTime||null,
            surebet_pct: op.surebetPct ?? null, winner_house: op.winnerHouse||null,
            winner_leg_index: op.winnerLegIndex ?? null, final_score: op.finalScore||null,
            simulated: !!op.simulated, profit_usd: profitUsd(op), payload: op })));
          if (rows.length) await sb.from('operations').upsert(rows);
          const contas = JSON.parse(localStorage.getItem('surebets_caixa_contas_v1') || '[]');
          if (contas.length) await sb.from('accounts').upsert(contas.map((c,i)=>({
            id:c.id, user_id:uid, name:c.conta, currency:c.moeda, balance:c.valorOriginal,
            status:c.status||'', sort_order:i, payload:c })));
        } catch (e) { console.warn('sync v2', e); }
      }, 1200);
    };
    // Realtime: operação anotada pela Muse (print) aparece sem deploy.
    sb.channel('ops-' + uid)
      .on('postgres_changes', { event:'*', schema:'public', table:'operations', filter:`user_id=eq.${uid}` },
        () => { localStorage.removeItem('sb_v2_stamp'); pull(session); })
      .subscribe();
  }
  document.addEventListener('DOMContentLoaded', async () => {
    const session = await requireSession();
    if (session) pull(session);
  });
})();
