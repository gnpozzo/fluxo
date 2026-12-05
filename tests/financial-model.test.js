import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, rollingMonths, cardProjection, planMonth, certainty, CASH_ROUTES, savingAvailability } from '../shared/financial-model.js';
import projection from '../api_controllers/getProyeccionTC.js';
import planner from '../api_controllers/getFinancialPlan.js';
import savePlan from '../api_controllers/admin_saveFinancialPlan.js';
import confirmExpense from '../api_controllers/admin_confirmPlannedExpense.js';
import { scenarioItems } from '../api_lib/financial-plans.js';

const expense=(amount,extra={})=>({tipo_mov:'EGRESO',importe:amount,fecha:'2026-12-09',moneda:'ARS',id_categoria:'FOOD',...extra});
test('consumption excludes card payment, internal compensation, savings and invested principal',()=>{
  const rows=[{tipo_mov:'INGRESO',importe:1000},expense(400,{pagado:true}),expense(100),expense(400,{id_categoria:'CAT_PAGO_TC'}),expense(100,{id_categoria:'CAT_AHORRO'}),expense(200,{id_categoria:'CAT_INVERSION'}),{tipo_mov:'INGRESO',importe:200,id_categoria:'CAT_INVERSION'},{tipo_mov:'INGRESO',importe:100,id_categoria:'CAT_REINTEGRO_TC'},expense(75,{moneda:'USD'})];
  const result=summarize(rows);
  assert.equal(result.ingresos,1000);assert.equal(result.egresos,500);assert.equal(result.resultado,500);
  assert.equal(result.reservas,300);assert.equal(result.egresosPendientes,100);assert.equal(result.egresosSaldados,400);
  assert.equal(summarize(rows,'USD').egresos,75);
  assert.equal(summarize([expense(40,{moneda:null})],'ARS').egresos,40,'legacy rows without a currency remain pesos');
  assert.equal(summarize([expense(150),{tipo_mov:'INGRESO',importe:100}]).resultado,-50,'deficit must not disappear');
});
test('rolling forecast crosses year boundary and persisted installments count once',()=>{
  assert.deepEqual(rollingMonths('2026-12',3),['2026-12','2027-01','2027-02']);
  const rows=[expense(100,{cuota_actual:1,cuota_total:3}),expense(100,{fecha:'2027-01-09',cuota_actual:2,cuota_total:3}),expense(100,{fecha:'2027-02-09',cuota_actual:3,cuota_total:3}),expense(50,{moneda:'USD'})];
  assert.deepEqual(cardProjection(rows,'2026-12','ARS').slice(0,4).map(r=>r.total),[100,100,100,0]);
  assert.equal(cardProjection(rows,'2026-12','USD')[0].total,50);
});
test('recorded taxes remain expenses; future recurring estimates are labelled separately',()=>{
  assert.equal(certainty(expense(10,{fecha:'2027-01-09',recur_group_id:'REC_X'}),'2026-12-04'),'ESTIMATED');
  assert.equal(certainty(expense(10,{fecha:'2027-01-09',cuota_actual:2,cuota_total:3}),'2026-12-04'),'COMMITTED');
  const result=cardProjection([expense(100,{descripcion:'Netflix'}),expense(21,{descripcion:'IVA RG'}),expense(500,{fecha:'2027-01-01',moneda:'USD'})],'2026-12','ARS')[0];
  assert.equal(result.total,121,'no taxes invented from merchant names');
});
test('budgets fill remaining expense only and scenarios never mutate actual ledger',()=>{
  const rows=[expense(60),expense(10,{recur_group_id:'REC_X',fecha:'2027-01-01'}),expense(20,{id_categoria:'CAT_AHORRO'})];
  const before=JSON.stringify(rows);
  const result=planMonth(rows,{income:200,reserve:30,budgets:[{category:'FOOD',amount:100}],scenarios:[{description:'Compra',amount:25}]},'ARS','2026-12-04');
  assert.equal(result.comprometido,60);assert.equal(result.estimado,10);assert.equal(result.presupuestado,30);
  assert.equal(result.resultadoPrevisto,100);assert.equal(result.margenPlanificado,70);assert.equal(result.margenEscenario,45);
  assert.equal(JSON.stringify(rows),before);assert.equal(planMonth([expense(150)],{budgets:[{category:'FOOD',amount:100}]}).presupuestado,0);
});

