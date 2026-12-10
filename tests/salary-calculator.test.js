import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateSalary, calculateVacationBonus, normalizeSalaryPreset, parseSalaryNumber } from '../shared/salary-calculator.js';

const base = {
  salary: 1000, seniorityRate: 10, meals: 100, agreementExtra: 50, association: 40,
  nursery: 25, connectivity: 20, mutual: 5, amtra: 3, mealDeduction: 7,
  complementaryRate: 2, unionRate: 1, contributionCap: 1000,
};
const cents = value => Math.round(value * 100);

test('salary worksheet compares a complete receipt and additive, non-compounding stages', () => {
  const { baseline, stages: [first, second] } = calculateSalary(base, [
    { increase: 4 },
    { increase: 4, overrides: { nursery: 0, mutual: 0, complementaryRate: 1 } },
  ]);
  assert.deepEqual(baseline.remunerative, { salary: 1000, seniority: 100, meals: 100, agreementExtra: 50, association: 40 });
  assert.deepEqual(baseline.nonRemunerative, { nursery: 25, connectivity: 20 });
  assert.equal(baseline.withContributions, 1290);
  assert.equal(baseline.withoutContributions, 45);
  assert.equal(baseline.complementaryBase, 1140);
  assert.equal(cents(baseline.totalDeductions), 27000);
  assert.equal(cents(baseline.net), 106500);
  assert.deepEqual(first.increaseByConcept, { salary: 40, seniority: 4, meals: 4, agreementExtra: 2 });
  assert.deepEqual(second.increaseByConcept, first.increaseByConcept);
  assert.equal(second.cumulativeRate, 8);
  assert.equal(second.remunerative.salary, 1080);
  assert.equal(second.remunerative.association, 40);
  assert.equal(second.grossIncreaseThisStage, 50);
  assert.equal(cents(first.net), 110512);
  assert.equal(cents(second.net), 113752);
  assert.equal(cents(second.netChange), 7252);
});

test('empty stage fields inherit the original receipt, not another stage; zero is explicit', () => {
  const { stages: [first, second] } = calculateSalary(base, [
    { increase: 4, overrides: { association: 0, amtra: 0, connectivity: null, otherDeduction: 33, unionRate: 0 } },
    { increase: null },
  ]);
  assert.equal(first.remunerative.association, 0);
  assert.equal(first.deductions.amtra, 0);
  assert.equal(first.deductions.otherDeduction, 33);
  assert.equal(first.deductions.union, 0);
  assert.equal(first.nonRemunerative.connectivity, 20);
  assert.equal(second.cumulativeRate, 4);
  assert.equal(second.remunerative.association, 40);
  assert.equal(second.deductions.amtra, 3);
  assert.equal(second.deductions.otherDeduction, 0);
});

test('optional cap only changes the three standard contributions, not other bases', () => {
  const uncapped = calculateSalary(base);
  const capped = calculateSalary(base, [{ increase: 4, overrides: { contributionCap: 1100 } }], { capEnabled: true });
  assert.equal(uncapped.baseline.contributionBase, 1290);
  assert.equal(capped.baseline.contributionBase, 1000);
  assert.equal(capped.stages[0].contributionBase, 1100);
  assert.deepEqual(
    Object.fromEntries(['pension', 'healthcare', 'healthInsurance'].map(key => [key, capped.baseline.deductions[key]])),
    { pension: 110, healthcare: 30, healthInsurance: 30 },
  );
  assert.equal(capped.baseline.deductions.complementary, uncapped.baseline.deductions.complementary);
  assert.equal(capped.baseline.deductions.union, uncapped.baseline.deductions.union);
  assert.throws(() => calculateSalary({ salary: 1000 }, [], { capEnabled: true }), /tope/);
});

