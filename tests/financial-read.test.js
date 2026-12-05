import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFinancialAmounts } from '../api_lib/financial-read.js';
import { summarize } from '../shared/financial-model.js';

test('legacy USD savings use their native source without rewriting storage or mixing currencies',async()=>{
  const ledger=[{id_movimiento:'saving',id_transfer_ahorro:'AHO',moneda:'ARS',importe:120000,tipo_mov:'EGRESO'}];
  const db={from(table){assert.equal(table,'ahorros');const q={select(){return q;},eq(key,value){assert.equal(key,'user_id');assert.equal(value,'owner');return q;},in(key,ids){assert.equal(key,'id_movimiento_origen');assert.deepEqual(ids,['saving']);return q;},order(){return q;},range(){return Promise.resolve({data:[{id_movimiento_origen:'saving',importe:100,moneda:'USD'}]});}};return q;}};
  const displayed=await normalizeFinancialAmounts(db,structuredClone(ledger),'owner');
  assert.equal(displayed[0].importe,100);assert.equal(displayed[0].moneda,'USD');
  assert.equal(summarize(displayed,'ARS').reservas,0);assert.equal(summarize(displayed,'USD').reservas,100);
  assert.equal(ledger[0].importe,120000);assert.equal(ledger[0].moneda,'ARS');
});
