import test from 'node:test';
import assert from 'node:assert/strict';
import create from '../api_controllers/createInversion.js';
import remove from '../api_controllers/deleteInversion.js';
import { readOpeningPositions, validateOpening } from '../api_lib/opening-positions.js';
import { valuePortfolio } from '../shared/portfolio-valuation.js';

const setup=()=>({
  perfiles_usuario:[{id:'owner',preferencias:{financial_plans:{unchanged:true}}},
    {id:'other',preferencias:{other:true}}],
  cuentas_principales:[{id_cuenta_principal:'personal',nombre:'Personal',user_id:'owner'},
    {id_cuenta_principal:'home',nombre:'Home',user_id:'owner'},
    {id_cuenta_principal:'foreign',nombre:'Foreign',user_id:'other'}],
  inversiones_movimientos:[],
  movimientos:[{id_movimiento:'before',importe:80}],
});
const opening=(data={})=>({idCuenta:'personal',tipoOp:'POSICION_INICIAL',fecha:'2026-01-05',
  moneda:'USD',ticker:'ABC',broker:'Broker A',cantidad:20,valorReferencia:79.32,...data});

function fakeDb(tables) {
  return {from(table) {
    const filters=[];
    const rows=()=>tables[table].filter(r=>filters.every(([k,v])=>r[k]===v));
    let result=()=>({data:rows(),error:null});
    const q={
      select(){return q;},order(){return q;},eq(key,value){filters.push([key,value]);return q;},
      range(a,b){result=()=>({data:rows().slice(a,b+1),error:null});return q;},
      upsert(data){
        assert.equal(table,'perfiles_usuario','opening positions write only the scoped profile');
        result=()=>{Object.assign(tables[table].find(r=>r.id===data.id),data);return {error:null};};return q;
      },
      async maybeSingle(){return {data:rows()[0]||null,error:null};},
      then(ok,err){return Promise.resolve().then(result).then(ok,err);}
    };
    return q;
  }};
}

async function request(handler,tables,body,owner='owner') {
  const res={code:200,status(code){this.code=code;return this;},json(output){this.output=output;return this;}};
  await handler({method:'POST',body,user:{id:owner},db:fakeDb(tables)},res);
  return res;
}

test('opening add/edit/delete is account scoped, preserves unrelated state and never inserts cash or trades',async()=>{
  const tables=setup(), originalCash=structuredClone(tables.movimientos);
  const created=await request(create,tables,opening());
  assert.equal(created.code,200);
  const id=created.output.data.id_operacion;
  assert.match(id,/^INI_/);
  assert.equal((await request(create,tables,opening({broker:'broker a'}))).code,409);
  assert.equal((await request(create,tables,opening({id, idCuenta:'home'}))).code,404);
  assert.equal((await request(create,tables,opening({idCuenta:'foreign'}))).code,403);
  assert.equal((await request(create,tables,opening({id,costoHistorico:65,valorReferencia:80}))).code,200);
  const {positions}=await readOpeningPositions(fakeDb(tables),'personal','owner');
  assert.equal(positions.length,1);
  assert.equal(positions[0].id_inversion_mov,id);
  assert.equal(positions[0].valor_referencia,80);
  assert.equal(positions[0].costo_historico,65);
  assert.equal((await request(remove,tables,[{id,idCuenta:'home'}])).code,404);
  assert.equal((await request(remove,tables,[{id,idCuenta:'personal'}],'other')).code,403);
  assert.equal((await request(remove,tables,[{id,idCuenta:'personal'}])).code,200);
  assert.deepEqual(tables.movimientos,originalCash);
  assert.deepEqual(tables.inversiones_movimientos,[]);
  assert.deepEqual(tables.perfiles_usuario[0].preferencias.financial_plans,{unchanged:true});
  assert.deepEqual(tables.perfiles_usuario[1],{id:'other',preferencias:{other:true}});
});

