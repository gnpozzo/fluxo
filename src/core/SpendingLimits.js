import { spendingProgress } from '../../shared/spending-limits.js';

const handlers=new WeakMap();
export function mountSpendingLimits(root, rows, incompleteFx=false) {
  if(!root) return;
  const account=App.Store.cuenta,currency=App.Store.globalCurrency||'ARS',month=App.Store.mes,identity=App.Auth?.user?.id;
  const key=`spending_limits:${account}:${currency}:${month}`;
  let limits=App.Store.preferencias?.[key] || {};
  const categories=(window._appCategorias||[]).filter(c=>c.tipo_mov==='EGRESO'&&!['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(c.id_categoria));
  const names=new Map(categories.map(c=>[c.id_categoria,c.nombre||c.nombre_categoria]));
  rows.forEach(row=>{if(row.id_categoria && row.categoria_nombre && !names.has(row.id_categoria))names.set(row.id_categoria,row.categoria_nombre);});
  const format=value=>App.Utils.formatearMonedaNativa(value,currency);
  const list=root.querySelector('.spending-limit-list');
  const button=root.querySelector('.spending-limit-edit');
  const info=root.querySelector('.spending-limit-note');
  const label=id=>id==='__total__'?'Gastos totales':names.get(id)||'Categoría';
  function render() {
    const data=spendingProgress(rows,limits);
    list.replaceChildren();
    if(!data.length) {
      const empty=document.createElement('p');empty.textContent='Todavía no definiste límites para este mes.';empty.className='planning-note';list.append(empty);return;
    }
    for(const entry of data){
      const item=document.createElement('div');item.className='spending-limit-item';
      const title=document.createElement('div');title.className='spending-limit-heading';
      const name=document.createElement('strong');name.textContent=label(entry.id);
      const percent=document.createElement('span');percent.textContent=entry.percent+'%';title.append(name,percent);
      const progress=document.createElement('progress');progress.max=entry.limit;progress.value=Math.min(entry.limit,entry.used);progress.setAttribute('aria-label',name.textContent+' utilizado');progress.dataset.state=entry.percent>=100?'over':entry.percent>=80?'near':'ok';
      const sub=document.createElement('div');sub.className='spending-limit-description';sub.textContent=`${format(entry.used)} de ${format(entry.limit)} · ${entry.remaining<0?'Exceso '+format(Math.abs(entry.remaining)):'Restan '+format(entry.remaining)}`;
      item.append(title,progress,sub);list.append(item);
    }
  }
  info.textContent=incompleteFx?'Comparación parcial: faltan consumos en USD sin cotización.':'Incluye gastos registrados y previstos. Los límites no son gastos adicionales.';
  if(handlers.has(button))button.removeEventListener('click',handlers.get(button));
  const edit=()=>{
    const ids=['__total__',...names.keys()];
    const modal=new App.Modal('modal-spending-limits');
    modal.open({titulo:'Límites de gastos del mes',size:'md',body:'<p class="planning-note">Indicá un máximo por categoría o para todos los gastos. Los campos vacíos quedan sin límite.</p><form class="spending-limits-form"></form>',confirmLabel:'Guardar límites',onConfirm:async()=>{
      const values={total:null,categories:{}};
      for(const input of document.querySelectorAll('#modal-spending-limits input')){
        if(!input.validity.valid)throw new Error('Ingresá importes mayores que cero o dejá el campo vacío.');
        if(input.value==='')continue;
        const amount=Number(input.value);if(!Number.isFinite(amount)||amount<=0)throw new Error('Revisá el importe.');
        if(input.dataset.category==='__total__')values.total=amount;else values.categories[input.dataset.category]=amount;
      }
      const response=await App.API.fetch('/api/admin_saveUserPreferences',{body:{preferencias:{[key]:values}}});
      if(!response.success)throw new Error(response.error||'No se pudieron guardar los límites.');
      if(identity===App.Auth?.user?.id)App.Store.setPreferencias(response.preferencias||{...App.Store.preferencias,[key]:values});
      if(App.Store.cuenta===account&&App.Store.mes===month&&(App.Store.globalCurrency||'ARS')===currency){limits=values;render();}
      modal.close();
    }});
    const form=document.querySelector('#modal-spending-limits form');
    if(!form)return;
    form.addEventListener('submit',e=>e.preventDefault());
    for(const id of ids){
      const wrap=document.createElement('label');wrap.textContent=label(id);
      const input=document.createElement('input');input.type='number';input.min='0.01';input.step='0.01';input.inputMode='decimal';input.className='input';input.dataset.category=id;
      const old=id==='__total__'?limits.total:limits.categories?.[id];
      input.value=old>0?String(old):'';input.placeholder='Sin límite';wrap.append(input);form.append(wrap);
    }
  };
  handlers.set(button,edit);button.addEventListener('click',edit);
  render();
}
