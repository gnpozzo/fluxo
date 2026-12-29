import { projectAccount, simulateAccountTransfer } from '../../shared/account-overview.js';
import { monthBounds, money } from '../../shared/finance.js';

export async function openAccountOverview() {
  const accounts = App.Store.cuentas.filter(a => a.activa !== false);
  const month = App.Store.mes, currency = App.Store.globalCurrency || 'ARS';
  const identity = App.Auth?.user?.id, quote = App.Store.officialQuote;
  const format = value => App.Utils.formatearMonedaNativa(value,currency);
  if (!month || accounts.length < 2) return;
  const modal = new App.Modal('modal-account-overview');
  modal.open({titulo:'Comparar cuentas', size:'lg', confirmLabel:'',cancelLabel:'Cerrar',body:`
    <section class="account-overview">
      <p class="planning-note">Mes seleccionado · Disponible después de ahorro y gastos cargados. No es saldo bancario.</p>
      <div class="account-overview-result" role="status">Consultando cuentas…</div>
    </section>`});
  const root=document.querySelector('#modal-account-overview .account-overview');
  if(!root) return;
  const result=root.querySelector('.account-overview-result');
  try {
    const [start,end]=monthBounds(month);
    const prefs=App.Store.preferencias?.financial_plans || {};
    const rows=await Promise.all(accounts.map(async a=>{
      const resp=await App.API.swr('api_getDashboardData',[a.id_cuenta_principal,start,end,a.requiere_ajuste_cc_tc??false],App.API.defaultTtl);
      return projectAccount(a,resp.data,currency,quote,prefs[`${a.id_cuenta_principal}:${currency}:${month}`]?.reserve);
    }));
    if(!root.isConnected || identity!==App.Auth?.user?.id) return;
    result.textContent='';
    const total=money(rows.reduce((sum,a)=>sum+a.projected,0));
    const totalCard=document.createElement('div');totalCard.className='account-overview-total';
    totalCard.textContent='Consolidado proyectado: '+format(total);
    result.append(totalCard);
    if(rows.some(a=>a.incompleteFx)) {
      const warning=document.createElement('p');warning.className='account-overview-warning';
      warning.textContent='Resultado parcial: falta cotización oficial para incluir todos los consumos de tarjeta en USD.';
      result.append(warning);
    }
    const list=document.createElement('div');list.className='account-overview-list';result.append(list);
    const render=values=>{
      list.replaceChildren(...values.map(a=>{
        const item=document.createElement('div');item.className='account-overview-row';
        const label=document.createElement('div');const title=document.createElement('strong');title.textContent=a.name;
        const note=document.createElement('small');note.textContent='Ahorro previsto: '+format(a.saving)+(a.pendingRefunds?' · Reintegro pendiente: '+format(a.pendingRefunds):'');
        label.append(title,note);const value=document.createElement('strong');value.textContent=format(a.projected);
        value.classList.toggle('negativo',a.projected<0);item.append(label,value);return item;
      }));
    };
    render(rows);
    const form=document.createElement('form');form.className='account-transfer-simulation';
    form.innerHTML='<h3>Simular transferencia entre cuentas</h3><p class="planning-note">Previsualizá cómo cambia el disponible. No guarda registros ni mueve plata.</p><div class="planning-fields"><label>Origen<select class="input" name="from"></select></label><label>Destino<select class="input" name="to"></select></label><label>Importe<input class="input" name="amount" type="number" min="0" step="0.01" inputmode="decimal" value="0"></label></div><p role="status" class="planning-note"></p>';
    result.append(form);
    for(const name of ['from','to'])form.elements[name].replaceChildren(...rows.map(a=>new Option(a.name,a.id)));
    const deficit=rows.find(a=>a.projected<0),surplus=rows.find(a=>a.projected>0);
    if(deficit&&surplus){form.elements.from.value=surplus.id;form.elements.to.value=deficit.id;}
    else form.elements.to.value=rows[1].id;
    const update=()=>{
      try {
        if(!form.elements.amount.validity.valid)throw new Error('Revisá el importe.');
        const draft=simulateAccountTransfer(rows,form.elements.from.value,form.elements.to.value,form.elements.amount.value);
        render(draft.rows);form.querySelector('p[role=status]').textContent='El consolidado no cambia: '+format(draft.total);
      } catch(err){render(rows);form.querySelector('p[role=status]').textContent=err.message;}
    };
    form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('submit',e=>e.preventDefault());update();
  }catch(err){
    if(root.isConnected)result.textContent='No pude obtener todas las cuentas. Volvé a intentar; no se calculó un total parcial.';
  }
}
