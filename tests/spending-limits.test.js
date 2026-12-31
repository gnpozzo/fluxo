import test from 'node:test';
import assert from 'node:assert/strict';
import { spendingProgress } from '../shared/spending-limits.js';
test('counts actual and predicted expenses, excludes transfers to savings and payment of statements',()=>{
  const rows=[{tipo_mov:'EGRESO',id_categoria:'food',importe:40,pagado:true},{tipo_mov:'EGRESO',id_categoria:'food',importe:80},{tipo_mov:'EGRESO',id_categoria:'CAT_PAGO_TC',importe:500,pagado:true},{tipo_mov:'EGRESO',id_categoria:'CAT_AHORRO',importe:1000},{tipo_mov:'INGRESO',id_categoria:'salary',importe:500}];
  const result=spendingProgress(rows,{total:100,categories:{food:150}});
  assert.deepEqual(result,[{id:'__total__',limit:100,used:120,paid:40,remaining:-20,percent:120},{id:'food',limit:150,used:120,paid:40,remaining:30,percent:80}]);
  assert.deepEqual(spendingProgress(rows,{total:0,categories:{food:null}}),[]);
});
test('percentage objectives follow actual account income and avoid internal cash flows',()=>{
  const rows=[{tipo_mov:'INGRESO',importe:2000},{tipo_mov:'INGRESO',id_categoria:'CAT_REINTEGRO_TC',importe:100},{tipo_mov:'EGRESO',id_categoria:'food',importe:180}];
  const limits={total:1000,categories:{food:{mode:'PERCENT',value:10}}};
  let food=spendingProgress(rows,limits).find(v=>v.id==='food');
  assert.equal(food.limit,200);assert.equal(food.percent,90);
  food=spendingProgress([{...rows[0],importe:3000},...rows.slice(1)],limits).find(v=>v.id==='food');
  assert.equal(food.limit,300);assert.equal(food.percent,60);
  food=spendingProgress(rows.slice(1),limits).find(v=>v.id==='food');
  assert.equal(food.limit,null);assert.equal(food.percent,null);assert.equal(food.used,180);
});
