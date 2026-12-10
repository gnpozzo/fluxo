import {
  baseSalaryGroups, calculateSalary, overrideSalaryGroups, parseSalaryNumber, salaryFields, salaryInputDefault, salaryCapReferences,
} from '../../shared/salary-calculator.js';

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const fmt = amount => money.format(Math.abs(amount) < 0.005 ? 0 : amount);
const stageLimit = 12;
const defaultCap = salaryCapReferences.at(-1);
const amountInput = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const capOptions = '<label>Copiar tope oficial de referencia<select class="input" data-salary-cap-reference><option value="">Elegir período</option>' +
  salaryCapReferences.map(row => '<option value="' + row.amount + '">' + row.period + ' · ' + fmt(row.amount) + '</option>').join('') +
  '</select></label>';
const capSources = salaryCapReferences.map(row => '<a target="_blank" rel="noopener noreferrer" href="' + row.url + '">ANSES ' + row.resolution + '</a>').join(' · ');

const detailsRows = [
  ['Sueldo básico', r => r.remunerative.salary],
  ['Antigüedad (básico × %)', r => r.remunerative.seniority],
  ['Almuerzos', r => r.remunerative.meals],
  ['Adicional de convenio', r => r.remunerative.agreementExtra],
  ['Asociación económica', r => r.remunerative.association],
  ['Total con aportes', r => r.withContributions, true],
  ['Reintegro de guardería', r => r.nonRemunerative.nursery],
  ['Compensación de conectividad', r => r.nonRemunerative.connectivity],
  ['Total sin aportes', r => r.withoutContributions, true],
  ['Bruto total', r => r.gross, true],
  ['Tope usado para los tres aportes', r => r.contributionCap],
  ['Base de jubilación, PAMI y obra social', r => r.contributionBase],
  ['Jubilación (SIJP)', r => r.deductions.pension],
  ['INSSJP / PAMI', r => r.deductions.healthcare],
  ['Obra social', r => r.deductions.healthInsurance],
  ['Mutual', r => r.deductions.mutual],
  ['AMTRA', r => r.deductions.amtra],
  ['Base de jubilación complementaria', r => r.complementaryBase],
  ['Jubilación complementaria', r => r.deductions.complementary],
  ['Sindicato', r => r.deductions.union],
  ['Descuento de vianda', r => r.deductions.mealDeduction],
  ['Otra deducción manual', r => r.deductions.otherDeduction],
  ['Total deducciones', r => r.totalDeductions, true],
  ['Neto estimado', r => r.net, true],
];
const trancheRows = [
  ['Suba del básico en este tramo', r => r.increaseByConcept.salary],
  ['Suba de la antigüedad', r => r.increaseByConcept.seniority],
  ['Suba de almuerzos', r => r.increaseByConcept.meals],
  ['Suba del adicional', r => r.increaseByConcept.agreementExtra],
  ['Total de aumento de este tramo', r => r.grossIncreaseThisStage, true],
];

function field(key, mode) {
  const value = mode === 'base' ? (key === 'contributionCap' ? amountInput.format(defaultCap.amount) : salaryInputDefault(key)) : '';
  const label = salaryFields[key];
  const placeholder = mode === 'base' ? (key.endsWith('Rate') ? '0' : '0,00') : 'Como en la base';
  return '<label>' + label + '<input class="input" type="text" inputmode="decimal" autocomplete="off" maxlength="26" data-salary-' + mode + '="' + key + '" value="' + value + '" placeholder="' + placeholder + '"></label>';
}
function fields(groups, mode) {
  return groups.map(([heading, keys]) => '<fieldset class="salary-fields"><legend>' + heading + '</legend><div class="salary-grid">' +
    keys.map(key => field(key, mode)).join('') + (keys.includes('contributionCap') ? capOptions : '') + '</div></fieldset>').join('');
}

function resultTable(container, label, items, values) {
  const table = document.createElement('table');
  table.className = 'planning-table salary-table';
  const caption = table.createCaption();
  caption.textContent = label;
  const head = table.createTHead().insertRow();
  for (const title of ['Concepto', ...values.map(row => row.label)]) {
    const heading = document.createElement('th');
    heading.scope = 'col';
    heading.textContent = title;
    head.append(heading);
  }
  const body = table.createTBody();
  for (const [title, getAmount, total] of items) {
    const row = body.insertRow();
    if (total) row.className = 'salary-total';
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = title;
    row.append(heading);
    for (const item of values) {
      const amount = item.value && getAmount(item.value);
      row.insertCell().textContent = typeof amount === 'number' ? fmt(amount) : '—';
    }
  }
  container.append(table);
}

