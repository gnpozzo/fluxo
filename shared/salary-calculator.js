// Payroll estimate corresponding to a fixed-base, additive increase agreement.
// Percentage inputs use percentage points (4 means 4%). Amounts are not rounded
// before calculating totals, matching a spreadsheet with a two-decimal display.
export const salaryFields = {
  salary: 'Sueldo básico',
  seniorityRate: 'Antigüedad (%)',
  meals: 'Almuerzos',
  agreementExtra: 'Adicional de convenio',
  association: 'Asociación económica',
  nursery: 'Reintegro de guardería',
  connectivity: 'Compensación de conectividad',
  pensionRate: 'Jubilación (SIJP) (%)',
  healthcareRate: 'INSSJP / PAMI (%)',
  healthInsuranceRate: 'Obra social (%)',
  mutual: 'Mutual',
  amtra: 'AMTRA',
  complementaryRate: 'Jubilación complementaria (%)',
  unionRate: 'Sindicato (%)',
  mealDeduction: 'Descuento de vianda',
  incomeTax: 'Ganancias / impuesto del recibo (manual)',
  unionCharge: 'Cargo sindical fijo',
  otherDeduction: 'Otra deducción manual',
  contributionCap: 'Tope de base para los 3 aportes',
};

export const baseSalaryGroups = [
  ['Haberes con aportes', ['salary', 'seniorityRate', 'meals', 'agreementExtra', 'association']],
  ['Haberes sin aportes', ['nursery', 'connectivity']],
  ['Deducciones', ['pensionRate', 'healthcareRate', 'healthInsuranceRate', 'mutual', 'amtra', 'complementaryRate', 'unionRate', 'unionCharge', 'incomeTax', 'mealDeduction', 'otherDeduction']],
];

export const overrideSalaryGroups = [
  ['Importes sin aumento automático', ['association', 'nursery', 'connectivity']],
  baseSalaryGroups[2],
  ['Tope opcional', ['contributionCap']],
];

// Verified published references, not an ongoing feed. Do not carry these
// forward as confirmed values for later periods.
export const salaryCapReferences = [
  { month: '2026-11', period: 'Noviembre 2026', amount: 4861685.38, resolution: '304/2026', url: 'https://www.boletinoficial.gob.ar/detalleAviso/primera/349684/20261028' },
  { month: '2026-12', period: 'Diciembre 2026', amount: 4967183.95, resolution: '327/2026', url: 'https://www.boletinoficial.gob.ar/detalleAviso/primera/351086/20261201' },
];
const salaryDefaults = { pensionRate: 11, healthcareRate: 3, healthInsuranceRate: 3 };
export function salaryInputDefault(key) { return salaryDefaults[key] ?? ''; }
const rateKeys = new Set(Object.keys(salaryFields).filter(key => key.endsWith('Rate')));
const indexable = ['salary', 'seniority', 'meals', 'agreementExtra'];
export const raiseBasisFields = { salary: 'Sueldo básico de referencia', seniority: 'Importe de antigüedad de referencia', meals: 'Almuerzos de referencia', agreementExtra: 'Adicional de convenio de referencia' };
const overrides = overrideSalaryGroups.flatMap(([, keys]) => keys);
const sum = values => values.reduce((a, b) => a + b, 0);

// Empty, malformed and zero are different: an empty override inherits; zero overrides.
export function parseSalaryNumber(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  const plain = /^[+-]?\d+(?:[.,]\d+)?$/;
  const grouped = /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/;
  if (grouped.test(value)) return Number(value.replace(/\./g, '').replace(',', '.'));
  if (plain.test(value)) return Number(value.replace(',', '.'));
  return NaN;
}

function readValue(key, value, label) {
  const max = rateKeys.has(key) ? 100 : 1e12;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < (key === 'incomeTax' ? -max : 0) || value > max) {
    throw new RangeError(label + ': ingresá ' + (rateKeys.has(key) ? 'un porcentaje entre 0 y 100.' : 'un importe válido, sin signo negativo.'));
  }
  return value;
}

function buildReceipt(params, components, capEnabled) {
  const remunerative = { ...components, association: params.association };
  const nonRemunerative = { nursery: params.nursery, connectivity: params.connectivity };
  const withContributions = sum(Object.values(remunerative));
  const withoutContributions = sum(Object.values(nonRemunerative));
  const contributionBase = capEnabled ? Math.min(withContributions, params.contributionCap) : withContributions;
  const complementaryBase = remunerative.salary + remunerative.seniority + remunerative.association;
  const deductions = {
    pension: contributionBase * (params.pensionRate / 100),
    healthcare: contributionBase * (params.healthcareRate / 100),
    healthInsurance: contributionBase * (params.healthInsuranceRate / 100),
    mutual: params.mutual,
    amtra: params.amtra,
    complementary: complementaryBase * (params.complementaryRate / 100),
    union: withContributions * (params.unionRate / 100),
    mealDeduction: params.mealDeduction,
    incomeTax: params.incomeTax,
    unionCharge: params.unionCharge,
    otherDeduction: params.otherDeduction,
  };
  const totalDeductions = sum(Object.values(deductions));
  return {
    remunerative, nonRemunerative, deductions, withContributions, withoutContributions,
    contributionBase, contributionCap: capEnabled ? params.contributionCap : null, complementaryBase, totalDeductions,
    gross: withContributions + withoutContributions,
    net: withContributions + withoutContributions - totalDeductions,
  };
}

