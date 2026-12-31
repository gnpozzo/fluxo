import test from 'node:test';
import assert from 'node:assert/strict';
import dashboard from '../api_controllers/getDashboardData.js';
import shared from '../api_controllers/getConsumosCC.js';
const rows=[{id_movimiento:'september',fecha:'2026-09-05',tipo_mov:'EGRESO',importe:40,moneda:'ARS',categorias:{nombre:'Vivienda'}},{id_movimiento:'october',fecha:'2026-10-05',tipo_mov:'EGRESO',importe:100,moneda:'ARS',categorias:{nombre:'Vivienda'}}];
function database(hold = false) {
 return {from(table){
  const filters={};let from='',to='';
  const result=()=>{
   if(table==='perfiles_usuario') { assert.equal(filters.id,'user'); return {data:{preferencias:{financial_plans:{'account:ARS:2026-10':{reserve:30}},cc_settlements:{october:'2026-10-06'},cc_cash_holds:hold?{pending:true}:{}}}}; }
   assert.equal(filters.user_id || filters.mensaje,'user');
   if(table==='cc_consumos') {
    if(hold) {
     assert.deepEqual(filters.id_cuenta_principal,['account']);
     assert.deepEqual(filters.id_cc_consumo,['pending']);
     return {data:[{id_cc_consumo:'pending',id_cuenta_principal:'account',fecha:'2026-10-12',importe:55.25,porcentaje_imputado:0,pagador:'YO'}]};
    }
    assert.equal(filters.id_cuenta_principal,'account');
    return {data:[{id_cc_consumo:'october',id_usuario:'contact',id_categoria:'CAT'}]};
   }
   if(table==='cta_corriente_usuarios') {
    assert.equal(filters.id_cuenta_principal,'account');
    return {data:[{id_usuario:'contact',nombre:'Contacto QA'}]};
   }
   if(table==='cuentas_principales')return {data:[{id_cuenta_principal:'account',nombre:'QA'}]};
   if(table==='account_transfers')return {data:[]};
   if(table==='logs')return {data:[]};
   assert.equal(filters.id_cuenta_principal,'account');
   return {data:rows.filter(row=>row.fecha>=from&&row.fecha<=to).map(row=>({...row}))};
  };
  const q={select(){return q;},eq(key,value){filters[key]=value;return q;},in(key,value){filters[key]=value;return q;},gte(key,value){from=value;return q;},lte(key,value){to=value;return q;},order(){return q;},limit(){return q;},maybeSingle(){return q;},range(){return Promise.resolve(result());},then(resolve,reject){return Promise.resolve(result()).then(resolve,reject);}};return q;
 },rpc(name,args){
  assert.equal(name,'get_consumos_cc_list');assert.equal(args.p_id_cuenta,'account');
  return {range(){return Promise.resolve({data:rows.filter(row=>row.fecha>=args.p_fecha_inicio && row.fecha<=args.p_fecha_fin).map(row=>({...row,id_cc_consumo:row.id_movimiento,pagador:'YO',porcentaje_imputado:50}))});}};
 }};
}
async function run(handler, hold = false){const res={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await handler({method:'POST',body:['QA','2026-10-01','2026-10-31'],user:{id:'user'},db:database(hold)},res);return res;}
test('dashboard returns category-aware historical detail scoped to the authenticated account',async()=>{
 const res=await run(dashboard);assert.equal(res.code,200);assert.equal(res.body.movimientos.length,1);assert.equal(res.body.kpisPorMoneda.ARS.resultado,-100);assert.equal(res.body.kpisPorMoneda.ARS.disponible,-130);assert.equal(res.body.movimientosHistoricos.length,2);assert.equal(res.body.movimientosHistoricos[0].categoria_nombre,'Vivienda');assert.equal(res.body.evolucionMensual.find(row=>row.mes==='2026-09').egresos,40);
});
test('shared history preserves monthly totals and maps detail without extending account scope',async()=>{
 const res=await run(shared);assert.equal(res.code,200);assert.equal(res.body.consumos.length,1);assert.equal(res.body.consumosHistoricos.length,2);assert.equal(res.body.kpis.gastoYo,100);assert.equal(res.body.consumosHistoricos[0].mi_parte,20);
 assert.equal(res.body.consumosHistoricos[0].estado_reintegro,'PENDIENTE');
 assert.equal(res.body.consumos[0].mi_parte,50);
 assert.equal(res.body.consumos[0].estado_reintegro,'SALDADO');
 assert.equal(res.body.consumos[0].saldo_pendiente,0);
 assert.equal(res.body.consumos[0].fecha_saldado,'2026-10-06');
 assert.equal(res.body.consumos[0].contacto_nombre,'Contacto QA');
 assert.equal(res.body.consumos[0].id_categoria,'CAT');
 assert.equal(res.body.kpis.saldoNeto,0);
});

test('dashboard deducts a pending shared advance from available cash, not from booked expenses',async()=>{
 const res=await run(dashboard,true);
 assert.equal(res.code,200);
 assert.equal(res.body.kpisPorMoneda.ARS.disponible,-185.25);
 assert.equal(res.body.kpisPorMoneda.ARS.reintegrosPendientes,55.25);
 assert.equal(res.body.kpisPorMoneda.ARS.egresos,100);
 assert.equal(res.body.kpisPorMoneda.USD.reintegrosPendientes,0);
 assert.equal(res.body.evolucionMensual.find(row=>row.mes==='2026-10').disponible,-185.25);
});