export function mountSalaryCalculator(root) {
  if (!root || root.querySelector('#salary-calculator')) return;
  const panel = document.createElement('details');
  panel.id = 'salary-calculator';
  panel.className = 'finset-card salary-calculator';
  panel.innerHTML =
    '<summary><strong>Calculadora de sueldo</strong><span>Compará el neto antes y después de cada aumento.</span></summary>' +
    '<div class="salary-content"><p class="planning-note">Simulación en pesos. No modifica tus ingresos ni envía los datos del recibo. Los campos se limpian al recargar.</p>' +
    '<form class="salary-form" autocomplete="off" novalidate><section aria-labelledby="salary-base-title"><h3 id="salary-base-title">1. Recibo base</h3>' +
    '<p class="planning-note">Copiá los importes antes del aumento. El sueldo básico, la antigüedad, los almuerzos y el adicional de convenio son los únicos conceptos que aumentan automáticamente.</p>' +
    '<div class="salary-groups">' + fields(baseSalaryGroups, 'base') + '</div>' +
    '<details class="salary-advanced salary-cap-settings"><summary>Tope de aportes</summary><p class="planning-note">Solo se recorta la base de jubilación, PAMI y obra social cuando los haberes con aportes superan el tope. Los demás descuentos usan sus propias bases.</p>' +
    '<p class="planning-note">El importe inicial es la referencia de ' + defaultCap.period + ' (' + fmt(defaultCap.amount) + '). Para otro período, elegí o ingresá el valor correspondiente. No se actualiza automáticamente. Fuentes: ' + capSources + '.</p>' +
    '<label class="salary-check"><input type="checkbox" data-salary-cap checked> Aplicar el tope a los tres aportes</label>' +
    '<div class="salary-grid salary-cap-grid">' + field('contributionCap', 'base') + capOptions + '</div>' +
    '<p class="planning-note">Desactivá el tope solo para comparar con la planilla histórica, que lo mostraba sin aplicarlo.</p></details></section>' +
    '<section aria-labelledby="salary-tranches"><h3 id="salary-tranches">2. Tramos de aumento</h3><p class="planning-note">Cada porcentaje se calcula sobre el mismo recibo base. Dos tramos de 4% dan 8%, no 8,16%. Ajustá por tramo los reintegros o descuentos que cambien. Vacío = como en la base; 0 = quitar el importe.</p>' +
    '<div class="salary-stage-list"></div><button type="button" class="btn btn-outline btn-sm salary-add">Agregar tramo</button></section>' +
    '<button type="button" class="btn btn-ghost btn-sm salary-reset">Limpiar simulación</button></form>' +
    '<section aria-labelledby="salary-results-title" class="salary-results"><h3 id="salary-results-title">3. Proyección</h3>' +
    '<p class="planning-note salary-status" role="status"></p><div class="salary-output" hidden><div class="salary-metrics"></div>' +
    '<details class="salary-detail"><summary>Ver haberes, deducciones y cálculo por tramo</summary><div class="planning-table-scroll salary-tables" role="region" tabindex="0" aria-label="Desglose del cálculo de sueldo"></div></details>' +
    '<p class="planning-note">Importes estimados. Ganancias u otros descuentos no se calculan automáticamente; si corresponde, ingresalos como deducción manual.</p></div></section></div>';
  root.prepend(panel);

  const form = panel.querySelector('form');
  const stageList = panel.querySelector('.salary-stage-list');
  const add = panel.querySelector('.salary-add');
  const cap = panel.querySelector('[data-salary-cap]');
  const status = panel.querySelector('.salary-status');
  const output = panel.querySelector('.salary-output');
  const metrics = panel.querySelector('.salary-metrics');
  const tableHolder = panel.querySelector('.salary-tables');

  function addStage() {
    if (stageList.children.length >= stageLimit) return;
    const section = document.createElement('fieldset');
    section.className = 'salary-stage';
    section.innerHTML = '<legend></legend><div class="salary-grid"><label>Mes o nombre (opcional)<input class="input" type="text" maxlength="36" placeholder="Ej.: Febrero" data-salary-label></label>' +
      '<label>Aumento del tramo (%)<input class="input" type="text" inputmode="decimal" maxlength="14" placeholder="0" data-salary-increase></label></div>' +
      '<details class="salary-advanced"><summary>Cambiar conceptos de este tramo</summary><div class="salary-groups">' + fields(overrideSalaryGroups, 'override') + '</div></details>' +
      '<button type="button" class="btn btn-ghost btn-sm salary-remove">Quitar tramo</button>';
    section.querySelector('.salary-remove').onclick = () => { section.remove(); renumber(); render(); };
    stageList.append(section);
    renumber();
    return section;
  }

  function renumber() {
    for (const [i, node] of Array.from(stageList.children).entries()) {
      node.querySelector('legend').textContent = 'Tramo ' + (i + 1);
      const remove = node.querySelector('.salary-remove');
      remove.setAttribute('aria-label', 'Quitar tramo ' + (i + 1));
      remove.disabled = stageList.children.length <= 1;
    }
    add.disabled = stageList.children.length >= stageLimit;
  }

  function read(fields, prop, useCap) {
    return Object.fromEntries([...fields].filter(input => useCap || input.dataset[prop] !== 'contributionCap')
      .map(input => [input.dataset[prop], parseSalaryNumber(input.value)]));
  }

  function render() {
    const useCap = cap.checked;
    form.querySelector('[data-salary-base="contributionCap"]').disabled = !useCap;
    form.querySelectorAll('[data-salary-cap-reference]').forEach(select => { select.disabled = !useCap; });
    form.querySelectorAll('[data-salary-override="contributionCap"]').forEach(input => {
      input.disabled = !useCap;
      input.closest('fieldset').hidden = !useCap;
    });
    const base = read(form.querySelectorAll('[data-salary-base]'), 'salaryBase', useCap);
    const stageNodes = Array.from(stageList.children);
    const stages = stageNodes.map(node => ({
      increase: parseSalaryNumber(node.querySelector('[data-salary-increase]').value),
      overrides: read(node.querySelectorAll('[data-salary-override]'), 'salaryOverride', useCap),
    }));
    const labels = stageNodes.map((node, i) => node.querySelector('[data-salary-label]').value.trim() || 'Tramo ' + (i + 1));
    let result;
    try {
      result = calculateSalary(base, stages, { capEnabled: useCap });
    } catch (error) {
      output.hidden = true;
      metrics.replaceChildren();
      tableHolder.replaceChildren();
      status.textContent = error.message;
      return;
    }

    function tile(label, estimate, isBase = false) {
      const item = document.createElement('div');
      const name = document.createElement('span');
      const amount = document.createElement('strong');
      const note = document.createElement('span');
      name.textContent = label;
      amount.textContent = fmt(estimate.net);
      amount.dataset.salaryNet = '';
      note.textContent = isBase ? 'Neto del recibo base' : fmt(estimate.netChange) + ' vs. base' +
        (estimate.netChangePct == null ? '' : ' (' + pct.format(estimate.netChangePct) + '%)') +
        ' · ' + pct.format(estimate.cumulativeRate) + '% de aumento acumulado';
      item.append(name, amount, note);
      return item;
    }
    metrics.replaceChildren(tile('Base', result.baseline, true), ...result.stages.map((receipt, i) => tile(labels[i], receipt)));
    tableHolder.replaceChildren();
    const values = result.stages.map((value, i) => ({ label: labels[i], value }));
    resultTable(tableHolder, 'Recibo estimado', detailsRows, [{ label: 'Base', value: result.baseline }, ...values]);
    resultTable(tableHolder, 'Aumento bruto aportado por cada tramo', trancheRows, values);
    status.textContent = '';
    output.hidden = false;
  }

  function reset() {
    form.reset();
    stageList.replaceChildren();
    addStage();
    addStage();
    render();
  }
  add.onclick = () => { const node = addStage(); render(); node?.querySelector('[data-salary-increase]').focus(); };
  panel.querySelector('.salary-reset').onclick = () => { reset(); form.querySelector('[data-salary-base="salary"]').focus(); };
  form.addEventListener('input', render);
  form.addEventListener('change', event => {
    if (!event.target.matches('[data-salary-cap-reference]') || !event.target.value) return;
    const input = event.target.closest('.salary-grid').querySelector('[data-salary-base="contributionCap"], [data-salary-override="contributionCap"]');
    input.value = amountInput.format(Number(event.target.value));
    event.target.value = '';
    render();
  });
  form.addEventListener('submit', event => event.preventDefault());
  reset();
}
