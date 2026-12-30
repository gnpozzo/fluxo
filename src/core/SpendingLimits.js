import { spendingProgress, normalizeObjective } from '../../shared/spending-limits.js';
import { financialKind, rollingMonths } from '../../shared/financial-model.js';

const handlers=new WeakMap();
let objectivesModal;
const keyFor=(account,currency,month)=>`spending_limits:${account}:${currency}:${month}`;
const context=()=>({account:App.Store.cuenta,currency:App.Store.globalCurrency||'ARS',month:App.Store.mes,identity:App.Auth?.user?.id});
const read=()=>{const {account,currency,month}=context();return App.Store.preferencias?.[keyFor(account,currency,month)]||{};};

function progressNode(entry,currency,partial=false){
  const format=value=>App.Utils.formatearMonedaNativa(value,currency);
  const box=document.createElement('div');box.className='spending-objective-progress';
  const heading=document.createElement('div');heading.className='spending-objective-caption';
  const label=document.createElement('span');
  label.textContent=entry.mode==='PERCENT'? `Objetivo ${entry.value}% de ingresos`:'Objetivo';
  const value=document.createElement('strong');value.textContent=entry.limit==null?'Sin ingresos':format(entry.limit);
  heading.append(label,value);box.append(heading);
  if(entry.limit>0){
    const bar=document.createElement('progress');bar.max=entry.limit;bar.value=Math.min(entry.limit,entry.used);
    bar.dataset.state=entry.percent>100?'over':entry.percent>=80?'near':'ok';
    bar.setAttribute('aria-label','Avance del objetivo');bar.setAttribute('aria-valuetext',`${entry.percent}% del objetivo`);
    const text=document.createElement('small');
    text.textContent=`${entry.percent}% · ${entry.remaining<0?'Por encima '+format(-entry.remaining):'Restan '+format(entry.remaining)}${partial?' · parcial':''}`;
    box.append(bar,text);
  }else if(entry.mode==='PERCENT'){
    const text=document.createElement('small');text.textContent='Se calculará al cargar ingresos.';box.append(text);
  }
  return box;
}

export function renderCategoryObjectives(list,rows){
  if(!list)return;
  const {currency}=context();
  const all=new Map(spendingProgress(rows,read()).map(e=>[e.id,e]));
  list.querySelectorAll('[data-objective-category]').forEach(group=>{
    group.querySelector(':scope > .spending-objective-progress')?.remove();
    const entry=all.get(group.dataset.objectiveCategory);
    if(entry)group.querySelector(':scope > .fca-header')?.after(progressNode(entry,currency));
  });
}

