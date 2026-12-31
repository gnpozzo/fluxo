import test from 'node:test';
import assert from 'node:assert/strict';
import { projectAccount, simulateAccountTransfer } from '../shared/account-overview.js';
test('account comparison uses same projected balance and retains pending refunds',()=>{
  const result=projectAccount({id_cuenta_principal:'A',nombre:'A'},{success:true,kpisPorMoneda:{ARS:{ingresos:1000,egresos:500,disponible:400,ahorroPendiente:100,ahorroNeto:0,reservas:0,reintegrosPendientes:100}},movimientos:[]},'ARS',null,300);
  assert.equal(result.projected,200);assert.equal(result.saving,300);assert.equal(result.pendingRefunds,100);
});
test('transfer preview changes both accounts without changing consolidated available',()=>{
  const accounts=[{id:'A',projected:500},{id:'B',projected:-100}];
  assert.deepEqual(simulateAccountTransfer(accounts,'A','B',100),{rows:[{id:'A',projected:400},{id:'B',projected:0}],total:400});
  assert.equal(accounts[0].projected,500);
  assert.throws(()=>simulateAccountTransfer(accounts,'A','A',100));
  assert.throws(()=>simulateAccountTransfer(accounts,'A','B',-1));
  assert.throws(()=>simulateAccountTransfer(accounts,'A','B',Infinity));
});
