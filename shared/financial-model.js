import { addMonthsSafe, money, monthBounds, todayArgentina } from './finance.js';
import { operationInfo, isCardPurchase } from './operation.js';
import { ACCOUNT_TRANSFER_KIND } from './account-transfers.js';

// One vocabulary for the ledger, charts, planner and conversational channels.
export function financialKind(row) {
  if (row.account_transfer_id) return ACCOUNT_TRANSFER_KIND;
  const category = row.id_categoria || '';
  const description = String(row.descripcion || '').toLowerCase();
  if (row.is_pago_tc || category === 'CAT_PAGO_TC' || description.startsWith('pago resumen:')) return 'CARD_PAYMENT';
  if (category === 'CAT_REINTEGRO_TC' || description.startsWith('reintegro tc')) return 'INTERNAL';
  if (row.id_transfer_ahorro) return 'SAVING';
  if (row.id_transfer_inversion) return 'INVESTMENT';
  // A credit purchase is consumption even if its category was named Ahorro/Inversión.
  // Actual deposits and investment operations are identified by their source above.
  if (row.tipo_mov !== 'INGRESO' && isCardPurchase(row)) return 'EXPENSE';
  if (category === 'CAT_AHORRO') return 'SAVING';
  if (category === 'CAT_INVERSION') return 'INVESTMENT';
  return row.tipo_mov === 'INGRESO' ? 'INCOME' : 'EXPENSE';
}

// Explicit ledger routes carry no new schema. They describe money already moved,
// not an instruction to move funds. Legacy purchases remain current-account funded.
export const CASH_ROUTES = Object.freeze({
  SAVINGS_BROKER: 'Ahorro ↔ bróker',
  BROKER_INTERNAL: 'Dentro del bróker',
  BROKER_CASH: 'Cuenta corriente ↔ bróker',
});

export function cashDirection(row, kind = financialKind(row)) {
  if (kind === 'SAVING' && row.medio_pago !== CASH_ROUTES.SAVINGS_BROKER)
    return row.tipo_mov === 'EGRESO' ? -1 : 1;
  if (kind === 'INVESTMENT') {
    if (row.medio_pago === CASH_ROUTES.BROKER_INTERNAL) return 0;
    if (row.tipo_mov === 'EGRESO') return -1;
    // Selling a security doesn't release cash to the current account.
    if (row.medio_pago === CASH_ROUTES.BROKER_CASH) return 1;
  }
  return 0;
}

export function effectiveSavingsTarget(plan = {}) {
  return plan?.reserveInformational === true ? 0 : Number(plan?.reserve || 0);
}

export function savingAvailability(summary, target = 0, pendingCcHold = 0) {
  const goal = Math.max(0, Number(target) || 0);
  const scheduledRemainder = money(Math.max(0, goal - summary.reservas));
  const netMoved = money(summary.reservas - summary.retiros);
  const reintegrosPendientes = money(Math.max(0, Number(pendingCcHold) || 0));
  return { ahorroPrevisto: money(goal), ahorroPendiente: scheduledRemainder, reintegrosPendientes,
    ahorroNeto: netMoved, reservaPrevista: money(netMoved + scheduledRemainder),
    disponible: money(summary.resultado - netMoved - scheduledRemainder - reintegrosPendientes) };
}

export function certainty(row, today = todayArgentina()) {
  if (row.pagado) return 'COMMITTED';
  if (row.projection_source) return row.projection_source;
  return String(row.fecha?.value || row.fecha || '').slice(0, 7) > today.slice(0, 7)
    && operationInfo(row).label === 'Recurrente' ? 'ESTIMATED' : 'COMMITTED';
}

export function summarize(rows, currency = 'ARS') {
  const result = { ingresos: 0, egresos: 0, resultado: 0, egresosSaldados: 0, egresosPendientes: 0,
    reservas: 0, retiros: 0, transferencias: 0, transferenciasEntrantes: 0, transferenciasSalientes: 0, pctSaldado: 0, pctPendiente: 0 };
  for (const row of rows || []) {
    if ((row.moneda || 'ARS') !== currency) continue;
    const amount = Math.abs(Number(row.importe || 0));
    const kind = financialKind(row);
    if (kind === 'INCOME') result.ingresos += amount;
    else if (kind === ACCOUNT_TRANSFER_KIND) {
      result[row.tipo_mov==='INGRESO'?'transferenciasEntrantes':'transferenciasSalientes'] += amount;
    } else if (kind === 'EXPENSE') {
      result.egresos += amount;
      result[row.pagado ? 'egresosSaldados' : 'egresosPendientes'] += amount;
    } else {
      result.transferencias += amount;
      const direction = cashDirection(row, kind);
      if (direction !== 0) result[direction < 0 ? 'reservas' : 'retiros'] += amount;
    }
  }
  result.resultado = result.ingresos - result.egresos + result.transferenciasEntrantes - result.transferenciasSalientes;
  result.pctSaldado = result.egresos ? Math.round(result.egresosSaldados / result.egresos * 100) : 0;
  result.pctPendiente = result.egresos ? 100 - result.pctSaldado : 0;
  for (const key of Object.keys(result)) result[key] = money(result[key]);
  return result;
}