export const SALARY_PRESET_KEY = 'salary_calculator_base';
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function readBase(baseInput) {
  const base = {};
  for (const key of Object.keys(salaryFields)) {
    base[key] = readValue(key, baseInput[key] ?? salaryDefaults[key] ?? 0, salaryFields[key]);
  }
  if (!base.salary) throw new RangeError('Ingresá un sueldo básico mayor que cero.');
  return base;
}

export function normalizeSalaryPreset(preset) {
  if (!preset || !monthPattern.test(preset.month ?? '') || !preset.base || typeof preset.useCap !== 'boolean') {
    throw new RangeError('Indicá el mes del recibo base antes de guardarlo.');
  }
  const base = readBase(preset.base);
  if (preset.useCap && !base.contributionCap) throw new RangeError('Ingresá un tope mayor que cero.');
  return { month: preset.month, base, useCap: preset.useCap };
}

export function calculateSalary(baseInput, stageInputs = [], { capEnabled = false, receiptMonth = '' } = {}) {
  const base = readBase(baseInput);
  if (receiptMonth && !monthPattern.test(receiptMonth)) throw new RangeError('El mes del recibo base no es válido.');
  const fixedBase = {
    salary: base.salary,
    seniority: base.salary * (base.seniorityRate / 100),
    meals: base.meals,
    agreementExtra: base.agreementExtra,
  };
  const baseline = buildReceipt(base, fixedBase, capEnabled);
  if (capEnabled && !base.contributionCap) throw new RangeError('Ingresá el tope de aportes del recibo base.');
  const current = { ...fixedBase };
  let lastEffective = receiptMonth;
  const stages = [];
  for (const [index, stage] of stageInputs.entries()) {
    const label = 'Tramo ' + (index + 1);
    const rate = stage.increase ?? 0;
    const effectiveMonth = stage.effectiveMonth || '';
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 1000) {
      throw new RangeError(label + ': ingresá un aumento entre 0 y 1.000%.');
    }
    if (effectiveMonth && (!monthPattern.test(effectiveMonth) || (lastEffective && effectiveMonth < lastEffective))) {
      throw new RangeError(label + ': el mes de aplicación debe ser igual o posterior al recibo y a los tramos anteriores.');
    }
    if (effectiveMonth) lastEffective = effectiveMonth;
    let basis = fixedBase;
    let basisMonth = receiptMonth;
    if (stage.basis?.kind === 'manual') {
      basisMonth = stage.basis.month || '';
      if (!monthPattern.test(basisMonth)) throw new RangeError(label + ': indicá el mes de los haberes de referencia.');
      if (rate && stage.basis.amounts.salary == null) throw new RangeError(label + ': ingresá el básico del recibo de referencia.');
      basis = Object.fromEntries(indexable.map(key => [key, readValue(key, stage.basis.amounts[key] ?? 0, label + ' · ' + raiseBasisFields[key])]));
      if (rate && !sum(Object.values(basis))) throw new RangeError(label + ': la base de referencia no puede quedar en cero.');
    } else if (stage.basis?.kind === 'previous') {
      const previous = stages[stage.basis.index];
      if (!previous) throw new RangeError(label + ': elegí un tramo anterior válido como base.');
      basis = previous.remunerative;
      basisMonth = previous.effectiveMonth;
    }
    if (basisMonth && effectiveMonth && basisMonth > effectiveMonth) {
      throw new RangeError(label + ': la base de referencia no puede ser posterior al mes de aplicación.');
    }
    const params = { ...base };
    for (const key of overrides) {
      if (stage.overrides?.[key] != null) params[key] = readValue(key, stage.overrides[key], label + ' · ' + salaryFields[key]);
    }
    if (capEnabled && !params.contributionCap) throw new RangeError(label + ': el tope debe ser mayor que cero.');
    const increaseByConcept = Object.fromEntries(indexable.map(key => [key, basis[key] * (rate / 100)]));
    for (const key of indexable) current[key] += increaseByConcept[key];
    const estimate = buildReceipt(params, current, capEnabled);
    const indexedTotal = sum(Object.values(fixedBase));
    stages.push({
      ...estimate, rate, effectiveMonth, basisMonth, increaseByConcept,
      cumulativeRate: indexedTotal > 0 ? Number(((sum(Object.values(current)) / indexedTotal - 1) * 100).toFixed(10)) : 0,
      grossIncreaseThisStage: sum(Object.values(increaseByConcept)),
      netChange: estimate.net - baseline.net,
      netChangePct: baseline.net > 0 ? (estimate.net / baseline.net - 1) * 100 : null,
    });
  }
  return { baseline, stages };
}

export function calculateVacationBonus(monthlyBase, days) {
  if (!Number.isFinite(monthlyBase) || monthlyBase <= 0 || monthlyBase > 1e12) throw new RangeError('Ingresá una base remunerativa válida para vacaciones.');
  if (!Number.isInteger(days) || days < 0 || days > 365) throw new RangeError('Ingresá una cantidad entera de días, entre 0 y 365.');
  const vacationPay = monthlyBase / 25 * days;
  const ordinaryPay = monthlyBase / 30 * days;
  return { vacationPay, ordinaryPay, grossBonus: vacationPay - ordinaryPay };
}