export function mountSpendingLimits(root,rows,incompleteFx=false){
  if(!root)return;
  const {account,currency,month,identity}=context();
  const key=keyFor(account,currency,month);
  const button=root.querySelector('#dash-spending-objectives-edit');
  const totalBox=root.querySelector('#dash-spending-limits');
  if(!button||!totalBox)return;
  let limits=read();
  const validCategories=(window._appCategorias||[]).filter(c=>c.tipo_mov==='EGRESO'&&!['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(c.id_categoria));
  const names=new Map(validCategories.map(c=>[c.id_categoria,c.nombre||c.nombre_categoria]));
  rows.filter(r=>financialKind(r)==='EXPENSE').forEach(r=>{if(r.id_categoria&&r.categoria_nombre&&!names.has(r.id_categoria))names.set(r.id_categoria,r.categoria_nombre);});
  // Preserve existing objectives even when their category has no movement this month.
  for(const category of Object.keys(limits.categories||{}))if(!names.has(category))names.set(category,'Categoría sin movimientos');
  const format=value=>App.Utils.formatearMonedaNativa(value,currency);
  const title=id=>id==='__total__'?'Total de gastos':names.get(id)||'Categoría';
  const income=rows.filter(r=>financialKind(r)==='INCOME').reduce((n,r)=>n+Math.abs(Number(r.importe)||0),0);
  const current=()=>{const ctx=context();return ctx.account===account&&ctx.month===month&&ctx.currency===currency&&ctx.identity===identity;};
  const render=()=>{
    const entry=spendingProgress(rows,limits).find(e=>e.id==='__total__');
    totalBox.replaceChildren();
    totalBox.hidden=!entry;
    if(entry)totalBox.append(progressNode(entry,currency,incompleteFx));
    renderCategoryObjectives(root.querySelector('#dash-mov-list'),rows);
  };
  if(handlers.has(button))button.removeEventListener('click',handlers.get(button));
  const edit=()=>{
    if(!current())return;
    limits=read();
    const modal=objectivesModal ||= new App.Modal('modal-spending-limits');
    modal.open({titulo:'Objetivos de gastos',size:'lg',body:`
      <p class="planning-note">Elegí un monto fijo o un porcentaje de los ingresos del mes. Podés superar un objetivo; sirve para medir tu presupuesto.</p>
      <form class="spending-objectives-form"><label class="objective-search">Buscar categoría<input class="input" type="search" placeholder="Buscar…" id="objective-search"></label>
      <div class="objective-list"></div>
      <label class="objective-repeat">Aplicar a<select class="input" name="repeat"><option value="1">Solo este mes</option><option value="3">Este mes y los 2 siguientes</option><option value="6">Este mes y los 5 siguientes</option><option value="12">Este mes y los 11 siguientes</option></select></label>
      <small>Dejá el importe vacío si no querés un objetivo. Al repetir, se copiarán estos objetivos a los meses elegidos.</small></form>`,confirmLabel:'Guardar objetivos',onConfirm:async()=>{
      if(!current())throw new Error('Cambió la cuenta, el mes o la moneda.');
      const form=modal.el.querySelector('form');
      if(!form.reportValidity())return;
      const values={total:null,categories:{}};
      for(const input of form.querySelectorAll('input[data-category]')){
        if(!input.value.trim())continue;
        const mode=input.closest('.objective-row').querySelector('select').value;
        const objective=normalizeObjective({mode,value:input.value});
        if(!objective)throw new Error('Ingresá un monto positivo o un porcentaje de ingresos entre 0 y 100.');
        // Keep fixed amounts in the original numeric representation for compatibility with production.
        const value=mode==='FIXED'?objective.value:objective;
        if(input.dataset.category==='__total__')values.total=value;else values.categories[input.dataset.category]=value;
      }
      const repeat=Number(form.elements.repeat.value);
      const updates=Object.fromEntries(rollingMonths(month,repeat).map(m=>[keyFor(account,currency,m),values]));
      const response=await App.API.fetch('/api/admin_saveUserPreferences',{body:{preferencias:updates}});
      if(!response.success)throw new Error(response.error||'No se pudieron guardar los objetivos.');
      if(identity===App.Auth?.user?.id)App.Store.setPreferencias(response.preferencias||{...App.Store.preferencias,...updates});
      if(current()){limits=values;render();}
      modal.close();
    }});
    const form=modal.el.querySelector('form');if(!form)return;
    form.addEventListener('submit',e=>e.preventDefault());
    const list=form.querySelector('.objective-list');
    const categories=[...names.keys()].sort((a,b)=>title(a).localeCompare(title(b),'es-AR'));
    for(const id of ['__total__',...categories]){
      const row=document.createElement('div');row.className='objective-row';row.dataset.label=title(id).toLocaleLowerCase('es-AR');
      const name=document.createElement('strong');name.textContent=title(id);
      const controls=document.createElement('div');controls.className='objective-controls';
      const select=document.createElement('select');select.className='input';select.setAttribute('aria-label','Tipo de objetivo: '+title(id));
      select.append(new Option('Monto fijo','FIXED'),new Option('% de ingresos','PERCENT'));
      const input=document.createElement('input');input.type='number';input.inputMode='decimal';input.min='0.01';input.step='0.01';input.className='input';input.dataset.category=id;input.setAttribute('aria-label','Importe o porcentaje: '+title(id));
      const old=normalizeObjective(id==='__total__'?limits.total:limits.categories?.[id]);select.value=old?.mode||'FIXED';input.value=old?String(old.value):'';
      const preview=document.createElement('small');preview.className='objective-equivalent';
      const update=()=>{
        input.placeholder=select.value==='PERCENT'?'%':'Sin objetivo';
        if(select.value==='PERCENT'){input.max='100';preview.textContent=input.value&&income>0?'Equivale a '+format(income*Number(input.value)/100):income<=0?'Sin ingresos para calcular':'';}
        else{input.removeAttribute('max');preview.textContent='';}
      };
      input.addEventListener('input',update);select.addEventListener('change',update);update();
      controls.append(select,input);row.append(name,controls,preview);list.append(row);
    }
    form.querySelector('#objective-search').addEventListener('input',e=>{const q=e.target.value.trim().toLocaleLowerCase('es-AR');for(const row of list.children)row.hidden=!row.dataset.label.includes(q);});
  };
  handlers.set(button,edit);button.addEventListener('click',edit);render();
}
