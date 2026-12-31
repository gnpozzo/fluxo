import { categoryIcon } from './CategoryIcons.js';
import { financialKind } from '../../shared/financial-model.js';

export const ledgerDefaults = {
  type: 'ALL', view: 'list', category: 'ALL', payment: 'ALL',
  order: 'recent'
};

export const movementDate = row => String(row.fecha?.value || row.fecha || '').slice(0, 10);
const amount = row => Math.abs(Number(row.importe || 0));

export const isCardPayment = row => financialKind(row) === 'CARD_PAYMENT' ||
  /pago de tarjeta/i.test(row.categoria_nombre || '');
export const isCardRefund = row => row.id_categoria === 'CAT_REINTEGRO_TC' ||
  /^reintegro tc/i.test(row.descripcion || '') || /reintegro tc/i.test(row.categoria_nombre || '');
export const movementCategory = row => isCardPayment(row) ? 'Pago de Tarjeta de Crédito' :
  row.categoria_nombre || (row.tipo_mov === 'INGRESO' ? 'Ingreso' : 'General');

export function movementPayment(row) {
  const card = row.tarjeta_nombre || (row.id_tarjeta && window._appTarjetas?.find(item => item.id_tarjeta === row.id_tarjeta)?.nombre);
  if (card) return card;
  const method = (row.medio_pago || '').trim().toLowerCase();
  if (/d[eé]bito/.test(method)) return 'Tarjeta de Débito';
  if (method.includes('tarjeta') || /cr[eé]dito/.test(method)) return 'Tarjeta de Crédito';
  return method.charAt(0).toUpperCase() + method.slice(1);
}

export function filterLedger(rows, filters, query) {
  const q = query.toLowerCase().trim();
  const kind = { INGRESO: 'INCOME', EGRESO: 'EXPENSE' }[filters.type];
  return rows.filter(row => {
    const category = movementCategory(row);
    const payment = movementPayment(row);
    return (!kind || financialKind(row) === kind)
      && (filters.category === 'ALL' || category === filters.category)
      && (filters.payment === 'ALL' || payment === filters.payment)
      && (!q || [row.descripcion, category, payment, String(amount(row)),
        App.Utils.formatearMonedaNativa(amount(row), row.moneda || App.Store.globalCurrency)]
        .some(value => String(value || '').toLowerCase().includes(q)));
  });
}

export function compareLedgerRows(order, a, b) {
  const recent = () => movementDate(b).localeCompare(movementDate(a));
  if (order === 'highest') return amount(b) - amount(a) || recent();
  if (order === 'lowest') return amount(a) - amount(b) || recent();
  return recent();
}

export function activeLedgerFilters(filters) {
  return ['type', 'view', 'category', 'payment', 'order']
    .filter(key => filters[key] !== ledgerDefaults[key]).length;
}

let ledgerModal;

export function openLedgerFilters({ filters, options, count, apply }) {
  const modal = ledgerModal ??= new App.Modal('modal-filtros-vista-dashboard');
  const escape = App.Utils.escapeHtml;
  const choices = (name, entries) => entries.map(([value, label, hint, icon]) =>
    `<label class="dash-filter-choice"><input type="radio" name="${name}" value="${escape(value)}" ${filters[name] === value ? 'checked' : ''}>
      ${icon || ''}<span>${escape(label)}${hint ? `<small>${escape(hint)}</small>` : ''}</span></label>`).join('');
  const namedOptions = (items, fallback) => [['ALL', fallback], ...items.map(value => [value, value])];
  modal.open({
    titulo: 'Filtros', icono: 'sliders', size: 'sm', cancelLabel: '', confirmLabel: 'Aplicar filtros',
    body: `<form class="dash-filter-form">
      <fieldset class="dash-filter-segment"><legend>Tipo de movimiento</legend>
        <div class="dash-filter-segment-options">
          ${choices('type', [['ALL', 'Todos'], ['INGRESO', 'Ingresos'], ['EGRESO', 'Gastos']])}
        </div>
      </fieldset>
      <fieldset class="dash-filter-views"><legend>Vista de resultados</legend>
        ${choices('view', [['list', 'Lista', 'Cronológica', App.Icons.get('listView', 'icon-sm')],
          ['category', 'Por categoría', 'Agrupada', App.Icons.get('categoryView', 'icon-sm')]])}
      </fieldset>
      <fieldset><legend>Categorías</legend>
        ${choices('category', namedOptions(options.category, 'Todas').map(([value, label]) =>
          [value, label, '', value === 'ALL' ? '' : categoryIcon(label)]))}
      </fieldset>
      <fieldset><legend>Medio de pago</legend>
        ${choices('payment', namedOptions(options.payment, 'Todos'))}
      </fieldset>
      <fieldset class="dash-filter-order"><legend>Ordenar por</legend>
        ${choices('order', [['recent', 'Más recientes primero'], ['highest', 'Mayor monto primero'], ['lowest', 'Menor monto primero']])}
      </fieldset>
    </form>`,
    onConfirm: () => {
      apply(draft());
      modal.close();
    }
  });

  const form = modal.getForm();
  const confirm = modal.el.querySelector('.modal-confirm');
  const close = modal.el.querySelector('.modal-x');
  modal.el.querySelector('.dash-filter-reset')?.remove();
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'dash-filter-reset';
  reset.textContent = 'Limpiar todo';
  close.before(reset);
  const draft = () => ({ ...ledgerDefaults, ...Object.fromEntries(new FormData(form)) });
  const title = modal.el.querySelector('.modal-title');
  const badge = document.createElement('span');
  badge.className = 'dash-filter-count';
  title.append(badge);

  const update = () => {
    const updated = draft();
    const matches = count(updated);
    confirm.textContent = `Aplicar filtros (${matches} ${matches === 1 ? 'movimiento' : 'movimientos'})`;
    const active = activeLedgerFilters(updated);
    badge.textContent = active;
    badge.hidden = active === 0;
  };

  form.addEventListener('change', update);
  form.addEventListener('submit', event => { event.preventDefault(); confirm.click(); });
  reset.addEventListener('click', () => {
    Object.entries(ledgerDefaults).forEach(([key, value]) => { if (form.elements[key]) form.elements[key].value = value; });
    update();
  });
  update();
}
