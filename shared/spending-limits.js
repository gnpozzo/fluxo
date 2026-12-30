import { money } from './finance.js';
import { financialKind } from './financial-model.js';

// Old numeric preferences remain fixed-amount objectives. Percentage settings
// are calculated in the active account/month/currency rather than stored as pesos.
export function normalizeObjective(value) {
  if(value == null || value==='')return null;
  if(typeof value==='object'){
    const mode=value.mode==='PERCENT'?'PERCENT':'FIXED';
    const n=Number(value.value);
    return Number.isFinite(n)&&n>0&&(mode!=='PERCENT'||n<=100)?{mode,value:n}:null;
  }
  const n=Number(value);
  return Number.isFinite(n)&&n>0?{mode:'FIXED',value:n}:null;
}

export function spendingProgress(rows = [], limits = {}) {
  const expenses = rows.filter(row => financialKind(row) === 'EXPENSE');
  const income=money(rows.filter(row=>financialKind(row)==='INCOME').reduce((n,r)=>n+Math.abs(Number(r.importe)||0),0));
  const measure = (id, max) => {
    const objective=normalizeObjective(max);
    if(!objective)return null;
    const limit=objective.mode==='PERCENT'?(income>0?money(income*objective.value/100):null):money(objective.value);
    const pool=id==='__total__'?expenses:expenses.filter(row=>row.id_categoria===id);
    const used=money(pool.reduce((sum,row)=>sum+Math.abs(Number(row.importe)||0),0));
    const paid=money(pool.filter(row=>row.pagado).reduce((sum,row)=>sum+Math.abs(Number(row.importe)||0),0));
    return {id,limit,used,paid,remaining:limit==null?null:money(limit-used),percent:limit>0?Math.round(used/limit*100):null,
      ...(objective.mode==='PERCENT'?{mode:'PERCENT',value:objective.value,income}: {})};
  };
  return [measure('__total__',limits.total),...Object.entries(limits.categories||{}).map(([id,max])=>measure(id,max))].filter(Boolean);
}
