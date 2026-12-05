import { todayArgentina, monthBounds } from '../../shared/finance.js';
import { financialKind } from '../../shared/financial-model.js';
const mounted = new WeakMap();
let plannerModal, confirmationModal;

export function mountPlanner(root) {
  if (mounted.has(root) && root.contains(mounted.get(root))) return;
  const layout=root.querySelector('.ux-analytics-layout');
  if(!layout) return;
  const panel=document.createElement('section');panel.className='finset-card planning-panel';
  panel.innerHTML=`<div class="planning-heading"><div><h2 class="finset-card-title">Planificación</h2><p class="planning-note">Mirá cuánto te quedaría cada mes con tus ingresos y gastos cargados</p></div><button class="btn btn-primary btn-sm planning-edit">Planificar mes</button></div>
    <div class="planning-controls"><label>Cuenta<select class="input planning-scope"></select></label><label>Meses a mostrar<select class="input planning-horizon"><option value="3">3 meses</option><option value="6" selected>6 meses</option><option value="12">12 meses</option></select></label></div>
    <p class="planning-note">La proyección se actualiza con tus cuotas, repeticiones y presupuestos. No agrega gastos que todavía no cargaste.</p>
    <div class="planning-results" aria-live="polite"></div>`;
  layout.before(panel);mounted.set(root,panel);
  const scope=panel.querySelector('.planning-scope'),results=panel.querySelector('.planning-results');
  let response=null,requestId=0;
  const format=value=>App.Utils.formatearMonedaNativa(value,App.Store.globalCurrency||'ARS');
  function render() {
    if(!response?.months) return;
    const months=response.months.slice(0,Number(panel.querySelector('.planning-horizon').value));
    const current=months[0];
    panel.querySelector('.planning-edit').disabled=scope.value==='ALL';
    results.innerHTML=`<div class="planning-metrics"><div><span>Te quedaría este mes</span><strong>${format(current.margenEscenario)}</strong></div><div><span>Pagos pendientes</span><strong>${format(current.egresosPendientes)}</strong></div><div><span>Presupuesto todavía sin gastar</span><strong>${format(current.presupuestado)}</strong></div></div>
      <p class="planning-note">${App.Utils.escapeHtml(response.cobertura)}</p>
      <details><summary>Ver los próximos meses</summary><div class="planning-table-scroll" tabindex="0" role="region" aria-label="Proyección mensual"><table class="planning-table"><thead><tr><th>Mes</th><th>Gastos ya cargados</th><th>Repeticiones estimadas</th><th>Presupuesto restante</th><th>Para ahorro</th><th>Por confirmar</th><th>Te quedaría</th></tr></thead><tbody>${months.map(m=>`<tr><td><button class="btn btn-ghost btn-sm" data-plan-month="${m.mes}" ${scope.value==='ALL'?'disabled':''}>${App.Utils.escapeHtml(App.Utils.formatearMes(m.mes))}</button></td><td>${format(m.comprometido)}</td><td>${format(m.estimado)}</td><td>${format(m.presupuestado)}</td><td>${format(m.reservaPrevista)}</td><td>${format(m.escenarios)}</td><td class="${m.margenEscenario<0?'negativo':''}">${format(m.margenEscenario)}</td></tr>`).join('')}</tbody></table></div><p class="planning-note">Las cuotas y repeticiones cargadas se incluyen automáticamente. Los presupuestos completan lo que falta gastar. Los gastos por confirmar solo se registran cuando vos lo indicás. Seleccioná un mes para editarlo.</p></details>`;
    const account=response.accounts?.find(a=>a.id_cuenta_principal===scope.value);
    if(account) {
      const pending=account.months.slice(0,Number(panel.querySelector('.planning-horizon').value)).flatMap(m=>(m.plan.scenarios||[]).map(item=>({...item,mes:m.mes})));
      const confirmed=account.months.slice(0,Number(panel.querySelector('.planning-horizon').value)).flatMap(m=>Object.values(m.plan.confirmedExpenses||{}));
      if(pending.length || confirmed.length) results.insertAdjacentHTML('beforeend',`<section class="planning-pending" aria-label="Gastos por confirmar"><h3>Gastos por confirmar</h3><p class="planning-note">Ya se descuentan de «Te quedaría». Cuando el gasto ocurra, revisá el importe y confirmalo. Si ya lo cargaste, elegilo para no duplicarlo. Confirmar no significa pagarlo.</p>${pending.map(item=>`<div class="planning-pending-row"><div><strong>${App.Utils.escapeHtml(item.description)}</strong><span>${App.Utils.escapeHtml(App.Utils.formatearMes(item.mes))} · ${format(item.amount)}</span></div><button type="button" class="btn btn-outline btn-sm" data-confirm-month="${item.mes}" data-confirm-item="${App.Utils.escapeHtml(item.id||'')}" ${item.mes>todayArgentina().slice(0,7)?'disabled title="Podés confirmar este gasto cuando llegue su mes"':''}>Confirmar gasto</button></div>`).join('')}${confirmed.length?`<p class="planning-note">${confirmed.length} gasto(s) ya confirmado(s). Los encontrarás en los movimientos de su mes.</p>`:''}</section>`);
    }
  }
  async function load(resetScope=false) {
    const accounts=App.Store.cuentas,selected=resetScope?App.Store.cuenta:scope.value || App.Store.cuenta;
    scope.replaceChildren(...accounts.map(a=>new Option(a.nombre,a.id_cuenta_principal)),new Option('Todos los ámbitos','ALL'));
    scope.value=accounts.some(a=>a.id_cuenta_principal===selected)||selected==='ALL'?selected:App.Store.cuenta;
    const id=++requestId,identity=App.Auth?.user?.id;
    results.textContent='Consultando planificación…';
    try {
      const data=await App.API.fetch('/api/getFinancialPlan',{body:{cuenta:scope.value,mes:App.Store.mes,moneda:App.Store.globalCurrency||'ARS'}});
      if(id!==requestId || !panel.isConnected || identity!==App.Auth?.user?.id) return;
      response=data;
      if(!data?.months?.length){results.textContent='Sin planificación disponible.';return;}
      render();
    }catch(error){if(id===requestId && panel.isConnected)results.textContent=error.message || 'No se pudo consultar la planificación.';}
  }
  function edit(month=App.Store.mes) {
    if(scope.value==='ALL' || !response) return;
    const account=response.accounts?.find(a=>a.id_cuenta_principal===scope.value),old=account?.months.find(m=>m.mes===month)?.plan || {};
    const categories=(window._appCategorias||[]).filter(c=>c.tipo_mov==='EGRESO' && !['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(c.id_categoria));
    const currency=response.moneda,identity=App.Auth?.user?.id;
    const modal=plannerModal ||= new App.Modal('modal-financial-plan');
    modal.open({titulo:`Organizar gastos · ${account?.nombre||''} · ${App.Utils.formatearMes(month)}`,size:'lg',confirmLabel:'Guardar plan',
      body:`<form class="planning-form"><p class="planning-note">Importes en ${App.Store.globalCurrency||'ARS'}. Estos valores planifican; no crean movimientos.</p><div class="planning-fields"><label>Cuánto esperás cobrar<input class="input" name="income" type="number" min="0" step="0.01" value="${Number(old.income||0)}"></label><label>Cuánto querés ahorrar<input class="input" name="reserve" type="number" min="0" step="0.01" value="${Number(old.reserve||0)}"></label><label>Repetir estos valores<select class="input" name="repeat"><option value="1">Solo este mes</option><option value="3">Este mes y 2 siguientes</option><option value="6">Este mes y 5 siguientes</option><option value="12">Este mes y 11 siguientes</option></select></label></div><p class="planning-note">Ingresos: se usa el mayor entre lo registrado y lo previsto. Ahorro: los aportes cubren lo previsto y los retiros a cuenta corriente devuelven disponible. Los gastos que ya existen consumen el presupuesto de su categoría.</p><h3>Presupuesto por categoría</h3><div class="planning-budget-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-budget">Agregar categoría</button><h3>Gastos por confirmar de este mes</h3><p class="planning-note">Anotá un gasto que esperás tener, como el ajuste de matrícula. Se descuenta de la proyección; al llegar ese mes podrás confirmarlo con el importe real. Estos gastos no se repiten a otros meses.</p><div class="planning-scenario-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-scenario">Agregar gasto previsto</button></form>`,
      onConfirm:async()=>{
        if(identity!==App.Auth?.user?.id || account.id_cuenta_principal!==scope.value || currency!==(App.Store.globalCurrency||'ARS')) throw new Error('Cambió la cuenta o la moneda. Abrí el plan de nuevo.');
        const form=modal.el.querySelector('form');if(!form.reportValidity())return;
        const fields=new FormData(form);
        const budgets=[...form.querySelectorAll('[data-budget-row]')].map(row=>({category:row.querySelector('select').value,amount:Number(row.querySelector('input').value)}));
        const scenarios=[...form.querySelectorAll('[data-scenario-row]')].map(row=>({...(row.dataset.itemId?{id:row.dataset.itemId}:{}),description:row.querySelector('input[type=text]').value,amount:Number(row.querySelector('input[type=number]').value)}));
        if(new Set(budgets.map(b=>b.category)).size!==budgets.length){App.Toast.warning('Cada categoría debe aparecer una sola vez.');return;}
        await App.API.fetch('/api/admin_saveFinancialPlan',{body:{cuenta:account.id_cuenta_principal,mes:month,moneda:currency,repeat:Number(fields.get('repeat')),plan:{income:Number(fields.get('income')),reserve:Number(fields.get('reserve')),budgets,scenarios}}});
        App.API.invalidatePattern('FinancialPlan');App.API.invalidatePattern('getDashboardData');modal.close();App.Events.emit('data:changed');App.Toast.success('Plan guardado. Los movimientos reales no cambiaron.');await load();
      }});
    function addBudget(budget={}) {
      const row=document.createElement('div');row.className='planning-entry';row.dataset.budgetRow='';
      const select=document.createElement('select');select.className='input';select.required=true;select.setAttribute('aria-label','Categoría');
      select.append(...categories.map(c=>new Option(c.nombre,c.id_categoria)));if(budget.category)select.value=budget.category;
      const input=document.createElement('input');input.className='input';input.type='number';input.min='0';input.step='0.01';input.required=true;input.value=Number(budget.amount||0);input.setAttribute('aria-label','Presupuesto');
      const remove=document.createElement('button');remove.type='button';remove.className='btn btn-ghost btn-sm';remove.textContent='Quitar';remove.onclick=()=>row.remove();row.append(select,input,remove);modal.el.querySelector('.planning-budget-rows').append(row);
    }
    function addScenario(scenario={}) {
      const row=document.createElement('div');row.className='planning-entry';row.dataset.scenarioRow='';if(scenario.id)row.dataset.itemId=scenario.id;
      row.innerHTML=`<input class="input" type="text" maxlength="160" aria-label="Descripción del gasto previsto" placeholder="Ej. Ajuste matrícula Adoratrices" required><input class="input" type="number" min="0" step="0.01" aria-label="Importe estimado" required><button class="btn btn-ghost btn-sm" type="button">Quitar</button>`;
      row.querySelector('input[type=text]').value=scenario.description||'';row.querySelector('input[type=number]').value=Number(scenario.amount||0);row.querySelector('button').onclick=()=>row.remove();modal.el.querySelector('.planning-scenario-rows').append(row);
    }
    (old.budgets||[]).forEach(addBudget);(old.scenarios||[]).forEach(addScenario);
    modal.el.querySelector('.planning-add-budget').onclick=()=>addBudget();modal.el.querySelector('.planning-add-scenario').onclick=()=>addScenario();
  }
  async function confirmExpense(month,itemId) {
    const account=scope.value,currency=response?.moneda,identity=App.Auth?.user?.id,selectedMonth=App.Store.mes;
    const item=response?.accounts?.find(a=>a.id_cuenta_principal===account)?.months.find(m=>m.mes===month)?.plan.scenarios.find(s=>s.id===itemId);
    if(!item || month>todayArgentina().slice(0,7)) return;
    const data=await App.API.fetch('/api/getDashboardData',{body:[account,...monthBounds(month)]});
    if(!panel.isConnected || scope.value!==account || identity!==App.Auth?.user?.id) return;
    const existing=(data.movimientos||[]).filter(m=>financialKind(m)==='EXPENSE' && (m.moneda||'ARS')===currency && m.fecha.slice(0,10)<=todayArgentina());
    const categories=(window._appCategorias||[]).filter(c=>c.tipo_mov==='EGRESO' && !['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(c.id_categoria));
    const modal=confirmationModal ||= new App.Modal('modal-confirm-planned-expense');
    const date=month===todayArgentina().slice(0,7)?todayArgentina():monthBounds(month)[1];
    modal.open({titulo:'Confirmar gasto',confirmLabel:'Confirmar gasto',body:`<form class="form-grid">
      <p class="planning-note full-width">Revisá el importe real. El gasto sale de «por confirmar» y pasa a tus movimientos. El estado de pago se administra después desde el movimiento.</p>
      <div class="form-group full-width"><label for="planned-existing">¿Ya está cargado?</label><select class="input" id="planned-existing" name="existingMovementId"><option value="">No, registrar un gasto nuevo</option>${existing.map(m=>`<option value="${App.Utils.escapeHtml(m.id_movimiento)}">${App.Utils.escapeHtml(m.descripcion)} · ${format(m.importe)} · ${App.Utils.escapeHtml(m.fecha.slice(0,10))}</option>`).join('')}</select><small>Si fue con tarjeta, cargá el consumo en Tarjetas y elegí acá el movimiento correspondiente.</small></div>
      <fieldset class="planned-new-fields full-width"><div class="form-grid">
        <div class="form-group full-width"><label for="planned-description">Descripción</label><input class="input" id="planned-description" name="descripcion" required maxlength="160" value="${App.Utils.escapeHtml(item.description)}"></div>
        <div class="form-group"><label for="planned-amount">Importe real (${currency})</label><input class="input" id="planned-amount" name="importe" type="number" min="0.01" step="0.01" required value="${Number(item.amount)}"></div>
        <div class="form-group"><label for="planned-date">Fecha del gasto</label><input class="input" id="planned-date" name="fecha" type="date" min="${month}-01" max="${date}" required value="${date}"></div>
        <div class="form-group"><label for="planned-category">Categoría</label><select class="input" id="planned-category" name="idCategoria" required><option value="">Elegí una categoría</option>${categories.map(c=>`<option value="${App.Utils.escapeHtml(c.id_categoria)}">${App.Utils.escapeHtml(c.nombre)}</option>`).join('')}</select></div>
        <div class="form-group"><label for="planned-method">Medio de pago</label><select class="input" id="planned-method" name="medioPago"><option>Transferencia</option><option>Débito</option><option>Efectivo</option></select></div>
      </div></fieldset></form>`,onConfirm:async m=>{
        if(App.Store.mes!==selectedMonth || scope.value!==account || identity!==App.Auth?.user?.id || currency!==(App.Store.globalCurrency||'ARS')) throw new Error('Cambió la cuenta o la moneda. Abrí la confirmación de nuevo.');
        const fields=Object.fromEntries(new FormData(m.getForm()));
        await App.API.fetch('/api/admin_confirmPlannedExpense',{body:{...fields,...(!fields.existingMovementId?{importe:Number(fields.importe)}:{}),cuenta:account,mes:month,moneda:currency,scenarioId:item.id}});
        App.API.invalidateAll();m.close();App.Events.emit('data:changed');App.Toast.success('Gasto confirmado. Podés revisar su pago en Movimientos.');
        if(panel.isConnected)await load();
      }});
    const select=modal.el.querySelector('#planned-existing');
    select.addEventListener('change',()=>{const fields=modal.el.querySelector('.planned-new-fields');fields.disabled=!!select.value;fields.hidden=!!select.value;});
  }
  scope.addEventListener('change',()=>load());panel.querySelector('.planning-horizon').addEventListener('change',render);
  panel.querySelector('.planning-edit').onclick=()=>edit();panel.addEventListener('click',event=>{const confirm=event.target.closest('[data-confirm-item]');if(confirm){confirmExpense(confirm.dataset.confirmMonth,confirm.dataset.confirmItem).catch(error=>App.Toast.error(error.message||'No se pudo abrir el gasto.'));return;}const button=event.target.closest('[data-plan-month]');if(button)edit(button.dataset.planMonth);});
  for(const name of ['store:cuenta-changed','store:mes-changed','store:moneda-changed','data:changed']) App.Events.on(name,()=>{if(panel.isConnected)load(name==='store:cuenta-changed');});
  window.addEventListener('data:changed',()=>{if(panel.isConnected)load();});
  panel.addEventListener('planning:refresh',()=>load());load(true);
}