function database() {
  const tables={cuentas_principales:[{id_cuenta_principal:'mine',nombre:'Personal',activa:true,user_id:'user'}],tarjetas:[{id_tarjeta:'card',id_cuenta_principal:'mine',nombre:'Visa',user_id:'user'}],consumos_tc:[{...expense(100),id_tarjeta:'card',user_id:'user'},{...expense(20,{moneda:'USD'}),id_tarjeta:'card',user_id:'user'},{...expense(9999),id_tarjeta:'foreign',user_id:'other'}],movimientos:[{...expense(100),id_cuenta_principal:'mine',user_id:'user'},{...expense(9999),id_cuenta_principal:'foreign',user_id:'other'}],perfiles_usuario:[{id:'user',preferencias:{unrelated:true}}],logs:[],categorias:[{id_categoria:'FOOD',user_id:null,tipo_mov:'EGRESO'}]};
  return {tables,from(table){let values=tables[table]||[],single=false,upsert=null,inserts=null;
    const query={select(){return query;},eq(key,value){values=values.filter(r=>r[key]===value);return query;},in(key,ids){values=values.filter(r=>ids.includes(r[key]));return query;},gte(key,v){values=values.filter(r=>r[key]>=v);return query;},lte(key,v){values=values.filter(r=>r[key]<=v);return query;},order(){return query;},limit(n){values=values.slice(0,n);return query;},maybeSingle(){single=true;return query;},insert(row){inserts=row;return query;},upsert(row){upsert=row;return query;},range(){return query;},then(resolve,reject){if(inserts)tables[table].push(inserts);if(upsert)tables[table]=[upsert];return Promise.resolve({data:single?values[0]||null:values}).then(resolve,reject);}};return query;
  }};
}
const run=async(handler,body,db=database())=>{const res={code:200,status(n){this.code=n;return this;},json(body){this.body=body;return this;}};await handler({method:'POST',db,user:{id:'user'},body},res);return res;};
test('projection endpoint scopes ownership and returns currency-separated filterable detail',async()=>{
  const result=await run(projection,{args:['mine','2026-12']});assert.equal(result.code,200);
  assert.equal(result.body.consumos.length,2);assert.equal(result.body.porMoneda.ARS[0].total,100);assert.equal(result.body.porMoneda.USD[0].total,20);
});
test('planner excludes foreign accounts even in consolidated mode and preserves unrelated preferences',async()=>{
  const db=database();
  await run(savePlan,{cuenta:'mine',mes:'2026-12',moneda:'ARS',repeat:3,plan:{income:500,budgets:[{category:'FOOD',amount:200}],scenarios:[{amount:50,description:'Prueba'}]}},db);
  const prefs=db.tables.perfiles_usuario[0].preferencias;
  assert.equal(prefs.unrelated,true);assert.equal(prefs.financial_plans['mine:ARS:2027-01'].scenarios.length,0);
  const result=await run(planner,{cuenta:'ALL',mes:'2026-12',moneda:'ARS'},db);
  assert.equal(result.body.months[0].egresos,100);assert.equal(result.body.months[0].margenPlanificado,300);assert.equal(result.body.months[0].margenEscenario,250);
  assert.equal((await run(planner,{cuenta:'foreign',mes:'2026-12'})).code,403);
  await assert.rejects(run(savePlan,{cuenta:'foreign',mes:'2026-12'}),e=>e.status===403);
  await assert.rejects(run(savePlan,{cuenta:'mine',mes:'2026-12',plan:{income:-1}}),e=>e.status===400);
  await assert.rejects(run(savePlan,{cuenta:'mine',mes:'2026-12',plan:{budgets:[{category:'FOOD',amount:100},{category:'FOOD',amount:100}]}}),e=>e.status===400);
});

