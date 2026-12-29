import { money } from './finance.js';
import { financialKind } from './financial-model.js';

export function spendingProgress(rows = [], limits = {}) {
  const expenses = rows.filter(row => financialKind(row) === 'EXPENSE');
  const measure = (id, max) => {
    const limit=Number(max);
    if (!Number.isFinite(limit) || limit<=0) return null;
    const pool=id==='__total__' ? expenses : expenses.filter(row=>row.id_categoria===id);
    const used=money(pool.reduce((sum,row)=>sum+Math.abs(Number(row.importe)||0),0));
    const paid=money(pool.filter(row=>row.pagado).reduce((sum,row)=>sum+Math.abs(Number(row.importe)||0),0));
    return {id,limit:money(limit),used,paid,remaining:money(limit-used),percent:Math.round(used/limit*100)};
  };
  return [measure('__total__',limits.total), ...Object.entries(limits.categories||{}).map(([id,max])=>measure(id,max))].filter(Boolean);
}
