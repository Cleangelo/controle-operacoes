// Lucro USD da operação: fechada = perna vencedora (se vencedora não-USD, usa
// o equivalente USD declarado na outra perna = menor candidato, igual ao
// total conferido da v1: 29/12 fechado 102,11); pendente = menor perna.
const RATES_USD = { USD: 1, EUR: 1.07, BRL: 1 / 5.70, UAH: 0.022, RUB: 0.012, KRW: 0.00068, SEK: 0.096, HUF: 0.0029, USDT: 1, USDC: 1 };
const toUsd = (v, c) => (Number(v) || 0) * (RATES_USD[String(c || 'USD').toUpperCase()] ?? 1);
export function profitUsd(op) {
  const legs = op.legs || [];
  const cand = legs.filter(l => Number(l.profit)).map(l => toUsd(l.profit, l.profitCurrency || l.currency));
  if (!cand.length) return 0;
  const w = legs[op.winnerLegIndex];
  if (op.status === 'concluida' && w && String(w.profitCurrency || w.currency).toUpperCase() === 'USD')
    return Number(Number(w.profit).toFixed(2));
  // menor candidato, mas preferindo o valor USD declarado quando existe
  const usdLegs = legs.filter(l => Number(l.profit) && String(l.profitCurrency || l.currency).toUpperCase() === 'USD')
    .map(l => Number(l.profit));
  return Number(Math.min(...(usdLegs.length ? usdLegs : cand)).toFixed(2));
}