test('unknown cost is not a zero cost or a profit, even with no FX quote',()=>{
  const row=validateOpening(opening());
  const {kpis,tenencias}=valuePortfolio([row]);
  assert.equal(kpis.usaReferencia,true);
  assert.equal(kpis.valorActualUsd,79.32);
  assert.equal(kpis.valorActual,null);
  assert.equal(kpis.costoTotalUsd,null);
  assert.equal(kpis.gananciaTotalUsd,null);
  assert.equal(tenencias[0].rendPct,null);
  assert.equal(tenencias[0].reference.fecha,'2026-01-05');
  assert.equal(tenencias[0].quantity,20);
  assert.equal(tenencias[0].tipo_operacion,undefined);
});

test('multiple brokers at the same cut preserve the aggregate reference exactly; known costs are independent',()=>{
  const a=validateOpening(opening({costoHistorico:60}));
  const b=validateOpening(opening({broker:'Broker B',cantidad:10,valorReferencia:33.68,costoHistorico:30}));
  const {kpis,tenencias}=valuePortfolio([a,b],{ABC:{price:15,currency:'USD'}},1000);
  assert.equal(kpis.valorActualUsd,113);
  assert.equal(kpis.valorActual,113000);
  assert.equal(kpis.costoTotalUsd,90);
  assert.equal(kpis.gananciaTotalUsd,23);
  assert.equal(kpis.costoTotal,null,'FX for historical cost is not inferred from the current quote');
  assert.deepEqual(new Set(tenencias[0].brokers),new Set(['Broker A','Broker B']));
});

test('later sales consume opening units; partial sales do not manufacture cost, and a full close clears it',()=>{
  const row=validateOpening(opening());
  const sell=(quantity,fecha='2026-01-20')=>({tipo_operacion:'VENTA',ticker:'ABC',moneda:'USD',fecha,cantidad_nominales:quantity,precio_compra:5,importe_total_ars:5000*quantity});
  const buy={...sell(3,'2026-02-01'),tipo_operacion:'COMPRA'};
  const after=valuePortfolio([row,sell(5)],{},1000).tenencias[0];
  assert.equal(after.quantity,15);
  assert.equal(after.costNative,null);
  assert.equal(after.realizedArs,null);
  assert.throws(()=>valuePortfolio([row,sell(21)]),/superior/);
  const reopened=valuePortfolio([row,sell(20),buy],{},1000).tenencias[0];
  assert.equal(reopened.quantity,3);
  assert.equal(reopened.costNative,15);
  assert.equal(reopened.reference,undefined);
});

test('bad inputs and a prior booked purchase do not modify the opening position store',async()=>{
  const tables=setup();
  for(const data of [{cantidad:0},{valorReferencia:-1},{broker:''},{ticker:'bad ticker'},{costoHistorico:Infinity},{moneda:'EUR'},{fecha:'2999-10-01'}])
    assert.equal((await request(create,tables,opening(data))).code,400);
  tables.inversiones_movimientos.push({user_id:'owner',id_cuenta_principal:'personal',ticker:'ABC',moneda:'USD',tipo_operacion:'COMPRA',fecha:'2026-01-01',cantidad_nominales:2,precio_compra:10,importe_total_ars:20000});
  assert.equal((await request(create,tables,opening())).code,400);
  assert.deepEqual((await readOpeningPositions(fakeDb(tables),'personal','owner')).positions,[]);
});

test('opening cannot be deleted if a later sale depends on the position',async()=>{
  const tables=setup();
  const id=(await request(create,tables,opening())).output.data.id_operacion;
  tables.inversiones_movimientos.push({user_id:'owner',id_cuenta_principal:'personal',ticker:'ABC',moneda:'USD',tipo_operacion:'VENTA',fecha:'2026-01-20',cantidad_nominales:2,precio_compra:10,importe_total_ars:20000});
  assert.equal((await request(remove,tables,[{id,idCuenta:'personal'}])).code,400);
  assert.equal((await readOpeningPositions(fakeDb(tables),'personal','owner')).positions.length,1);
});
