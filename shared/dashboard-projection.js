import { money } from './finance.js';

// Reconcile the plan with the amount the ledger already reserved. A simulation
// never writes movements or changes the amount held for uncollected refunds.
export function dashboardProjection(kpis = {}, target, includeRefunds = false) {
  const netSaved = money(Number(kpis.ahorroNeto) || 0);
  const applied = Math.max(0, Number(kpis.ahorroPendiente) || 0);
  const contributions = Math.max(0, Number(kpis.reservas) || 0);
  const amount = Math.max(0, Number(target ?? kpis.ahorroPrevisto) || 0);
  const remaining = money(Math.max(0, amount - contributions));
  const pendingRefunds = money(Math.max(0, Number(kpis.reintegrosPendientes) || 0));
  const base = money(Number(kpis.disponible ?? kpis.resultado ?? 0) + applied);
  return {
    amount: money(amount), base, netSaved, remaining, pendingRefunds,
    projected: money(base - remaining + (includeRefunds ? pendingRefunds : 0)),
  };
}
