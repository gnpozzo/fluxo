const mounted = new WeakMap();
let plannerModal;

export function mountPlanner(root) {
  if (mounted.has(root) && root.contains(mounted.get(root))) return;
  const layout=root.querySelector('.ux-analytics-layout');
  if(!layout) return;
  const panel=document.createElement('section');panel.className='finset-card planning-panel';
  panel.innerHTML=`<div class="planning-heading"><div><h2 class="finset-card-title">Planificación</h2><p class="planning-note">Personal, familia y compromisos futuros · sin duplicar pagos de tarjeta</p></div><button class="btn btn-primary btn-sm planning-edit">Planificar mes</button></div>
    <div class="planning-controls"><label>Ámbito<select class="input planning-scope"></select></label><label>Horizonte<select class="input planning-horizon"><option value="3">3 meses</option><option value="6" selected>6 meses</option><option value="12">12 meses</option></select></label></div>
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
    results.innerHTML=`<div class="planning-metrics"><div><span>Resultado previsto</span><strong>${format(current.resultadoPrevisto)}</strong></div><div><span>Gastos pendientes registrados</span><strong>${format(current.egresosPendientes)}</strong></div><div><span>Presupuesto variable restante</span><strong>${format(current.presupuestado)}</strong></div></div>
      <p class="planning-note">${App.Utils.escapeHtml(response.cobertura)}</p>
      <details><summary>Ver proyección y simulaciones</summary><div class="planning-table-scroll" tabindex="0" role="region" aria-label="Proyección mensual"><table class="planning-table"><thead><tr><th>Mes</th><th>Comprometido</th><th>Recurrente estimado</th><th>Presupuesto sin consumir</th><th>Reservado</th><th>Margen del plan</th><th>Con simulación</th></tr></thead><tbody>${months.map(m=>`<tr><td><button class="btn btn-ghost btn-sm" data-plan-month="${m.mes}" ${scope.value==='ALL'?'disabled':''}>${App.Utils.escapeHtml(App.Utils.formatearMes(m.mes))}</button></td><td>${format(m.comprometido)}</td><td>${format(m.estimado)}</td><td>${format(m.presupuestado)}</td><td>${format(m.reservaPrevista)}</td><td class="${m.margenPlanificado<0?'negativo':''}">${format(m.margenPlanificado)}</td><td>${format(m.margenEscenario)}</td></tr>`).join('')}</tbody></table></div><p class="planning-note">La simulación se resta del margen, sin crear compras. Seleccioná un mes para editar su plan. En Todos los ámbitos, los pagos y compensaciones internos se excluyen del consumo.</p></details>`;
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
    const modal=plannerModal ||= new App.Modal('modal-financial-plan');
    modal.open({titulo:`Plan · ${account?.nombre||''} · ${App.Utils.formatearMes(month)}`,size:'lg',confirmLabel:'Guardar plan',
      body:`<form class="planning-form"><p class="planning-note">Importes en ${App.Store.globalCurrency||'ARS'}. Estos valores planifican; no crean movimientos.</p><div class="planning-fields"><label>Ingreso mensual previsto<input class="input" name="income" type="number" min="0" step="0.01" value="${Number(old.income||0)}"></label><label>Dinero a reservar<input class="input" name="reserve" type="number" min="0" step="0.01" value="${Number(old.reserve||0)}"></label><label>Aplicar presupuesto e ingresos<select class="input" name="repeat"><option value="1">Solo este mes</option><option value="3">Este mes y 2 siguientes</option><option value="6">Este mes y 5 siguientes</option><option value="12">Este mes y 11 siguientes</option></select></label></div><p class="planning-note">Ingresos: se usa el mayor entre lo registrado y lo previsto. Ahorro: los aportes cubren lo previsto y los retiros a cuenta corriente devuelven disponible. Los gastos que ya existen consumen el presupuesto de su categoría.</p><h3>Presupuesto por categoría</h3><div class="planning-budget-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-budget">Agregar categoría</button><h3>Simulaciones de este mes</h3><p class="planning-note">Probá una compra o cuota adicional sin alterar tus gastos. Las simulaciones no se repiten a otros meses.</p><div class="planning-scenario-rows"></div><button type="button" class="btn btn-outline btn-sm planning-add-scenario">Agregar simulación</button></form>`,
      onConfirm:async()=>{
        const form=modal.el.querySelector('form');if(!form.reportValidity())return;
        const fields=new FormData(form);
        const budgets=[...form.querySelectorAll('[data-budget-row]')].map(row=>({category:row.querySelector('select').value,amount:Number(row.querySelector('input').value)}));
        const scenarios=[...form.querySelectorAll('[data-scenario-row]')].map(row=>({description:row.querySelector('input[type=text]').value,amount:Number(row.querySelector('input[type=number]').value)}));
        if(new Set(budgets.map(b=>b.category)).size!==budgets.length){App.Toast.warning('Cada categoría debe aparecer una sola vez.');return;}
        await App.API.fetch('/api/admin_saveFinancialPlan',{body:{cuenta:account.id_cuenta_principal,mes:month,moneda:response.moneda,repeat:Number(fields.get('repeat')),plan:{income:Number(fields.get('income')),reserve:Number(fields.get('reserve')),budgets,scenarios}}});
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
      const row=document.createElement('div');row.className='planning-entry';row.dataset.scenarioRow='';
      row.innerHTML=`<input class="input" type="text" maxlength="160" aria-label="Descripción de simulación" placeholder="Ej. Cuota de heladera" required><input class="input" type="number" min="0" step="0.01" aria-label="Importe de simulación" required><button class="btn btn-ghost btn-sm" type="button">Quitar</button>`;
      row.querySelector('input[type=text]').value=scenario.description||'';row.querySelector('input[type=number]').value=Number(scenario.amount||0);row.querySelector('button').onclick=()=>row.remove();modal.el.querySelector('.planning-scenario-rows').append(row);
    }
    (old.budgets||[]).forEach(addBudget);(old.scenarios||[]).forEach(addScenario);
    modal.el.querySelector('.planning-add-budget').onclick=()=>addBudget();modal.el.querySelector('.planning-add-scenario').onclick=()=>addScenario();
  }
  scope.addEventListener('change',()=>load());panel.querySelector('.planning-horizon').addEventListener('change',render);
  panel.querySelector('.planning-edit').onclick=()=>edit();panel.addEventListener('click',event=>{const button=event.target.closest('[data-plan-month]');if(button)edit(button.dataset.planMonth);});
  for(const name of ['store:cuenta-changed','store:mes-changed','store:moneda-changed','data:changed']) App.Events.on(name,()=>{if(panel.isConnected)load(name==='store:cuenta-changed');});
  window.addEventListener('data:changed',()=>{if(panel.isConnected)load();});
  panel.addEventListener('planning:refresh',()=>load());load(true);
}
