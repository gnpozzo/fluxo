import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardProjection } from '../shared/dashboard-projection.js';
import { savingAvailability } from '../shared/financial-model.js';

const summary = { resultado: 3200000, reservas: 0, retiros: 0 };
const refund = 500000;
const goal = 2800000;

test('una meta mensual informativa descuenta solamente en la proyección', () => {
  const kpis = { ...summary, ...savingAvailability(summary, 0, refund) };
  assert.equal(kpis.disponible, 2700000);
  assert.equal(dashboardProjection(kpis, goal).projected, -100000);
  assert.equal(dashboardProjection(kpis, goal, true).projected, 400000);
  assert.equal(kpis.disponible, 2700000);
});

test('un aporte real reduce el resto de la meta sin descontarse dos veces', () => {
  const funded = { ...summary, reservas: 1000000 };
  const done = { ...summary, reservas: goal };
  for (const actual of [funded, done]) {
    for (const applied of [0, goal]) {
      const kpis = { ...actual, ...savingAvailability(actual, applied, refund) };
      assert.equal(dashboardProjection(kpis, goal).projected, -100000);
      assert.equal(dashboardProjection(kpis, goal).remaining, goal - actual.reservas);
    }
  }
});

test('un retiro recupera disponibilidad y quitar la proyección conserva los aportes', () => {
  const partial = { ...summary, reservas: 1000000, retiros: 250000 };
  const kpis = { ...partial, ...savingAvailability(partial, goal, refund) };
  const sim = dashboardProjection(kpis, 0);
  assert.equal(sim.netSaved, 750000);
  assert.equal(sim.remaining, 0);
  assert.equal(sim.projected, 1950000);
});
