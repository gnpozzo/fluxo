import { addMonthsSafe, money, monthBounds, todayArgentina } from './finance.js';
import { operationInfo } from './operation.js';

// One vocabulary for the ledger, charts, planner and conversational channels.
export function financialKind(row) {
  const category = row.id_categoria || '';
  const description = String(row.descripcion || '').toLowerCase();
  if (row.is_pago_tc || category === 'CAT_PAGO_TC' || description.startsWith('pago resumen:')) return 'CARD_PAYMENT';
  if (category === 'CAT_REINTEGRO_TC' || description.startsWith('reintegro tc')) return 'INTERNAL';
  if (row.id_transfer_ahorro || category === 'CAT_AHORRO') return 'SAVING';
  if (row.id_transfer_inversion || category === 'CAT_INVERSION') return 'INVESTMENT';
  return row.tipo_mov === 'INGRESO' ? 'INCOME' : 'EXPENSE';
}

export function certainty(row, today = todayArgentina()) {
  if (row.pagado) return 'COMMITTED';
  if (row.projection_source) return row.projection_source;
  return String(row.fecha?.value || row.fecha || '').slice(0, 7) > today.slice(0, 7)
    && operationInfo(row).label === 'Recurrente' ? 'ESTIMATED' : 'COMMITTED';
}

export function summarize(rows, currency = 'ARS') {
  const result = { ingresos: 0, egresos: 0, resultado: 0, egresosSaldados: 0, egresosPendientes: 0,
    reservas: 0, retiros: 0, transferencias: 0, pctSaldado: 0, pctPendiente: 0 };
  for (const row of rows || []) {
    if ((row.moneda || 'ARS') !== currency) continue;
    const amount = Math.abs(Number(row.importe || 0));
    const kind = financialKind(row);
    if (kind === 'INCOME') result.ingresos += amount;
    else if (kind === 'EXPENSE') {
      result.egresos += amount;
      result[row.pagado ? 'egresosSaldados' : 'egresosPendientes'] += amount;
    } else {
      result.transferencias += amount;
      if (kind === 'SAVING' || kind === 'INVESTMENT') result[row.tipo_mov === 'EGRESO' ? 'reservas' : 'retiros'] += amount;
    }
  }
  result.resultado = result.ingresos - result.egresos;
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
  const income = Math.max(actual.ingresos, Number(plan.income || 0));
  const reserve = Math.max(actual.reservas - actual.retiros, Number(plan.reserve || 0), 0);
  const scenarios = money((plan.scenarios || []).reduce((n, s) => n + Number(s.amount || 0), 0));
  return { ...actual, comprometido: money(actual.egresos - estimated), estimado: money(estimated),
    presupuestado: budgetRemaining, budgets, ingresosPrevistos: money(income), reservaPrevista: money(reserve),
    escenarios: scenarios, resultadoPrevisto: money(income - actual.egresos - budgetRemaining),
    margenPlanificado: money(income - actual.egresos - budgetRemaining - reserve),
    margenEscenario: money(income - actual.egresos - budgetRemaining - reserve - scenarios),
    cobertura: budgets.length ? 'Incluye solo categorías presupuestadas y operaciones registradas.' : 'Faltan presupuestos variables; no equivale a dinero disponible.' };
}
