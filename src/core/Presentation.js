// Presentation only: existing elements keep their IDs and operation listeners.
import { mountAnalyticsLayout } from './AnalyticsLayout.js';
import { normalizeTypography } from './DesignSystem.js';
let fieldSequence = 0;

export function labelFields(root) {
  if (!root?.querySelectorAll) return;
  for (const label of root.querySelectorAll('label:not([for])')) {
    if (label.querySelector('input,select,textarea')) continue;
    const sibling = label.nextElementSibling;
    const field = sibling?.matches('input,select,textarea') ? sibling : sibling?.querySelector('input,select,textarea');
    if (!field || ['hidden', 'radio', 'checkbox'].includes(field.type)) continue;
    field.id ||= `fluxo-field-${++fieldSequence}`;
    label.htmlFor = field.id;
  }
  for (const field of root.querySelectorAll('input[placeholder]')) {
    if (!field.labels?.length && !field.hasAttribute('aria-label')) field.setAttribute('aria-label', field.placeholder);
  }
}

export function enhanceView(root, moduleId) {
  if (!root) return;
  root.classList.add('ux-view');
  mountAnalyticsLayout(root, moduleId);
  if (moduleId === 'dashboard') {
    const movements = root.querySelector('#dash-widget-movimientos');
    if (movements && !root.querySelector('#dash-btn-nuevo-movimiento')) {
      const create = document.createElement('button');
      create.id = 'dash-btn-nuevo-movimiento'; create.type = 'button'; create.className = 'btn btn-primary btn-sm';
      create.textContent = 'Nuevo movimiento';
      create.addEventListener('click', () => App.Modules.movimientos.abrirAlta('EGRESO'));
      movements.querySelector('.finset-card-header').classList.add('ux-summary-mov-header');
      movements.querySelector('.finset-card-header').append(create);
      const transfer=document.createElement('button');
      transfer.id='dash-account-transfer';transfer.type='button';transfer.className='btn btn-outline btn-sm';transfer.innerHTML=App.Icons.get('transfer', 'icon-sm')+'<span>Transferir</span>';transfer.hidden=App.Store.cuentas.filter(a=>a.activa!==false).length<2;transfer.disabled=true;
      transfer.addEventListener('click',()=>App.Modules.dashboard.abrirTransferencia());
      movements.querySelector('.finset-card-header').append(transfer);
    }
  }

  if (moduleId === 'tarjetas') {
    const actions = root.querySelector('.tc-top-actions');
    if (actions) document.querySelector('.app-header-actions')?.prepend(actions);
  }
  const vaciar = root.querySelector('#tc-btn-vaciar-inline');
  if (vaciar) {
    vaciar.textContent = 'Vaciar consumos';
    vaciar.className = 'btn btn-outline btn-sm ux-danger';
    root.querySelector('.tc-header-sep')?.remove();
  }
  for (const [id, text, primary] of [
    ['tc-btn-nuevo-inline', 'Nuevo consumo', true], ['tc-btn-importar-inline', 'Importar resumen', false]
  ]) {
    const button = moduleId === 'tarjetas' ? document.getElementById(id) : null;
    if (button) { button.innerHTML = App.Icons.get(primary ? 'plus' : 'export', 'icon-sm') + '<span>' + text + '</span>'; button.className = `btn btn-${primary ? 'primary' : 'outline'} btn-sm`; }
  }
  // A secondary duplicate currency control is no longer needed.
  const localCurrency = root.querySelector('#aho-btn-ars')?.parentElement;
  if (localCurrency) localCurrency.hidden = true;
  keyboardButtons(root);
  labelFields(root);
  normalizeTypography(root);
}

function keyboardButtons(root) {
  for (const row of [...(root.matches?.('.dh-drill-row') ? [root] : []), ...root.querySelectorAll('.dh-drill-row')]) {
    row.setAttribute('role', 'button'); row.tabIndex = 0;
    row.setAttribute('aria-label', 'Ver detalle: ' + (row.querySelector('.dh-row-desc')?.textContent || row.textContent.trim()).trim());
  }
  for(const el of [...(root.matches?.('[role=button][tabindex="0"]') ? [root] : []), ...root.querySelectorAll('[role=button][tabindex="0"]')]){
    if(el.dataset.uxKeyboard) continue;
    el.dataset.uxKeyboard='true';
    el.addEventListener('keydown',event=>{if(event.target===el && (event.key==='Enter'||event.key===' ')){event.preventDefault();el.click();}});
  }
}

export function installPresentation() {
  // Modal content is created after the module's initial build.
  const observer = new MutationObserver(records => {
    for (const record of records) for (const added of record.addedNodes) {
      if (added.nodeType === Node.ELEMENT_NODE) { labelFields(added); keyboardButtons(added); normalizeTypography(added); }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

}
