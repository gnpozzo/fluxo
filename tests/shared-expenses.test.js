import test from 'node:test';
import assert from 'node:assert/strict';
import settle from '../api_controllers/updateConsumoCCSettlement.js';
import edit from '../api_controllers/updateConsumoCC.js';

const fixture = () => ({
  cuentas_principales: [{ user_id: 'owner', id_cuenta_principal: 'personal', nombre: 'Personal' },
    { user_id: 'owner', id_cuenta_principal: 'hogar', nombre: 'Hogar' }],
  cta_corriente_usuarios: [{ id_usuario: 'shared-contact', id_cuenta_principal: 'personal', user_id: 'owner' },
    { id_usuario: 'hogar-contact', id_cuenta_principal: 'hogar', user_id: 'owner' }],
  cc_consumos: [
    { id_cc_consumo: 'jan', user_id: 'owner', id_cuenta_principal: 'personal', id_categoria:'inversion',
      fecha: '2027-01-10', descripcion:'Préstamo QA', importe: 1234.56, id_usuario: null,
      porcentaje_imputado: 0, pagador: 'YO', recur_group_id: 'serie', nro_cuota: 2, total_cuotas: 5 },
    { id_cc_consumo: 'feb', user_id: 'owner', id_cuenta_principal: 'personal', id_categoria:'inversion',
      fecha: '2027-02-10', descripcion:'Préstamo QA', importe: 1234.56, id_usuario: 'shared-contact',
      porcentaje_imputado: 100, pagador: 'YO', recur_group_id: 'serie', nro_cuota: 3, total_cuotas: 5 },
    { id_cc_consumo: 'foreign', user_id: 'other', id_cuenta_principal: 'personal',
      fecha: '2027-01-10', importe: 100, id_usuario: null, porcentaje_imputado: 50, pagador: 'YO' }
  ],
  perfiles_usuario: [{ id:'owner', preferencias:{ otherPreference:true } }]
});

function mockDb(tables) {
  return {
    from(table) {
      const conditions = [];
      let patch, save;
      const run = async () => {
        const rows = tables[table].filter(row => conditions.every(f => f(row)));
        if (patch) for (const row of rows) Object.assign(row, patch);
        if (save) {
          const existing = tables[table].find(row => row.id === save.id);
          if (existing) Object.assign(existing, save);
          else tables[table].push(save);
        }
        return { data: rows.map(row => ({ ...row })), error: null };
      };
      const query = {
        select() { return query; },
        eq(name, value) { conditions.push(row => row[name] === value); return query; },
        order() { return query; },
        update(values) { patch = values; return query; },
        upsert(values) { save = values; return query; },
        then(resolve, reject) { return run().then(resolve, reject); },
        async maybeSingle() { const result = await run(); return { ...result, data: result.data[0] ?? null }; }
      };
      return query;
    }
  };
}
async function request(handler, tables, body) {
  const res = { code:200, status(code) { this.code = code; return this; }, json(result) { this.body = result; return this; } };
  try { await handler({ method:'POST', user:{id:'owner'}, db:mockDb(tables), body }, res); }
  catch (error) { if (!error.status) throw error; res.status(error.status).json({ success:false, error:error.message }); }
  return res;
}
const editPayload = (contact='shared-contact') => ({
  scope:'SINGLE', original:{consumoId:'jan'},
  data:{idCuenta:'personal',idUsuario:contact,idCategoria:'inversion',descripcion:'Préstamo QA',
    fecha:'2027-01-10',pagador:'YO',importe:1234.56,usaPorcentaje:true,porcentajeYo:0}
});

test('editing an existing zero-percent expense links its contact without replacing the series row', async () => {
  const tables = fixture();
  const before = structuredClone(tables.cc_consumos);
  const res = await request(edit, tables, ['jan',editPayload(),'SINGLE']);
  assert.equal(res.code, 200);
  assert.deepEqual(tables.cc_consumos, [{ ...before[0], id_usuario:'shared-contact' }, ...before.slice(1)]);
});

test('settling and reopening change only the reimbursement, not the ledger or other preferences', async () => {
  const tables = fixture();
  const before = structuredClone(tables.cc_consumos);
  const payload = { idCuenta:'personal',id:'jan',saldado:true };
  const set = await request(settle, tables, [payload]);
  assert.equal(set.code, 200);
  assert.match(set.body.fecha_saldado,/^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(tables.perfiles_usuario[0].preferencias,{otherPreference:true,cc_settlements:{jan:set.body.fecha_saldado}});
  assert.deepEqual((await request(settle, tables, [payload])).body,set.body);
  const reopen = await request(settle, tables, [{...payload,saldado:false}]);
  assert.deepEqual(reopen.body,{success:true,saldado:false,fecha_saldado:null});
  assert.deepEqual(tables.perfiles_usuario[0].preferencias,{otherPreference:true,cc_settlements:{}});
  assert.deepEqual(tables.cc_consumos,before);
});

test('state changes require an owned expense in the selected account with a balance to settle', async () => {
  const tables = fixture();
  for (const [idCuenta,id,saldado,code] of [
    ['personal','foreign',true,404],['hogar','jan',true,404],
    ['personal','feb',true,400],['personal','jan','false',400]
  ]) {
    const res = await request(settle,tables,[{idCuenta,id,saldado}]);
    assert.equal(res.code,code);
  }
  assert.deepEqual(tables.perfiles_usuario[0].preferencias,{otherPreference:true});
  assert.equal((await request(edit,tables,editPayload('hogar-contact'))).code,403);
});

test('a settled expense must be reopened before changing its contact or amount', async () => {
  const tables = fixture();
  await request(settle,tables,[{idCuenta:'personal',id:'jan',saldado:true}]);
  assert.equal((await request(edit,tables,editPayload())).code,400);
  assert.equal(tables.cc_consumos[0].id_usuario,null);
  const sameSplit = editPayload();
  sameSplit.data.idUsuario = null;
  sameSplit.data.descripcion = 'Nota de prueba';
  assert.equal((await request(edit,tables,sameSplit)).code,200);
  assert.equal(tables.cc_consumos[0].descripcion,'Nota de prueba');
  assert.ok(tables.perfiles_usuario[0].preferencias.cc_settlements.jan);
});

test('a pending fully reimbursable expense can opt in without changing its share or recorded amount', async () => {
  const tables = fixture();
  const payload = editPayload();
  payload.data.descuentaNeto = true;
  const allowed = await request(edit, tables, payload);
  assert.equal(allowed.code,200);
  assert.equal(tables.cc_consumos[0].porcentaje_imputado,0);
  assert.equal(tables.perfiles_usuario[0].preferencias.cc_cash_holds.jan,true);

  await request(settle,tables,[{idCuenta:'personal',id:'jan',saldado:true}]);
  assert.equal(tables.perfiles_usuario[0].preferencias.cc_cash_holds.jan,true,'settling keeps the setting for reopening');
  payload.data.descuentaNeto = false;
  assert.equal((await request(edit,tables,payload)).code,200);
  assert.deepEqual(tables.perfiles_usuario[0].preferencias.cc_cash_holds,{});
});
