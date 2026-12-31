import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanAccountTransfer, transferRows } from '../shared/account-transfers.js';
import { summarize, savingAvailability, planMonth } from '../shared/financial-model.js';
import { canTogglePayment } from '../shared/operation.js';
import transfer from '../api_controllers/accountTransfers.js';
const input={origen:'personal',destino:'hogar',importe:200000,fecha:'2027-01-05',moneda:'ARS',descripcion:'Cubrir déficit'};
const accounts=[{id_cuenta_principal:'personal',nombre:'Personal'},{id_cuenta_principal:'hogar',nombre:'Hogar'}];
const id='11111111-1111-4111-8111-111111111111';
test('paired views move the available balance without counting income, expenses or savings',()=>{
 const rows=transferRows([{id,...cleanAccountTransfer(input)}],accounts), [from,to]=rows;
 const result=summarize([{tipo_mov:'INGRESO',importe:500000},from]);
 assert.equal(result.ingresos,500000);assert.equal(result.egresos,0);assert.equal(result.transferenciasSalientes,200000);
 assert.equal(savingAvailability(result,100000).disponible,200000);
 const household=summarize([{tipo_mov:'EGRESO',importe:188236},to]);
 assert.equal(household.ingresos,0);assert.equal(household.egresos,188236);assert.equal(household.resultado,11764);
 assert.equal(planMonth([from,to],{}).margenPlanificado,0);
 assert.equal(summarize(rows,'USD').resultado,0);
 assert.equal(canTogglePayment(from),false);
 assert.equal(from.account_transfer.id,to.account_transfer.id);
});
test('rejects transfer to same account, invalid amount, currency or date',()=>{
 for(const patch of [{destino:'personal'},{importe:0},{importe:0.001},{importe:Infinity},{moneda:'EUR'},{fecha:'2027-02-31'}])
  assert.throws(()=>cleanAccountTransfer({...input,...patch}),e=>e.status===400);
});
function fakeDb(){
 const saved=[],owned=accounts.map(a=>({...a,user_id:'user',activa:true})).concat([{id_cuenta_principal:'other',user_id:'other',activa:true}]);
 return {saved,from(table){
  const dataset=table==='account_transfers'?saved:owned;
  let filters=[],mutation=null,single=false;
  const q={select(){return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},in(k,v){filters.push(r=>v.includes(r[k]));return q;},
   insert(row){mutation=()=>{dataset.push(row);return [row];};return q;},update(fields){mutation=()=>dataset.filter(r=>filters.every(f=>f(r))).map(r=>Object.assign(r,fields));return q;},
   delete(){mutation=()=>{for(let i=dataset.length-1;i>=0;i--)if(filters.every(f=>f(dataset[i])))dataset.splice(i,1);return [];};return q;},
   maybeSingle(){single=true;return q;},single(){single=true;return q;},then(resolve,reject){const data=mutation?mutation():dataset.filter(r=>filters.every(f=>f(r)));return Promise.resolve({data:single?data[0]||null:data}).then(resolve,reject);}};
  return q;
 }};
}
const call=async(db,endpoint,body,user='user')=>{const res={status(n){this.code=n;return this;},json(b){this.body=b;return this;}};await transfer({query:{endpoint},body,db,user:{id:user}},res);return res.body;};
test('create, update and delete exactly one owned transfer; no partial writes or foreign destination',async()=>{
 const db=fakeDb();
 await assert.rejects(call(db,'createAccountTransfer',{...input,destino:'other'}),e=>e.status===403);
 assert.equal(db.saved.length,0);
 const created=(await call(db,'createAccountTransfer',input)).data;
 assert.equal(db.saved.length,1);
 await assert.rejects(call(db,'deleteAccountTransfer',{id:created.id},'other'),e=>e.status===404);
 await assert.rejects(call(db,'updateAccountTransfer',{...input,id:created.id,destino:'other'}),e=>e.status===403);
 assert.equal(db.saved[0].destino,'hogar');
 await call(db,'updateAccountTransfer',{...input,id:created.id,importe:150000});
 assert.equal(db.saved.length,1);assert.equal(db.saved[0].importe,150000);
 await call(db,'deleteAccountTransfer',{id:created.id});
 assert.equal(db.saved.length,0);
});
