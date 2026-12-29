import test from 'node:test';
import assert from 'node:assert/strict';
import { cardMonthSummary, assessCardLimit, incomeForCardLimit } from '../shared/card-month.js';
const cards=[{id_tarjeta:'A',fecha_cierre_actual:'2026-12-28',fecha_vencimiento_actual:'2027-01-08',total_resumen_ars:900,total_resumen_usd:5},{id_tarjeta:'B',fecha_vencimiento_actual:'2027-02-04',total_resumen_ars:500}];
const rows=[{id_tarjeta:'A',importe:800,moneda:'ARS',pagado:true,id_cuenta_imputada:'own'},{id_tarjeta:'A',importe:100,moneda:'ARS',id_cuenta_imputada:'other'},{id_tarjeta:'B',importe:300,moneda:'ARS'},{id_tarjeta:'A',importe:4,moneda:'USD'},{id_tarjeta:'B',importe:2,moneda:'USD'},{id_tarjeta:'FOREIGN',importe:9999}];
const incomes=[{tipo_mov:'INGRESO',categoria_nombre:'Sueldo',importe:5000},{tipo_mov:'INGRESO',categoria_nombre:'Otros',descripcion:'Reembolso de sueldo',importe:100},{tipo_mov:'INGRESO',id_categoria:'CAT_REINTEGRO_TC',importe:700},{tipo_mov:'INGRESO',categoria_nombre:'Haberes',moneda:'USD',importe:100}];
test('closed statement replaces only matching maturity/card/currency, not another card',()=>{
 const s=cardMonthSummary(cards,rows,'2027-01',null,'own');
 assert.equal(s.ARS.amount,1200);assert.equal(s.ARS.registered,1200);assert.equal(s.ARS.pending,400);assert.equal(s.ARS.own,1100);assert.equal(s.USD.amount,7);
 assert.equal(s.ARS.confirmedCount,1);assert.equal(s.ARS.estimatedCount,1);
 assert.equal(cardMonthSummary(cards,rows,'2026-12').USD.amount,6);
 assert.equal(cardMonthSummary(cards,rows,'2027-01','B').ARS.amount,300);
});
test('limit is in selected native currency and salary category only; no fallback',()=>{
 const s=cardMonthSummary(cards,rows,'2027-01',null,'own');
 assert.equal(incomeForCardLimit(incomes,'ARS',true),5000);
 assert.equal(incomeForCardLimit(incomes,'ARS',false),5100);
 const r=assessCardLimit(s,incomes,{baseIngreso:'SUELDO',topePorcentaje:25},'ARS',100);
 assert.equal(r.amount,1900);assert.equal(r.limit,1250);assert.equal(r.available,-650);
 assert.equal(assessCardLimit(s,incomes,{modo:'PERSONAL'},'ARS',100).amount,1700);
 assert.equal(assessCardLimit(s,incomes,{},'USD').amount,7);
 assert.equal(assessCardLimit(s,incomes,{},'ARS').reason,'no-quote');
 assert.equal(assessCardLimit(s,incomes.slice(1),{baseIngreso:'SUELDO'},'ARS',100).reason,'no-income');
 assert.equal(assessCardLimit(s,null,{},'ARS',100).reason,'loading');
});