export function rollingMonths(month, count = 12) {
  monthBounds(month);
  return Array.from({ length: count }, (_, i) => addMonthsSafe(month + '-01', i).toISOString().slice(0, 7));
}

export function evolution(rows, months, currency = 'ARS', today = todayArgentina()) {
  return months.map(mes => {
    const pool = rows.filter(row => String(row.fecha?.value || row.fecha || '').slice(0, 7) === mes);
    const totals = summarize(pool, currency);
    const expenses = pool.filter(r => (r.moneda || 'ARS') === currency && financialKind(r) === 'EXPENSE');
    const estimado = expenses.filter(r => certainty(r, today) === 'ESTIMATED').reduce((n, r) => n + Number(r.importe), 0);
    return { mes, ...totals, balance: totals.resultado, comprometido: money(totals.egresos - estimado),
      estimado: money(estimado), esProyectado: mes > today.slice(0, 7) };
  });
}

// Persisted installments already represent each maturity: never expand them again.
export function cardProjection(rows, month, currency = 'ARS', today = todayArgentina()) {
  return rollingMonths(month).map(mes => {
    const pool = rows.filter(r => (r.moneda || 'ARS') === currency && String(r.fecha?.value || r.fecha || '').slice(0, 7) === mes);
    const estimated = pool.filter(r => certainty(r, today) === 'ESTIMATED').reduce((n, r) => n + Number(r.importe), 0);
    const total = money(pool.reduce((n, r) => n + Number(r.importe), 0));
    return { mes, total, subtotal_consumos: total, consumos: total, comprometido: money(total - estimated),
      estimado: money(estimated), impuestos: { total_impuestos: 0 }, cobertura: 'Solo consumos registrados; no incluye compras nuevas ni impuestos no informados.' };
  });
}

// A budget is a ceiling, not an additional expense. Fill only the unrecorded remainder.
export function planMonth(rows, plan = {}, currency = 'ARS', today = todayArgentina()) {
  const native = rows.filter(r => (r.moneda || 'ARS') === currency);
  const actual = summarize(native, currency);
  const estimated = native.filter(r => financialKind(r) === 'EXPENSE' && certainty(r, today) === 'ESTIMATED').reduce((n, r) => n + Number(r.importe), 0);
  const budgets = (plan.budgets || []).map(budget => {
    const used = native.filter(r => financialKind(r) === 'EXPENSE' && r.id_categoria === budget.category).reduce((n, r) => n + Number(r.importe), 0);
    return { ...budget, used: money(used), remaining: money(Math.max(0, Number(budget.amount) - used)), deviation: money(Math.max(0, used - Number(budget.amount))) };
  });
  const budgetRemaining = money(budgets.reduce((n, b) => n + b.remaining, 0));
  const extraIncome = money((plan.incomes||[]).reduce((n,item)=>n+Number(item.amount||0),0));
  const income = Math.max(actual.ingresos, Number(plan.income || 0)) + extraIncome;
  const availability = savingAvailability(actual, effectiveSavingsTarget(plan), plan.pendingCcHold);
  const afterPending = income - actual.egresos + actual.transferenciasEntrantes - actual.transferenciasSalientes - budgetRemaining - availability.reintegrosPendientes;
  const reserve = availability.reservaPrevista;
  const scenarios = money((plan.scenarios || []).reduce((n, s) => n + Number(s.amount || 0), 0));
  return { ...actual, ...availability, comprometido: money(actual.egresos - estimated), estimado: money(estimated),
    presupuestado: budgetRemaining, budgets, ingresosVirtuales: extraIncome, baseRegistrada: money(savingAvailability(actual, plan.actualReserve, availability.reintegrosPendientes).disponible), ingresosPrevistos: money(income), reservaPrevista: money(reserve),
    escenarios: scenarios, resultadoPrevisto: money(afterPending),
    margenPlanificado: money(afterPending - reserve),
    margenEscenario: money(afterPending - reserve - scenarios),
    cobertura: budgets.length ? 'Incluye solo categorías presupuestadas y operaciones registradas.' : 'Faltan presupuestos variables; no equivale a dinero disponible.' };
}
