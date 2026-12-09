const mounted = new WeakMap();
let plannerModal;

export function mountPlanner(root) {
  if (mounted.has(root) && root.contains(mounted.get(root))) return;
  if(!root) return;
  const panel=document.createElement('section');panel.className='finset-card planning-panel';
  panel.innerHTML=`<div class="planning-heading"><div><h2 class="finset-card-title">Simulador</h2><p class="planning-note">Probá gastos e ingresos futuros sin modificar tus cuentas</p></div><button class="btn btn-primary btn-sm planning-edit">Editar escenario del mes</button></div>
    <div class="planning-controls"><label>Cuenta<select class="input planning-scope"></select></label><label>Meses a mostrar<select class="input planning-horizon"><option value="3">3 meses</option><option value="6" selected>6 meses</option><option value="12">12 meses</option></select></label></div>
    <p class="planning-note">Solo simulación. Elegí el mes desde el calendario superior. Podés guardar, editar o quitar previsiones; nunca se convierten en movimientos ni consumos de tarjeta.</p>
    <div class="planning-results" aria-live="polite"></div>`;
  root.append(panel);mounted.set(root,panel);
  const scope=panel.querySelector('.planning-scope'),results=panel.querySelector('.planning-results');
  let response=null,requestId=0;
  const format=value=>App.Utils.formatearMonedaNativa(value,App.Store.globalCurrency||'ARS');
  function render() {
    if(!response?.months) return;
    const months=response.months.slice(0,Number(panel.querySelector('.planning-horizon').value));
    const current=months[0];
    const showCc=months.some(m=>m.reintegrosPendientes>0);
    panel.querySelector('.planning-edit').disabled=scope.value==='ALL';
    results.innerHTML=`<div class="planning-metrics"><div><span>Con este escenario</span><strong>${format(current.margenEscenario)}</strong></div><div><span>Según registros existentes</span><strong>${format(current.baseRegistrada)}</strong></div><div><span>Ingresos virtuales adicionales</span><strong>${format(current.ingresosVirtuales)}</strong></div></div>
      <p class="planning-note">${App.Utils.escapeHtml(response.cobertura)}</p>
      ${current.reintegrosPendientes>0?`<p class="planning-note">Reintegros pendientes ya descontados: ${format(current.reintegrosPendientes)}.</p>`:''}
      <details><summary>Ver los próximos meses</summary><div class="planning-table-scroll" tabindex="0" role="region" aria-label="Proyección mensual"><table class="planning-table"><thead><tr><th>Mes</th><th>Según registros existentes</th><th>Impacto virtual</th>${showCc?'<th>Reintegros pendientes ya descontados</th>':''}<th>Con este escenario</th></tr></thead><tbody>${months.map(m=>`<tr><td><button class="btn btn-ghost btn-sm" data-plan-month="${m.mes}" ${scope.value==='ALL'?'disabled':''}>${App.Utils.escapeHtml(App.Utils.formatearMes(m.mes))}</button></td><td>${format(m.baseRegistrada)}</td><td>${format(m.margenEscenario-m.baseRegistrada)}</td>${showCc?`<td>${format(m.reintegrosPendientes||0)}</td>`:''}<td class="${m.margenEscenario<0?'negativo':''}">${format(m.margenEscenario)}</td></tr>`).join('')}</tbody></table></div><p class="planning-note">Las cuotas y repeticiones cargadas se incluyen automáticamente. Los presupuestos completan lo que falta gastar. Los ingresos y gastos virtuales solo afectan esta herramienta. Seleccioná un mes para editarlo.</p></details>`;
    const account=response.accounts?.find(a=>a.id_cuenta_principal===scope.value);
    if(account) {
      const items=account.months.slice(0,Number(panel.querySelector('.planning-horizon').value)).flatMap(m=>[
        ...(m.plan.incomes||[]).map(item=>({...item,mes:m.mes,income:true})),
        ...(m.virtualExpenses||[]).map(item=>({...item,mes:m.mes}))
      ]);
      if(items.length)results.insertAdjacentHTML('beforeend',`<section class="planning-pending" aria-label="Previsiones virtuales"><h3>Previsiones virtuales guardadas</h3><p class="planning-note">Editá el mes de origen para cambiar o quitar una previsión. Al quitar una compra en cuotas, desaparecen todas sus cuotas virtuales.</p>${items.map(item=>`<div class="planning-pending-row"><div><strong>${App.Utils.escapeHtml(item.description)}</strong><span>${App.Utils.escapeHtml(App.Utils.formatearMes(item.mes))} · ${item.income?'+':'−'} ${format(item.amount)}${item.installments>1?` · Cuota ${item.installment}/${item.installments}`:''}</span></div><button type="button" class="btn btn-outline btn-sm" data-plan-month="${item.origin||item.mes}">Editar</button></div>`).join('')}</section>`);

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
    const account=response.accounts?.find(a=>a.id_cuenta_principal===scope.value),old=account?.months.find(m=>m.mes===month)?.plan || account?.plans?.[month] || {};
    const categories=(window._appCategorias||[]).filter(c=>c.tipo_mov==='EGRESO' && !['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(c.id_categoria));
    const currency=response.moneda,identity=App.Auth?.user?.id;
    const modal=plannerModal ||= new App.Modal('modal-financial-plan');
    modal.open({titulo:`Escenario virtual · ${account?.nombre||''} · ${App.Utils.formatearMes(month)}`,size:'lg',confirmLabel:'Guardar escenario',
      body:`<form class="planning-form"><p class="planning-note">Importes en ${App.Store.globalCurrency||'ARS'}. Estos valores planifican; no crean movimientos.</p><h3>Gastos y compras virtuales</h3><p class="planning-note">Ingresá el importe total y la cantidad de cuotas sin interés (1 para pago único). La primera cuota corresponde a este mes. No se agrega nada en Tarjetas. El gasto real se registra por separado cuando ocurra.</p><div class="planning-scenario-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-scenario">Agregar gasto virtual</button><h3>Ingresos adicionales virtuales</h3><p class="planning-note">Se suman al ingreso base solo en este escenario. Ejemplos: aguinaldo o plus vacacional. Si luego los registrás como ingresos reales, quitá la previsión para no sumarlos dos veces.</p><div class="planning-income-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-income">Agregar ingreso virtual</button><details class="planning-advanced"><summary>Opciones adicionales: presupuestos y ahorro virtual</summary><div class="planning-fields"><label>Ingreso total estimado (opcional)<input class="input" name="income" type="number" min="0" step="0.01" value="${Number(old.income||0)}"></label><label>Ahorro virtual a reservar<input class="input" name="reserve" type="number" min="0" step="0.01" value="${Number(old.reserve||0)}"></label><label>Repetir estos valores<select class="input" name="repeat"><option value="1">Solo este mes</option><option value="3">Este mes y 2 siguientes</option><option value="6">Este mes y 5 siguientes</option><option value="12">Este mes y 11 siguientes</option></select></label></div><p class="planning-note">Ingresos: se usa el mayor entre lo registrado y lo previsto. Ahorro: los aportes cubren lo previsto y los retiros a cuenta corriente devuelven disponible. Los gastos que ya existen consumen el presupuesto de su categoría. El ahorro virtual no modifica el objetivo del módulo Ahorro. Repetir valores conserva las compras e ingresos adicionales de los meses siguientes.</p><h3>Presupuesto por categoría</h3><div class="planning-budget-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-budget">Agregar categoría</button></details><hr><button type="button" class="btn btn-outline btn-sm planning-clear">Quitar escenario de este mes</button><p class="planning-note">Vacía los importes virtuales de este mes. Presioná Guardar para aplicar; los registros reales se conservan.</p></form>`,
      onConfirm:async()=>{
        if(identity!==App.Auth?.user?.id || account.id_cuenta_principal!==scope.value || currency!==(App.Store.globalCurrency||'ARS')) throw new Error('Cambió la cuenta o la moneda. Abrí el plan de nuevo.');
        const form=modal.el.querySelector('form');if(!form.reportValidity())return;
        const fields=new FormData(form);
        const budgets=[...form.querySelectorAll('[data-budget-row]')].map(row=>({category:row.querySelector('select').value,amount:Number(row.querySelector('input').value)}));
        const readItem=row=>({...(row.dataset.itemId?{id:row.dataset.itemId}:{}),description:row.querySelector('input[type=text]').value,amount:Number(row.querySelector('input[type=number]').value),installments:Number(row.querySelector('[data-installments]')?.value||1)});
        const scenarios=[...form.querySelectorAll('[data-scenario-row]')].map(readItem),incomes=[...form.querySelectorAll('[data-income-row]')].map(readItem);
        if(new Set(budgets.map(b=>b.category)).size!==budgets.length){App.Toast.warning('Cada categoría debe aparecer una sola vez.');return;}
        await App.API.fetch('/api/admin_saveFinancialPlan',{body:{cuenta:account.id_cuenta_principal,mes:month,moneda:currency,repeat:Number(fields.get('repeat')),plan:{income:Number(fields.get('income')),reserve:Number(fields.get('reserve')),budgets,scenarios,incomes}}});
        App.API.invalidatePattern('FinancialPlan');modal.close();App.Toast.success('Escenario virtual guardado. Tus cuentas no cambiaron.');await load();
      }});
    function addBudget(budget={}) {
      const row=document.createElement('div');row.className='planning-entry';row.dataset.budgetRow='';
      const select=document.createElement('select');select.className='input';select.required=true;select.setAttribute('aria-label','Categoría');
      select.append(...categories.map(c=>new Option(c.nombre,c.id_categoria)));if(budget.category)select.value=budget.category;
      const input=document.createElement('input');input.className='input';input.type='number';input.min='0';input.step='0.01';input.required=true;input.value=Number(budget.amount||0);input.setAttribute('aria-label','Presupuesto');
      const remove=document.createElement('button');remove.type='button';remove.className='btn btn-ghost btn-sm';remove.textContent='Quitar';remove.onclick=()=>row.remove();row.append(select,input,remove);modal.el.querySelector('.planning-budget-rows').append(row);
    }
    function addScenario(scenario={},income=false) {
      const row=document.createElement('div');row.className='planning-entry';if(income)row.dataset.incomeRow='';else row.dataset.scenarioRow='';if(scenario.id)row.dataset.itemId=scenario.id;
      row.innerHTML=`<input class="input" type="text" maxlength="160" aria-label="Descripción de la previsión" placeholder="Descripción" required><input class="input" type="number" min="0" step="0.01" aria-label="Importe total" placeholder="Importe total" required>${income?'':'<input class="input" data-installments type="number" min="1" max="120" step="1" value="1" aria-label="Cantidad de cuotas sin interés" title="Cantidad de cuotas sin interés">'}<button class="btn btn-ghost btn-sm" type="button">Quitar</button>`;
      row.querySelector('input[type=text]').value=scenario.description||'';row.querySelector('input[type=number]').value=Number(scenario.amount||0);if(!income)row.querySelector('[data-installments]').value=scenario.installments||1;row.querySelector('button').onclick=()=>row.remove();modal.el.querySelector(income?'.planning-income-rows':'.planning-scenario-rows').append(row);
    }
    modal.el.querySelector('.planning-clear').onclick=()=>{modal.el.querySelectorAll('.planning-entry').forEach(row=>row.remove());modal.el.querySelectorAll('input[name=income],input[name=reserve]').forEach(input=>input.value='0');modal.el.querySelector('select[name=repeat]').value='1';};
    (old.budgets||[]).forEach(addBudget);(old.scenarios||[]).forEach(item=>addScenario(item));(old.incomes||[]).forEach(item=>addScenario(item,true));
    modal.el.querySelector('.planning-add-budget').onclick=()=>addBudget();modal.el.querySelector('.planning-add-scenario').onclick=()=>addScenario();modal.el.querySelector('.planning-add-income').onclick=()=>addScenario({},true);
  }
  scope.addEventListener('change',()=>load());panel.querySelector('.planning-horizon').addEventListener('change',render);
  panel.querySelector('.planning-edit').onclick=()=>edit();panel.addEventListener('click',event=>{const button=event.target.closest('[data-plan-month]');if(button)edit(button.dataset.planMonth);});
  for(const name of ['store:cuenta-changed','store:mes-changed','store:moneda-changed','data:changed']) App.Events.on(name,()=>{if(panel.isConnected)load(name==='store:cuenta-changed');});
  window.addEventListener('data:changed',()=>{if(panel.isConnected)load();});
  panel.addEventListener('planning:refresh',()=>load());load(true);
}
