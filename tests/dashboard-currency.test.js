import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardCurrencyView, dashboardRows } from '../shared/dashboard-currency.js';
import { summarize, savingAvailability, evolution } from '../shared/financial-model.js';

const jan = '2028-01', feb = '2028-02';
const row = (id, importe, extras = {}) => ({ id_movimiento: id, fecha: jan + '-08', importe, tipo_mov: 'EGRESO', moneda: 'ARS', ...extras });
const expense = (id, importe, extras) => row(id, importe, { moneda: 'USD', id_consumo_tarjeta_origen: id, ...extras });
const january = [
  row('salary', 800000, { tipo_mov: 'INGRESO' }),
  row('ars-card', 12000, { medio_pago: 'Tarjeta de Crédito' }),
  expense('usd-1', 9.99, { pagado: true, cuota_actual: 1, cuota_total: 2 }),
  expense('usd-2', 3.2, { projection_source: 'ESTIMATED' }),
  expense('usd-payment', 13.19, { is_pago_tc: true, id_categoria: 'CAT_PAGO_TC' }),
  expense('usd-internal', 10, { tipo_mov: 'INGRESO', id_categoria: 'CAT_REINTEGRO_TC' }),
  row('usd-debit', 51, { moneda: 'USD', medio_pago: 'Tarjeta de Débito' }),
  row('usd-savings', 42, { moneda: 'USD', id_transfer_ahorro: 'saving' }),
  row('usd-income', 15, { tipo_mov: 'INGRESO', moneda: 'USD' })
];
const ledger = [...january, expense('usd-i2', 9.99, { fecha: feb + '-08', cuota_actual: 2, cuota_total: 2 })];
const reserve = 25000;
const hold = 17000;
function available(summary) {
  return { ...summary, ...savingAvailability(summary, reserve, hold) };
}
const data = {
  movimientos: january,
  movimientosHistoricos: ledger,
  kpisPorMoneda: { ARS: available(summarize(january, 'ARS')), USD: summarize(january, 'USD') },
  evolucionPorMoneda: { ARS: evolution(ledger, [jan, feb]).map(available), USD: evolution(ledger, [jan, feb], 'USD') }
};

test('la vista ARS suma cada consumo USD una vez y conserva asignación, cuota y condición de pago', () => {
  const saleRate = 1500;
  const view = dashboardCurrencyView(data, 'ARS', saleRate);
  const native = data.kpisPorMoneda.ARS;
  assert.equal(view.kpis.ingresos, 800000);
  assert.equal(view.convertedCount, 2);
  assert.equal(view.usdCardTotal, 13.19);
  assert.equal(view.convertedCardTotal, 19785);
  assert.equal(view.kpis.egresos, 31785);
  assert.equal(view.kpis.egresosSaldados, 14985);
  assert.equal(view.kpis.disponible, native.disponible - view.convertedCardTotal);
  assert.equal(view.kpis.reintegrosPendientes, hold);
  assert.equal(view.kpis.ahorroPendiente, reserve);
  const first = view.rows.find(item => item.id_movimiento === 'usd-1');
  assert.equal(first.fecha, jan + '-08');
  assert.equal(first.cuota_total, 2);
  assert.equal(first.moneda, 'ARS');
  assert.equal(first.cardFx.original.moneda, 'USD');
  assert.equal(first.cardFx.original.importe, 9.99);
  assert.equal(first.importe, 14985);
  assert.equal(january[2].importe, 9.99);
  assert.deepEqual(view.rows.map(item => item.id_movimiento), ['salary', 'ars-card', 'usd-1', 'usd-2']);
});

test('la evolución usa el vencimiento de la cuota y recalcula con una nueva cotización', () => {
  const first = dashboardCurrencyView(data, 'ARS', 1500);
  const next = dashboardCurrencyView(data, 'ARS', 1520);
  assert.equal(first.history[0].egresos, 31785);
  assert.equal(first.history[0].estimado, 4800);
  assert.equal(first.history[1].egresos, 14985);
  assert.equal(first.history[1].disponible, -14985 - reserve - hold);
  assert.equal(next.history[1].egresos, 15184.8);
  assert.equal(next.history[1].disponible, -15184.8 - reserve - hold);
  assert.equal(data.evolucionPorMoneda.ARS[1].egresos, 0);
});

test('la vista USD conserva los originales y sin cotización no se aplica un valor ficticio', () => {
  const usd = dashboardCurrencyView(data, 'USD', 1500);
  assert.deepEqual(usd.kpis, data.kpisPorMoneda.USD);
  assert.equal(usd.rows[0], january[2]);
  assert.equal(usd.convertedCount, 0);
  for (const invalid of [null, undefined, -1, 0, Infinity, 'abc']) {
    const unquoted = dashboardCurrencyView(data, 'ARS', invalid);
    assert.equal(unquoted.usdCardTotal, 13.19);
    assert.equal(unquoted.convertedCount, 0);
    assert.deepEqual(unquoted.kpis, data.kpisPorMoneda.ARS);
    assert.deepEqual(unquoted.rows, january.slice(0, 2));
  }
});

test('se redondea cada equivalente en pesos sin cambiar el importe original', () => {
  const input = [expense('round', 0.37)];
  const [converted] = dashboardRows(input, 'ARS', 1500.41);
  assert.equal(converted.importe, 555.15);
  assert.equal(converted.cardFx.original.importe, 0.37);
});
