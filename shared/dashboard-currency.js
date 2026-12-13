import { money } from './finance.js';
import { evolution, financialKind, summarize } from './financial-model.js';
import { isCardPurchase } from './operation.js';

const currencyOf = row => row.moneda || 'ARS';
const amountOf = row => Math.abs(Number(row.importe || 0));
const isUsdCardExpense = row =>
  currencyOf(row) === 'USD' && isCardPurchase(row) && financialKind(row) === 'EXPENSE'
  && Number.isFinite(amountOf(row)) && amountOf(row) > 0;

// Only the ARS view converts credit card expenses. Keep the original ledger row
// and retain each installment's account, maturity and payment status.
export function dashboardRows(rows, currency, saleRate) {
  const rate = Number(saleRate);
  const convert = currency === 'ARS' && Number.isFinite(rate) && rate > 0;
  return (rows || []).flatMap(row => {
    if (currencyOf(row) === currency) return [row];
    if (!convert || !isUsdCardExpense(row)) return [];
    const equivalent = money(amountOf(row) * rate);
    return [{
      ...row, moneda: 'ARS', importe: row.importe < 0 ? -equivalent : equivalent,
      cardFx: { rate, original: row }
    }];
  });
}

function applyAvailability(native, totals) {
  const baseAvailable = native.disponible ?? native.resultado ?? 0;
  const extraExpenses = totals.egresos - Math.abs(Number(native.egresos || 0));
  return { ...native, ...totals, disponible: money(baseAvailable - extraExpenses) };
}

export function dashboardCurrencyView(data, currency, saleRate) {
  const source = data.movimientos || [];
  const rows = dashboardRows(source, currency, saleRate);
  const historicalRows = dashboardRows(data.movimientosHistoricos || source, currency, saleRate);
  const native = data.kpisPorMoneda?.[currency] ?? (currency === 'ARS' ? data.kpis : null) ?? summarize(source, currency);
  const nativeHistory = data.evolucionPorMoneda?.[currency] ?? (currency === 'ARS' ? data.evolucionMensual || [] : []);
  const converted = rows.filter(row => row.cardFx);
  const usdCardTotal = currency === 'ARS' ? money(source.filter(isUsdCardExpense).reduce((n, row) => n + amountOf(row), 0)) : 0;

  let history = nativeHistory;
  if (historicalRows.some(row => row.cardFx)) {
    history = evolution(historicalRows, nativeHistory.map(item => item.mes)).map((item, index) =>
      applyAvailability(nativeHistory[index], item));
  }

  return {
    rows, historicalRows, history,
    kpis: converted.length ? applyAvailability(native, summarize(rows, 'ARS')) : { ...native, egresos: Math.abs(native.egresos) },
    usdCardTotal, convertedCardTotal: money(converted.reduce((n, row) => n + amountOf(row), 0)),
    convertedCount: converted.length
  };
}