test('Argentine currency inputs and invalid values are not treated as zero', () => {
  assert.equal(parseSalaryNumber(' 1.234.567,89 '), 1234567.89);
  assert.equal(parseSalaryNumber('8.000'), 8000);
  assert.equal(parseSalaryNumber('8000.59'), 8000.59);
  assert.equal(parseSalaryNumber('4,5'), 4.5);
  assert.equal(parseSalaryNumber(''), null);
  assert.equal(parseSalaryNumber('0'), 0);
  assert.ok(Number.isNaN(parseSalaryNumber('5e3')));
  assert.ok(Number.isNaN(parseSalaryNumber('a')));
  assert.throws(() => calculateSalary({ salary: 0 }), /sueldo básico/);
  assert.throws(() => calculateSalary({ salary: NaN }), /Sueldo básico/);
  assert.throws(() => calculateSalary(base, [{ increase: NaN }]), /Tramo 1/);
  assert.throws(() => calculateSalary(base, [{ overrides: { complementaryRate: 102 } }]), /complementaria/);
});

test('cap keeps full pay up to and including the limit and caps only the excess base', () => {
  for (const [salary, expectedBase] of [[900, 900], [1000, 1000], [1500, 1000]]) {
    const result = calculateSalary({ salary, contributionCap: 1000 }, [], { capEnabled: true }).baseline;
    assert.equal(result.contributionBase, expectedBase);
    assert.equal(result.remunerative.salary, salary);
    assert.equal(result.deductions.pension, expectedBase * 0.11);
  }
});


test('December raise can use an October receipt instead of the current November receipt', () => {
  const first = {
    effectiveMonth: '2026-12', increase: 4,
    basis: { kind: 'manual', month: '2026-10', amounts: { salary: 900, seniority: 90, meals: 80, agreementExtra: 25 } },
  };
  const { stages } = calculateSalary(base, [first, { effectiveMonth: '2027-01', increase: 4 }], { receiptMonth: '2026-11' });
  assert.equal(stages[0].effectiveMonth, '2026-12');
  assert.equal(stages[0].basisMonth, '2026-10');
  assert.equal(stages[0].remunerative.salary, 1036);
  assert.equal(cents(stages[0].grossIncreaseThisStage), 4380);
  assert.equal(stages[1].basisMonth, '2026-11');
  assert.equal(stages[1].remunerative.salary, 1076);
  const previous = calculateSalary(base, [first, { effectiveMonth: '2027-01', increase: 4, basis: { kind: 'previous', index: 0 } }], { receiptMonth: '2026-11' });
  assert.equal(cents(previous.stages[1].remunerative.salary), 107744);
  assert.throws(() => calculateSalary(base, [{ ...first, effectiveMonth: '2026-09' }], { receiptMonth: '2026-11' }), /mes de aplicación/);
  assert.throws(() => calculateSalary(base, [{ ...first, basis: { ...first.basis, month: '2027-01' } }], { receiptMonth: '2026-11' }), /no puede ser posterior/);
});

test('vacation adds only the difference between vacation and ordinary pay for the same days', () => {
  assert.deepEqual(calculateVacationBonus(300000, 14), { vacationPay: 168000, ordinaryPay: 140000, grossBonus: 28000 });
  assert.equal(calculateVacationBonus(300000, 0).grossBonus, 0);
  assert.throws(() => calculateVacationBonus(300000, 4.5), /entera/);
  assert.throws(() => calculateVacationBonus(0, 14), /base remunerativa/);
});

test('private preset whitelists numeric settlement fields, excludes identifying or extra data', () => {
  const preset = normalizeSalaryPreset({ month: '2026-11', base: { ...base, incomeTax: -15, id: 'not-stored' }, useCap: true, foreignId: 'not-stored' });
  assert.equal(preset.base.incomeTax, -15);
  assert.equal(preset.base.id, undefined);
  assert.equal(preset.foreignId, undefined);
  assert.throws(() => normalizeSalaryPreset({ month: '2026-13', base, useCap: true }), /mes/);
});