test('confirmed savings replace planned saving, and a withdrawal releases cash even when the goal was met',()=>{
  const income={tipo_mov:'INGRESO',importe:2000,moneda:'ARS'};
  const saving={...expense(800),id_categoria:'CAT_AHORRO'};
  const withdrawal={...saving,tipo_mov:'INGRESO',importe:200};
  assert.equal(planMonth([income],{reserve:800}).margenPlanificado,1200);
  assert.equal(planMonth([income,saving],{reserve:800}).ahorroPendiente,0);
  assert.equal(planMonth([income,saving],{reserve:800}).margenPlanificado,1200);
  const released=planMonth([income,saving,withdrawal],{reserve:800});
  assert.equal(released.margenPlanificado,1400);
  assert.equal(released.ingresos,2000);
  assert.equal(released.egresos,0);
  assert.equal(savingAvailability(summarize([withdrawal])).disponible,200);
});
test('routing through savings or broker does not double count and sale proceeds are not yet available',()=>{
  const income={tipo_mov:'INGRESO',importe:2000,moneda:'ARS'};
  const deposit=expense(800,{id_categoria:'CAT_AHORRO'});
  const toBroker={...deposit,importe:500,tipo_mov:'INGRESO',medio_pago:CASH_ROUTES.SAVINGS_BROKER};
  const buy=expense(500,{id_categoria:'CAT_INVERSION',medio_pago:CASH_ROUTES.BROKER_INTERNAL});
  const sale={...buy,tipo_mov:'INGRESO',importe:600};
  const rows=[income,deposit,toBroker,buy,sale];
  assert.equal(planMonth(rows,{reserve:800}).margenPlanificado,1200);
  assert.equal(planMonth([...rows,{...sale,importe:100,medio_pago:CASH_ROUTES.BROKER_CASH}],{reserve:800}).margenPlanificado,1300);
  const direct={...buy,importe:800,medio_pago:CASH_ROUTES.BROKER_CASH};
  assert.equal(planMonth([income,direct],{reserve:800}).margenPlanificado,1200);
  const dollar={...direct,moneda:'USD'};
  assert.equal(planMonth([income,dollar],{},'ARS').margenPlanificado,2000);
  assert.equal(planMonth([income,dollar],{},'USD').margenPlanificado,-800);
});
test('updating only the savings goal preserves other plan fields',async()=>{
  const db=database(), base={cuenta:'mine',mes:'2026-12'};
  const plan={income:500,reserve:20,budgets:[{category:'FOOD',amount:200}],scenarios:[{amount:50,description:'Prueba'}]};
  await run(savePlan,{...base,plan},db);
  const original=structuredClone(db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-12']);
  await run(savePlan,{...base,reserveOnly:true,plan:{reserve:80}},db);
  assert.deepEqual(db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-12'],{...original,reserve:80});
  await assert.rejects(run(savePlan,{...base,reserveOnly:true,repeat:3,plan:{reserve:30}},db),e=>e.status===400);
});


test('a forecast becomes one actual expense, remains unpaid and cannot be recreated by stale plan saves',async()=>{
  const db=database(),base={cuenta:'mine',mes:'2026-01',moneda:'ARS'};
  const initial={income:500,reserve:20,budgets:[],scenarios:[{description:'Ajuste matrícula Adoratrices',amount:100}]};
  await run(savePlan,{...base,plan:initial},db);
  const old=structuredClone(db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-01']);
  const id=old.scenarios[0].id;
  const body={...base,scenarioId:id,fecha:'2026-01-05',importe:120,descripcion:'Ajuste matrícula Adoratrices',idCategoria:'FOOD',medioPago:'Transferencia'};
  const count=db.tables.movimientos.length;
  const first=await run(confirmExpense,body,db);
  assert.equal(first.code,200);assert.equal(db.tables.movimientos.length,count+1);
  const actual=db.tables.movimientos.at(-1);assert.equal(actual.importe,120);assert.equal(actual.pagado,undefined);
  const saved=db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-01'];
  assert.equal(saved.scenarios.length,0);assert.equal(saved.confirmedExpenses[id].idMovimiento,actual.id_movimiento);
  assert.equal(planMonth([actual],saved).margenEscenario,360);
  const replay=await run(confirmExpense,body,db);assert.equal(replay.body.alreadyConfirmed,true);assert.equal(db.tables.movimientos.length,count+1);
  await run(savePlan,{...base,plan:old},db);
  assert.equal(db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-01'].scenarios.length,0);
});
test('existing actual expenses can cover a forecast without a second movement; foreign or future entries are rejected',async()=>{
  const db=database(),base={cuenta:'mine',mes:'2026-12',moneda:'ARS'};
  const legacy={scenarios:[{description:'Matrícula',amount:100},{description:'Otro ajuste',amount:50}]};
  db.tables.perfiles_usuario[0].preferencias.financial_plans={'mine:ARS:2026-12':legacy};
  const id=scenarioItems(legacy)[0].id;
  db.tables.movimientos.push({...expense(105,{fecha:'2026-12-01'}),id_movimiento:'actual',user_id:'user',id_cuenta_principal:'mine'});
  const count=db.tables.movimientos.length;
  const linked=await run(confirmExpense,{...base,scenarioId:id,existingMovementId:'actual'},db);
  assert.equal(linked.body.idMovimiento,'actual');assert.equal(db.tables.movimientos.length,count);
  const stored=db.tables.perfiles_usuario[0].preferencias.financial_plans['mine:ARS:2026-12'];
  assert.equal(stored.scenarios[0].id,scenarioItems(legacy)[1].id,'remaining legacy IDs stay stable');
  await assert.rejects(run(confirmExpense,{...base,scenarioId:stored.scenarios[0].id,existingMovementId:'not-owned'},db),e=>e.status===403);
  await assert.rejects(run(confirmExpense,{...base,mes:'2099-01',scenarioId:'future'},db),e=>e.status===400);
  await assert.rejects(run(confirmExpense,{...base,cuenta:'foreign',scenarioId:id},db),e=>e.status===403);
});
