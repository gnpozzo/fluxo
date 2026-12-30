import {
  baseSalaryGroups, calculateSalary, calculateVacationBonus, normalizeSalaryPreset, overrideSalaryGroups,
  parseSalaryNumber, raiseBasisFields, salaryFields, salaryInputDefault, salaryCapReferences,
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
const monthLabel = month => month ? new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z')) : '';
const manualBasisFields = Object.entries(raiseBasisFields).map(([key, label]) => '<label>' + label + '<input class="input" type="text" inputmode="decimal" maxlength="26" data-salary-basis-amount="' + key + '" placeholder="0,00"></label>').join('');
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
  ['Cargo sindical fijo', r => r.deductions.unionCharge],
  ['Ganancias / impuesto del recibo (manual)', r => r.deductions.incomeTax],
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
  panel.open = true;
  panel.innerHTML =
    '<summary><strong>Calculadora de sueldo</strong><span>Compará el neto antes y después de cada aumento.</span></summary>' +
    '<div class="salary-content"><p class="planning-note">Simulación en pesos. No modifica ingresos ni movimientos. Solo el recibo base se guarda, y únicamente si elegís guardarlo en tu perfil.</p>' +
    '<form class="salary-form" autocomplete="off" novalidate><section aria-labelledby="salary-base-title"><h3 id="salary-base-title">1. Recibo base</h3>' +
    '<p class="planning-note">Copiá los importes antes del aumento. El sueldo básico, la antigüedad, los almuerzos y el adicional de convenio son los únicos conceptos que aumentan automáticamente.</p>' +
    '<div class="salary-grid salary-month"><label>Mes del recibo base<input class="input" type="month" data-salary-receipt-month></label></div>' +
    '<div class="salary-groups">' + fields(baseSalaryGroups, 'base') + '</div>' +
    '<details class="salary-advanced salary-cap-settings"><summary>Tope de aportes</summary><p class="planning-note">Solo se recorta la base de jubilación, PAMI y obra social cuando los haberes con aportes superan el tope. Los demás descuentos usan sus propias bases.</p>' +
    '<p class="planning-note">El importe inicial es la referencia de ' + defaultCap.period + ' (' + fmt(defaultCap.amount) + '). Para otro período, elegí o ingresá el valor correspondiente. No se actualiza automáticamente. Fuentes: ' + capSources + '.</p>' +
    '<label class="salary-check"><input type="checkbox" data-salary-cap checked> Aplicar el tope a los tres aportes</label>' +
    '<div class="salary-grid salary-cap-grid">' + field('contributionCap', 'base') + capOptions + '</div>' +
    '<p class="planning-note">Desactivá el tope solo para comparar con la planilla histórica, que lo mostraba sin aplicarlo.</p></details>' +
    '<div class="salary-actions"><button type="button" class="btn btn-outline btn-sm salary-save-base">Guardar recibo base</button><button type="button" class="btn btn-ghost btn-sm salary-delete-base" hidden>Quitar base guardada</button></div><p class="planning-note salary-save-status" role="status"></p></section>' +
    '<section aria-labelledby="salary-tranches"><h3 id="salary-tranches">2. Tramos de aumento</h3><p class="planning-note">Indicá el mes en que se aplica el aumento y los haberes que sirven de referencia. Se suma el aumento al sueldo proyectado anterior sin volver a multiplicarlo, salvo que elijas ese sueldo como nueva base. Dos tramos de 4% sobre la misma base suman 8%. En los ajustes: vacío = como en el recibo base; 0 = quitar un importe.</p>' +
    '<div class="salary-stage-list"></div><button type="button" class="btn btn-outline btn-sm salary-add">Agregar tramo</button></section>' +
    '<button type="button" class="btn btn-ghost btn-sm salary-reset">Limpiar borrador</button></form>' +
    '<section aria-labelledby="salary-results-title" class="salary-results"><h3 id="salary-results-title">3. Proyección</h3>' +
    '<p class="planning-note salary-status" role="status"></p><div class="salary-output" hidden><div class="salary-metrics"></div>' +
    '<details class="salary-detail"><summary>Ver haberes, deducciones y cálculo por tramo</summary><div class="planning-table-scroll salary-tables" role="region" tabindex="0" aria-label="Desglose del cálculo de sueldo"></div></details>' +
    '<p class="planning-note">Importes estimados. La retención de Ganancias queda como dato manual: actualizala por tramo si cambia.</p></div></section>' +
    '<section class="salary-vacation" aria-labelledby="salary-vacation-title"><h3 id="salary-vacation-title">4. Plus vacacional</h3>' +
    '<p class="planning-note">El plus bruto es la diferencia entre los mismos días calculados a sueldo ÷ 25 y a sueldo ÷ 30. Se usa el remunerativo del sueldo que elijas; podés corregir la base según tu liquidación. No incluye retenciones ni se registra como ingreso. <a href="https://www.argentina.gob.ar/normativa/nacional/ley-20744-25552/actualizacion" target="_blank" rel="noopener noreferrer">LCT, art. 155</a>.</p>' +
    '<div class="salary-grid"><label>Sueldo para vacaciones<select class="input" data-vacation-pay><option value="">Ingresá primero un sueldo</option></select></label>' +
    '<label>Días corridos de vacaciones<input class="input" type="number" min="0" max="365" step="1" data-vacation-days></label>' +
    '<label>Base remunerativa manual (opcional)<input class="input" type="text" inputmode="decimal" maxlength="26" data-vacation-base></label></div>' +
    '<p class="planning-note salary-vacation-status" role="status"></p><div class="salary-metrics salary-vacation-result"></div></section></div>';
  root.prepend(panel);

  const form = panel.querySelector('form');
  const stageList = panel.querySelector('.salary-stage-list');
  const add = panel.querySelector('.salary-add');
  const cap = panel.querySelector('[data-salary-cap]');
  const status = panel.querySelector('.salary-status');
  const output = panel.querySelector('.salary-output');
  const metrics = panel.querySelector('.salary-metrics');
  const tableHolder = panel.querySelector('.salary-tables');
  const receiptMonth = form.querySelector('[data-salary-receipt-month]');
  const saveButton = form.querySelector('.salary-save-base');
  const removeButton = form.querySelector('.salary-delete-base');
  const saveStatus = form.querySelector('.salary-save-status');
  const vacationChoice = panel.querySelector('[data-vacation-pay]');
  const vacationDays = panel.querySelector('[data-vacation-days]');
  const vacationBase = panel.querySelector('[data-vacation-base]');
  let stageId = 0;
  let vacationSources = [];
  let currentPreset = null;
  let loaded = false;
  let dirtyBase = false;

  function addStage() {
    if (stageList.children.length >= stageLimit) return;
    const section = document.createElement('fieldset');
    section.className = 'salary-stage';
    section.dataset.salaryStageId = String(++stageId);
    section.innerHTML = '<legend></legend><div class="salary-grid"><label>Se aplica al sueldo de<input class="input" type="month" data-salary-effective></label>' +
      '<label>Aumento del tramo (%)<input class="input" type="text" inputmode="decimal" maxlength="14" placeholder="0" data-salary-increase></label>' +
      '<label>Haberes de referencia<select class="input" data-salary-basis></select></label></div>' +
      '<div class="salary-grid salary-manual" hidden><label>Mes del recibo de referencia<input class="input" type="month" data-salary-basis-month></label>' + manualBasisFields + '</div>' +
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
      const select = node.querySelector('[data-salary-basis]');
      const selection = select.value;
      const previous = Array.from(stageList.children).slice(0, i);
      select.replaceChildren(new Option('Recibo base', 'base'), new Option('Otro recibo (cargar importes)', 'manual'),
        ...previous.map((prev, j) => new Option('Sueldo proyectado del tramo ' + (j + 1), prev.dataset.salaryStageId)));
      if (Array.from(select.options).some(option => option.value === selection)) select.value = selection;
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
    const stages = stageNodes.map(node => {
      const choice = node.querySelector('[data-salary-basis]').value;
      const effectiveMonth = node.querySelector('[data-salary-effective]').value;
      const manual = choice === 'manual';
      node.querySelector('.salary-manual').hidden = !manual;
      const basis = manual ? {
        kind: 'manual', month: node.querySelector('[data-salary-basis-month]').value,
        amounts: Object.fromEntries(Array.from(node.querySelectorAll('[data-salary-basis-amount]')).map(item => [item.dataset.salaryBasisAmount, parseSalaryNumber(item.value)])),
      } : choice !== 'base' ? { kind: 'previous', index: stageNodes.findIndex(other => other.dataset.salaryStageId === choice) } : null;
      const overrides = read(node.querySelectorAll('[data-salary-override]'), 'salaryOverride', useCap);
      if (useCap && overrides.contributionCap == null) {
        overrides.contributionCap = salaryCapReferences.find(item => item.month === effectiveMonth)?.amount ?? null;
      }
      return { increase: parseSalaryNumber(node.querySelector('[data-salary-increase]').value), effectiveMonth, basis, overrides };
    });
    const labels = stageNodes.map((node, i) => 'Tramo ' + (i + 1) + (stages[i].effectiveMonth ? ' · ' + monthLabel(stages[i].effectiveMonth) : ''));
    const baseLabel = receiptMonth.value ? 'Recibo base · ' + monthLabel(receiptMonth.value) : 'Recibo base';
    let result;
    try {
      result = calculateSalary(base, stages, { capEnabled: useCap, receiptMonth: receiptMonth.value });
    } catch (error) {
      output.hidden = true;
      metrics.replaceChildren();
      tableHolder.replaceChildren();
      status.textContent = error.message;
      updateVacation([]);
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
        ' · ' + pct.format(estimate.cumulativeRate) + '% acumulado sobre los conceptos que aumentan' +
        (estimate.basisMonth ? ' · Haberes de referencia: ' + monthLabel(estimate.basisMonth) : '');
      item.append(name, amount, note);
      return item;
    }
    metrics.replaceChildren(tile(baseLabel, result.baseline, true), ...result.stages.map((receipt, i) => tile(labels[i], receipt)));
    tableHolder.replaceChildren();
    const values = result.stages.map((value, i) => ({ label: labels[i], value }));
    resultTable(tableHolder, 'Recibo estimado', detailsRows, [{ label: baseLabel, value: result.baseline }, ...values]);
    resultTable(tableHolder, 'Aumento bruto aportado por cada tramo', trancheRows, values);
    status.textContent = '';
    output.hidden = false;
    updateVacation([
      { id: 'base', label: baseLabel, amount: result.baseline.withContributions },
      ...result.stages.map((row, i) => ({ id: stageNodes[i].dataset.salaryStageId, label: labels[i], amount: row.withContributions })),
    ]);
  }

  function updateVacation(sources = vacationSources) {
    vacationSources = sources;
    const selected = vacationChoice.value;
    vacationChoice.replaceChildren(...sources.map(row => new Option(row.label, row.id)));
    if (!sources.length) vacationChoice.append(new Option('Ingresá primero un sueldo', ''));
    if (sources.some(row => row.id === selected)) vacationChoice.value = selected;
    const scenario = sources.find(row => row.id === vacationChoice.value);
    const vacationStatus = panel.querySelector('.salary-vacation-status');
    const results = panel.querySelector('.salary-vacation-result');
    results.replaceChildren();
    vacationBase.placeholder = scenario ? amountInput.format(scenario.amount) : '0,00';
    if (!scenario || !vacationDays.value) {
      vacationStatus.textContent = scenario ? 'Indicá los días de vacaciones para ver el plus.' : 'Ingresá un recibo válido en la sección anterior.';
      return;
    }
    try {
      const dt = calculateVacationBonus(parseSalaryNumber(vacationBase.value) ?? scenario.amount, Number(vacationDays.value));
      const values = [['Plus bruto sobre el sueldo', dt.grossBonus], ['Pago de los días de vacaciones', dt.vacationPay], ['Pago ordinario por los mismos días', dt.ordinaryPay]];
      for (const [label, amount] of values) {
        const item = document.createElement('div');
        const title = document.createElement('span');
        const value = document.createElement('strong');
        title.textContent = label;
        value.textContent = fmt(amount);
        item.append(title, value);
        results.appendChild(item);
      }
      vacationStatus.textContent = '';
    } catch (error) { vacationStatus.textContent = error.message; }
  }

  function applyPreset(preset) {
    receiptMonth.value = preset.month;
    cap.checked = preset.useCap;
    for (const input of form.querySelectorAll('[data-salary-base]')) {
      const value = preset.base[input.dataset.salaryBase];
      input.value = typeof value === 'number' ? amountInput.format(value) : '';
    }
    render();
  }

  async function loadPreset() {
    if (!panel.open || loaded) return;
    loaded = true;
    const userId = App.Auth?.user?.id;
    if (!userId) { loaded = false; return; }
    try {
      const response = await App.API.fetch('/api/getSalaryCalculatorBase', { method: 'GET' });
      if (userId !== App.Auth?.user?.id || !panel.isConnected) return;
      if (!response?.success) throw new Error('No pude consultar el recibo base del perfil.');
      if (response.preset) {
        currentPreset = normalizeSalaryPreset(response.preset);
        if (!dirtyBase) applyPreset(currentPreset);
        removeButton.hidden = false;
        saveStatus.textContent = 'Recibo base guardado · ' + monthLabel(currentPreset.month);
      }
    } catch {
      loaded = false;
      saveStatus.textContent = 'No pude consultar el recibo base guardado. Podés simular sin guardarlo.';
    }
  }

  async function savePreset(remove = false) {
    const userId = App.Auth?.user?.id;
    if (!userId) return;
    let preset = null;
    try {
      if (!remove) preset = normalizeSalaryPreset({
        month: receiptMonth.value, useCap: cap.checked,
        base: read(form.querySelectorAll('[data-salary-base]'), 'salaryBase', true),
      });
    } catch (error) { saveStatus.textContent = error.message; return; }
    saveButton.disabled = removeButton.disabled = true;
    try {
      const response = await App.API.fetch('/api/admin_saveSalaryCalculatorBase', { body: { preset } });
      if (userId !== App.Auth?.user?.id || !panel.isConnected) return;
      if (!response?.success) throw new Error(response?.error || 'No pude guardar el recibo base.');
      currentPreset = preset;
      removeButton.hidden = !currentPreset;
      saveStatus.textContent = remove ? 'Se quitó la base del perfil. El borrador no cambió.' :
        'Recibo base guardado · ' + monthLabel(currentPreset.month);
    } catch (error) { saveStatus.textContent = error.message; }
    finally { saveButton.disabled = removeButton.disabled = false; }
  }

  function reset() {
    form.reset();
    vacationDays.value = '';
    vacationBase.value = '';
    stageList.replaceChildren();
    addStage();
    addStage();
    render();
  }
  add.onclick = () => { const node = addStage(); render(); node?.querySelector('[data-salary-increase]').focus(); };
  panel.querySelector('.salary-reset').onclick = () => { reset(); form.querySelector('[data-salary-base="salary"]').focus(); };
  form.addEventListener('input', event => {
    if (event.target.matches('[data-salary-base], [data-salary-receipt-month], [data-salary-cap]')) dirtyBase = true;
    render();
  });
  form.addEventListener('change', event => {
    if (event.target === receiptMonth) {
      const officialCap = salaryCapReferences.find(item => item.month === receiptMonth.value);
      if (officialCap) form.querySelector('[data-salary-base="contributionCap"]').value = amountInput.format(officialCap.amount);
      render();
      return;
    }
    if (event.target.matches('[data-salary-basis]')) { render(); return; }
    if (!event.target.matches('[data-salary-cap-reference]') || !event.target.value) return;
    if (event.target.closest('.salary-cap-settings')) dirtyBase = true;
    const input = event.target.closest('.salary-grid').querySelector('[data-salary-base="contributionCap"], [data-salary-override="contributionCap"]');
    input.value = amountInput.format(Number(event.target.value));
    event.target.value = '';
    render();
  });
  form.addEventListener('submit', event => event.preventDefault());
  panel.addEventListener('toggle', loadPreset);
  saveButton.onclick = () => savePreset();
  removeButton.onclick = () => savePreset(true);
  vacationDays.addEventListener('input', () => updateVacation());
  vacationBase.addEventListener('input', () => updateVacation());
  vacationChoice.addEventListener('change', () => updateVacation());
  reset();
}
