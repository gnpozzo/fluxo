import { money } from './finance.js';
import { dashboardProjection } from './dashboard-projection.js';
import { dashboardCurrencyView } from './dashboard-currency.js';

// The same projection used in Resumen, kept separate from real movements.
export function projectAccount(account, data, currency, quote, target) {
  if (!data?.success) throw new Error('No se pudo consultar la cuenta.');
  const view = dashboardCurrencyView(data, currency, quote?.rate);
  const projection = dashboardProjection(view.kpis, target);
  return {
    id: account.id_cuenta_principal, name: account.nombre,
    projected: projection.projected, saving: projection.amount,
    pendingRefunds: projection.pendingRefunds,
    incompleteFx: view.usdCardTotal > 0 && view.convertedCount === 0
  };
}
export function simulateAccountTransfer(accounts, from, to, amount) {
  if (from === to || !accounts.some(a => a.id === from) || !accounts.some(a => a.id === to)) throw new Error('Elegí dos cuentas distintas.');
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) throw new Error('Revisá el importe.');
  const rows = accounts.map(a => ({...a, projected:money(a.projected+(a.id===to?value:a.id===from?-value:0))}));
  return {rows,total:money(rows.reduce((sum,a)=>sum+a.projected,0))};
}
