// Production assets + real CSP, with a synthetic identity and mocked API.
// This smoke test never authenticates a real user or changes remote data.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { virtualExpenses } from '../api_lib/financial-plans.js';
import { planMonth, rollingMonths } from '../shared/financial-model.js';
import { sharedBalance } from '../shared/finance.js';
import { valuePortfolio } from '../shared/portfolio-valuation.js';

const user={id:'11111111-1111-4111-8111-111111111111',email:'qa@example.test',aud:'authenticated',role:'authenticated',user_metadata:{full_name:'QA'}};
const account={id_cuenta_principal:'QA',nombre:'QA',activa:true,es_predeterminada:true,modulo_tarjetas_activo:true,modulo_cc_activo:true,modulo_ahorro_activo:true,modulo_inversiones_activo:true};
const card={id_tarjeta:'QA-CARD',id_cuenta_principal:'QA',nombre:'Visa QA',activa:true,banco:'QA',red:'VISA',total_resumen_ars:0,total_resumen_usd:0,fecha_vencimiento_actual:'2026-10-09'};
const emptyAccount={...account,id_cuenta_principal:'EMPTY',nombre:'Sin configuración',es_predeterminada:false,modulo_tarjetas_activo:false,modulo_ahorro_activo:false,modulo_cc_activo:false,modulo_inversiones_activo:false};
const fixtures={
 getConfig:{url:'https://qa.supabase.co',anonKey:'public-test-key'},
 getInitialData:{success:true,cuentas:[account,emptyAccount],meses:['2026-10'],categorias:[],tarjetas:[card,{...card,id_tarjeta:"DISABLED-CARD",id_cuenta_principal:"EMPTY"}],subcuentas:[{id_subcuenta:"DISABLED-SAVINGS",id_cuenta_principal:"EMPTY",nombre:"Deshabilitada"}],usuarios_cc:[],preferencias:{}},
 getUserInfo:{success:true,user_metadata:user.user_metadata,email:user.email},
 getDashboardData:{success:true,kpis:{ingresos:0,egresos:0,resultado:0,pctSaldado:0,pctPendiente:0},movimientos:[],evolucionMensual:[],kpisPorMoneda:{ARS:{},USD:{}}},
 getConsumosTC:{success:true,consumos:[],tarjetas:[],kpis:{}},
 getConsumosCC:{success:true,consumos:[],usuarios:[],kpis:{}},
 getAhorros:{success:true,transferencias:[],subcuentas:[],kpis:{}},
 getPortfolio:{success:true,portfolio:[],tenencias:[],kpis:{valorActual:0,costoTotal:0,gananciaTotal:0,rendimientoPorc:0}},
 admin_getCuentasPrincipales:{success:true,data:[account]},
 togglePago:{success:true,data:{}},
 getNotificaciones:{success:true,notificaciones:[]}
};
const csp=JSON.parse(fs.readFileSync('vercel.json')).headers[0].headers.find(h=>h.key==='Content-Security-Policy').value;
const paymentRequests=[];
const sharedRequests=[];
const plans={},actualPlans={};const planRequests=[];const brokerRequests=[];const confirmationRequests=[];
const openingRequests=[];
let mockSalaryBase=null; const salaryWrites=[];
const initialRows=new Map();
function renderOpeningFixture(){
  const rows=[...initialRows.values()];
  fixtures.getPortfolio={success:true,...valuePortfolio(rows,{},1000),portfolio:rows.map(r=>({
    id_operacion:r.id_inversion_mov,fecha:r.fecha,ticker:r.ticker,moneda:r.moneda,broker:r.broker,tipo_op:r.tipo_operacion,
    cantidad:r.cantidad_nominales,valorReferencia:r.valor_referencia,costoHistorico:r.costo_historico
  }))};
}
const server=http.createServer((req,res)=>{
 res.setHeader('Content-Security-Policy',csp);
 if(req.url==='/api/getSalaryCalculatorBase' && req.method==='GET'){
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true,preset:mockSalaryBase}));return;
 }
 if(req.url==='/api/admin_saveSalaryCalculatorBase' && req.method==='POST'){
   let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
     mockSalaryBase=JSON.parse(raw).preset;salaryWrites.push(mockSalaryBase);
     res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true}));
   });return;
 }
 if(['/api/getFinancialPlan','/api/admin_saveFinancialPlan','/api/admin_confirmPlannedExpense'].includes(req.url)) {
  let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
   const body=JSON.parse(raw),currency=body.moneda||'ARS';
   res.setHeader('Content-Type','application/json');
   if(req.url==='/api/admin_confirmPlannedExpense') {confirmationRequests.push(body);res.statusCode=410;res.end(JSON.stringify({success:false}));return;}
   if(req.url==='/api/admin_saveFinancialPlan') {planRequests.push(body);const store=body.reserveOnly?actualPlans:plans;for(const month of rollingMonths(body.mes,body.repeat||1)){const key=`${body.cuenta}:${currency}:${month}`;store[key]=body.reserveOnly?{...store[key],reserve:body.plan.reserve,reserveInformational:body.plan.reserveInformational===true}:{...body.plan,scenarios:month===body.mes?(body.plan.scenarios||[]).map((s,i)=>({...s,id:s.id||`item-${month}-${i}`})):(store[key]?.scenarios||[]),incomes:month===body.mes?body.plan.incomes||[]:(store[key]?.incomes||[])};}res.end(JSON.stringify({success:true}));return;}
   const store=body.actualSavings?actualPlans:plans;
   const accounts=[account,emptyAccount].filter(a=>body.cuenta==='ALL'||a.id_cuenta_principal===body.cuenta).map(a=>({...a,months:rollingMonths(body.mes).map(mes=>{const plan=store[`${a.id_cuenta_principal}:${currency}:${mes}`]||{};const expenses=virtualExpenses(store,a.id_cuenta_principal,currency,mes);return {mes,plan,virtualExpenses:expenses,...planMonth([],{...plan,scenarios:expenses},currency)};})}));
   const months=rollingMonths(body.mes).map((mes,index)=>{const total={mes};for(const key of ['ingresosVirtuales','baseRegistrada','resultadoPrevisto','egresosPendientes','comprometido','estimado','presupuestado','reservaPrevista','escenarios','margenPlanificado','margenEscenario'])total[key]=accounts.reduce((n,a)=>n+a.months[index][key],0);return total;});
   res.end(JSON.stringify({success:true,cuenta:body.cuenta,mes:body.mes,moneda:currency,accounts,months,cobertura:'Plan de prueba. No es saldo bancario.'}));
  });return;
 }
 if(req.url==='/api/createInversion' && req.method==='POST') {
  let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
   const body=JSON.parse(raw);
   brokerRequests.push(body);
   if(body.tipoOp==='POSICION_INICIAL'){
     openingRequests.push(body);
     const id=body.id||'INI_11111111-1111-4111-8111-111111111111';
     initialRows.set(id,{id_inversion_mov:id,fecha:body.fecha,moneda:body.moneda,ticker:body.ticker,broker:body.broker,tipo_operacion:body.tipoOp,
       cantidad_nominales:Number(body.cantidad),valor_referencia:Number(body.valorReferencia),costo_historico:null,importe_total_ars:null});
     renderOpeningFixture();
   }
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true}));
  });return;
 }
 if(req.url==='/api/deleteInversion' && req.method==='POST'){
  let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
   const [body]=JSON.parse(raw);openingRequests.push(body);
   initialRows.delete(body.id);renderOpeningFixture();
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true}));
  });return;
 }
 if(['/api/updateConsumoCC','/api/updateConsumoCCSettlement'].includes(req.url) && req.method==='POST') {
  let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
   const args=JSON.parse(raw);sharedRequests.push({url:req.url,args});
   const row=fixtures.getConsumosCC.consumos[0];
   if(req.url.endsWith('Settlement')) {
    row.estado_reintegro=args[0].saldado?'SALDADO':'PENDIENTE';
    row.fecha_saldado=args[0].saldado?'2026-10-10':null;
   } else {
    row.id_usuario=args[1].data.idUsuario;
    row.contacto_nombre='Contacto QA';
    row.porcentaje_imputado=args[1].data.porcentajeYo;
    row.descuenta_neto=args[1].data.descuentaNeto;
   }
   const {own,balance}=sharedBalance(row.importe_total,row.porcentaje_imputado,row.pagador);
   row.mi_parte=own;
   row.saldo_pendiente=row.fecha_saldado?0:balance;
   row.descuento_neto=row.descuenta_neto?row.saldo_pendiente:0;
   fixtures.getConsumosCC.kpis.saldoNeto=row.saldo_pendiente;
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true}));
  });return;
 }
 if(req.url==='/api/admin_saveUserPreferences' && req.method==='POST') {
  let raw='';req.on('data',chunk=>{raw+=chunk;});req.on('end',()=>{
   const payload=JSON.parse(raw);
   const updates=payload.preferencias || payload.args?.[0]?.preferencias || {};
   fixtures.getInitialData.preferencias={...fixtures.getInitialData.preferencias,...updates};
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true,preferencias:fixtures.getInitialData.preferencias}));
  });return;
 }
 if(req.url==='/api/togglePago' && req.method==='POST') {
  let body='';req.on('data',chunk=>{body+=chunk;});req.on('end',()=>{
   const request=JSON.parse(body);paymentRequests.push(request);
   const row=fixtures.getDashboardData.movimientos.find(row=>row.id_movimiento===request.id);
   if(row)row.pagado=request.pagado;
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({success:true,pagado:row?.pagado,data:{}}));
  });return;
 }
 if(req.url.startsWith('/api/')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(fixtures[req.url.split('?')[0].slice(5)]||{success:true,data:[]}));return;}
 const relative=req.url.split('?')[0].slice(1) || 'index.html';
 const file=path.resolve('dist',relative);
 if(!file.startsWith(path.resolve('dist')+path.sep)||!fs.existsSync(file)){res.statusCode=404;res.end();return;}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');
 res.end(fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const executable=process.env.BROWSER_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p));
let browser;
try {
 browser=await puppeteer.launch({executablePath:executable,headless:true});
 const page=await browser.newPage();const click=(selector,options)=>page.locator(selector).click(options);await page.setViewport({width:1440,height:960});
 const errors=[],loaded=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error' && !message.text().includes('Failed to load resource'))errors.push(message.text());});
 await page.setRequestInterception(true);
 page.on('request',request=>{
  const url=request.url();if(url.includes('/assets/'))loaded.push(url);
  if(url.startsWith('https://qa.supabase.co/'))return request.respond({status:200,contentType:'application/json',body:JSON.stringify(user),headers:{'Access-Control-Allow-Origin':'*'}});
  if(!url.startsWith('http://127.0.0.1:')&&!url.startsWith('data:'))return request.abort();
  return request.continue();
 });
 const url=`http://127.0.0.1:${server.address().port}`;
 await page.goto(url,{waitUntil:'networkidle0'});
 assert.equal(await page.$eval('#login-overlay',el=>getComputedStyle(el).display),'flex');
 assert.equal(loaded.some(url=>/Module-/.test(url)),false,'login should not load screen modules');
 const exp=Math.floor(Date.now()/1000)+3600;
 const token=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp,aud:'authenticated'})).toString('base64url')+'.test';
 await page.evaluate((session)=>localStorage.setItem('sb-qa-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'test',expires_at:exp,expires_in:3600,token_type:'bearer',user});
 await page.reload({waitUntil:'networkidle0'});
 await page.waitForFunction(()=>window.App?.Auth?.user?.id);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#login-overlay')).display==='none');
 for(const name of ['dashboard','movimientos','tarjetas','cc','ahorro','inversiones','admin']){
  const result=await page.evaluate(async name=>{const module=await App.Modules[name].load();await module.cargar();return true;},name);
  assert.equal(result,true);
 }
 await page.waitForSelector('.modal-open');
 assert.equal(await page.$$eval('[onclick],[onerror],[onsubmit]',els=>els.length),0);
 await page.screenshot({path:'.audit.local/browser-smoke.png',fullPage:true});
 await click('.modal-open .modal-x');
 // An open tab can request a module from the previous deployment.
 const recoveryPage = await browser.newPage();
 try {
  let adminRequests = 0;
  await recoveryPage.setRequestInterception(true);
  recoveryPage.on('request', request => {
   const address = request.url();
   if (address.startsWith('https://qa.supabase.co/')) return request.respond({status:200,contentType:'application/json',body:JSON.stringify(user)});
   if (!address.startsWith(url) && !address.startsWith('data:')) return request.abort();
   if (/\/assets\/AdminModule-[^/]+\.js$/.test(address) && ++adminRequests === 1) {
    return request.respond({status:404,contentType:'text/html',body:'<html>Obsolete asset</html>'});
   }
   return request.continue();
  });
  await recoveryPage.goto(url,{waitUntil:'networkidle0'});
  await recoveryPage.waitForFunction(()=>window.App?.Auth?.user?.id && getComputedStyle(document.querySelector('#login-overlay')).display==='none');
  assert.equal(adminRequests,0);
  await recoveryPage.locator('#btn-admin').click();
  await recoveryPage.waitForSelector('#modal-admin-main.modal-open #adm-btn-nueva-cuenta',{timeout:8000});
  assert.equal(adminRequests,2);
  assert.equal(await recoveryPage.$('.toast-error'),null);
 } finally { await recoveryPage.close(); }
 await page.setViewport({width:390,height:844});
 await page.waitForFunction(()=>Math.abs(document.querySelector('.main-wrapper').getBoundingClientRect().left)<1);
 await page.waitForFunction(()=>{const button=document.querySelector('#mobile-modules'),r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
 await click('#mobile-modules');
 assert.equal(await page.$eval('#app-sidebar',el=>el.classList.contains('sidebar-open')),true);
 await click('#sidebar-close');
 await page.waitForFunction(()=>!document.getElementById('app-sidebar').classList.contains('sidebar-open'));
 await page.screenshot({path:'.audit.local/browser-mobile.png',fullPage:true});
 const openNavigation = async width => {
  if(width<=767){
   await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
   await page.waitForFunction(()=>{const b=document.getElementById('mobile-modules'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
   await click('#mobile-modules');
   await page.waitForFunction(()=>Math.abs(document.getElementById('app-sidebar').getBoundingClientRect().bottom-innerHeight)<2);
  } else await page.waitForFunction(()=>Math.abs(document.querySelector('#app-sidebar').getBoundingClientRect().left)<1);
 };
 // Exercise the real sidebar and every responsive layout without remote writes.
 await page.setViewport({width:1440,height:960});
 for(const width of [1920,1440,1024,768,390]){
  let summaryBounds;
  await page.setViewport({width,height:960});
  for(const [name,id] of [['Resumen','nav-btn-dashboard'],['Tarjetas','tab-btn-tarjetas'],['Gastos compartidos','tab-btn-cc'],['Ahorro','tab-btn-ahorro'],['Inversiones','tab-btn-inversiones']]){
   await openNavigation(width);
   await click('#'+id);
   await page.waitForFunction(name=>document.querySelector('#page-title')?.textContent===name,{},name);
   const chartIds = {Resumen:['dash-widget-moneyflow','dash-widget-categories'],Movimientos:['mov-donut-wrap','mov-evolucion-wrap'],Tarjetas:['tc-widget-moneyflow','tc-widget-categories'],'Gastos compartidos':['cc-widget-moneyflow','cc-widget-categories'],Ahorro:['aho-widget-moneyflow','aho-widget-categories'],Inversiones:['inv-widget-moneyflow','inv-widget-categories']};
   await page.waitForFunction(ids=>ids.every(id=>{const el=document.getElementById(id);return el && el.getBoundingClientRect().height>0 && !el.closest('details:not([open])');}),{},chartIds[name]);
   if(width<=767) await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
   const overflow=await page.evaluate(()=>{const content=document.querySelector('.main-content');return document.documentElement.scrollWidth>innerWidth+2 || content.scrollWidth>content.clientWidth+2;});
   assert.equal(overflow,false,'page overflow in '+name+' at '+width);
   const bounds = await page.$eval('.main-content > .vista-container.active', el => {
    const rect = el.getBoundingClientRect();
    return {left: rect.left, right: rect.right, width: rect.width};
   });
   if (name === 'Tarjetas') {
    const geometry = await page.$eval('#vista-tarjetas', root => {
     const measure = id => root.querySelector('#' + id).getBoundingClientRect();
     const ledger = measure('tc-widget-consumos'), billing = measure('tc-widget-cards-panel'), flow = measure('tc-widget-moneyflow');
     const flowInPlace = innerWidth <= 767 ? flow.bottom <= ledger.top + 2 : flow.top >= billing.bottom;
     return billing.top >= ledger.bottom && flowInPlace && Math.abs(flow.width - root.clientWidth) < 2;
    });
    assert.ok(geometry, 'Facturación follows Consumos and Flujo de Fondos spans the module');
   }
   if (name === 'Resumen') {
    summaryBounds = bounds;
    if (width === 1920) assert.equal(bounds.width, 1440);
   } else {
    assert.ok(Math.abs(bounds.left - summaryBounds.left) < 2 && Math.abs(bounds.right - summaryBounds.right) < 2,
      name+' uses the same horizontal bounds as Resumen at '+width);
   }

   const view={Resumen:'dashboard',Tarjetas:'tarjetas','Gastos compartidos':'cc',Ahorro:'ahorro',Inversiones:'inversiones'}[name];
   await page.waitForNetworkIdle();
   const help='#vista-'+view+' .finset-kpi-title .context-help-trigger';
   await page.waitForSelector(help);
   await page.$eval('.main-content',el=>el.scrollTop=0);
   await click(help);await page.waitForFunction(sel=>!document.getElementById('fluxo-context-help').hidden && document.querySelector(sel)?.getAttribute('aria-describedby')==='fluxo-context-help',{},help);
   assert.ok(await page.$eval('#fluxo-context-help',el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1;}),'tooltip fits '+name+' '+width);
   await page.keyboard.press('Escape');assert.equal(await page.$eval('#fluxo-context-help',el=>el.hidden),true);
   await page.mouse.move(0,0);

  }
  await openNavigation(width);
  await click('#tab-btn-tarjetas');
  await page.waitForSelector('#tc-card-strip [data-tc-select]');
  await click('#tc-card-strip [data-tc-select="QA-CARD"]');
  assert.equal(await page.$('#tc-card-select'),null);
  assert.ok((await page.$eval('#tc-card-strip [aria-pressed=true]',el=>el.textContent)).includes('Visa QA'));
  assert.equal(await page.$eval('#tc-card-strip [aria-pressed=true]',el=>el.dataset.tcSelect),'QA-CARD');
  await click('#tc-card-strip [data-tc-select=""]');
  assert.ok((await page.$eval('#tc-card-strip [aria-pressed=true]',el=>el.textContent)).includes('Consolidado'));
  assert.equal(await page.$eval('#tc-btn-pagar-resumen',el=>el.disabled),true,'empty statement cannot register payment');
  assert.equal(await page.$eval('#tc-tope-kpi-val',el=>el.textContent),'—');
  assert.equal(await page.$eval('#tc-card-kpi-tope',el=>el.classList.contains('tc-optional-goal')),true);
  assert.equal(await page.$eval('#tc-btn-vaciar-inline',el=>!!el.closest('details')),true);
  assert.equal(await page.$eval('#tc-btn-vaciar-inline',el=>el.textContent),'Vaciar consumos');
  if(width<=767) await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
  await page.$eval('.main-content',el=>el.scrollTop=0);
  await page.screenshot({path:'.audit.local/ux-tarjetas-'+width+'.png',fullPage:true});
  if(width===390){
   await page.$eval('#vista-tarjetas .ux-filter-trigger',el=>el.scrollIntoView({block:'center'}));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await click('#vista-tarjetas .ux-filter-trigger');
   await page.waitForSelector('#modal-filtros-vista-tarjetas.modal-open');
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-filtros-vista-tarjetas')).opacity==='1');
   assert.ok(await page.$eval('#modal-filtros-vista-tarjetas .modal-dialog',el=>el.getBoundingClientRect().right<=innerWidth));
   await page.screenshot({path:'.audit.local/ux-filtros-modal-390.png'});
   await page.keyboard.press('Escape');
   assert.equal(await page.$eval('#modal-filtros-vista-tarjetas',el=>el.classList.contains('modal-open')),false);
  }
 }
 await page.setViewport({width:1440,height:960});
 await openNavigation(1440);
 // Filters are staged in a compact modal; cancel and Escape keep the active selection.
 await click('#tab-btn-tarjetas');
 await click('#vista-tarjetas .ux-filter-trigger');
 await page.waitForSelector('#modal-filtros-vista-tarjetas.modal-open');
 assert.equal(await page.$eval('#vista-tarjetas .ux-filter-trigger svg',el=>!!el.querySelector('path')),true);
 assert.equal(await page.$eval('#vista-tarjetas .ux-filter-trigger',el=>el.getBoundingClientRect().height),34);
 await page.select('#tc-cuenta-filter-draft','personal');
 await click('#modal-filtros-vista-tarjetas .modal-x');
 assert.equal(await page.$eval('#tc-cuenta-filter',el=>el.value),'');
 await click('#vista-tarjetas .ux-filter-trigger');
 await page.select('#tc-cuenta-filter-draft','personal');
 await click('#modal-filtros-vista-tarjetas .modal-confirm');
 assert.equal(await page.$eval('#tc-cuenta-filter',el=>el.value),'personal');
 assert.equal(await page.$eval('#vista-tarjetas .dash-filter-count',el=>el.textContent),'1');
 await click('#vista-tarjetas .ux-filter-trigger');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-filtros-vista-tarjetas')).opacity==='1');
 await page.screenshot({path:'.audit.local/ux-filtros-modal-1440.png'});
 await click('#modal-filtros-vista-tarjetas .dash-filter-reset');
 await click('#modal-filtros-vista-tarjetas .modal-confirm');
 assert.equal(await page.$eval('#tc-cuenta-filter',el=>el.value),'');
 await page.select('#selector-cuenta','EMPTY');
 await page.waitForFunction(()=>App.Store.cuenta==='EMPTY');
 await page.waitForFunction(()=>document.querySelector('#page-title').textContent==='Resumen');
 for(const id of ['tarjetas','cc','ahorro','inversiones']) assert.equal(await page.$eval('#tab-btn-'+id,el=>getComputedStyle(el).display==='none'),true,'disabled module stays hidden');
 for(const action of ['tarjeta','cc','ahorro','inversion']) assert.equal(await page.$eval('[data-qa-action='+action+']',el=>el.hidden),true);
 assert.equal(await page.$('#tab-btn-movimientos'),null);
 await page.select('#selector-cuenta','QA');
 await click('#tab-btn-ahorro');
 await page.waitForSelector('#aho-btn-ars');
 await click('#pill-usd');
 await page.waitForFunction(()=>App.Store.globalCurrency==='USD');
 assert.equal(await page.$eval('#aho-btn-ars',el=>getComputedStyle(el.parentElement).display),'none');
 await click('#nav-btn-dashboard');
 await click('#topbar-btn-nuevo');
 await click('[data-qa-action=egreso]');
 await page.waitForSelector('#modal-movimientos.modal-open');
 assert.equal(await page.$eval('#modal-movimientos select[name=moneda]',el=>el.value),'USD','new movement keeps explicit selected currency');
 await click('#modal-movimientos .modal-x');

 // Filled fixtures verify currency separation and percentage-based amounts.
 const income = (id,moneda,importe)=>({id_movimiento:id,id_cuenta_principal:'QA',tipo_mov:'INGRESO',fecha:'2026-10-05',descripcion:id,moneda,importe});
 fixtures.getDashboardData={success:true,kpis:{ingresos:700,egresos:0,resultado:700},kpisPorMoneda:{ARS:{ingresos:700,egresos:0,resultado:700},USD:{ingresos:100,egresos:0,resultado:100}},movimientos:[income('INGRESO-ARS','ARS',700),income('INGRESO-USD','USD',100)],evolucionPorMoneda:{ARS:[],USD:[]}};
 await page.waitForNetworkIdle();await page.evaluate(async data=>{App.API.invalidateAll();const mod=await App.Modules.movimientos.load();mod._render(data);},fixtures.getDashboardData);
 const tableText=await page.$eval('#mov-tabla-wrap',el=>el.textContent);
 assert.ok(tableText.includes('INGRESO-USD')&&!tableText.includes('INGRESO-ARS'));
 await click('#topbar-btn-nuevo');
 await click('[data-qa-action=egreso]');
 await page.waitForSelector('#modal-movimientos.modal-open');
 await click('#btn-modo-monto-pct');
 await page.waitForFunction(()=>document.querySelector('#modal-movimientos input[name=importe]').value==='25.00');
 await page.select('#modal-movimientos select[name=moneda]','ARS');
 await page.waitForFunction(()=>document.querySelector('#modal-movimientos input[name=importe]').value==='175.00');
 assert.equal(await page.$eval('#modal-movimientos select[name=moneda]',el=>!!el.labels.length),true);
 assert.ok((await page.$eval('#info-gasto-pct',el=>el.textContent)).includes('$ 700,00'),'ARS base stays native with global USD');
 assert.equal(await page.evaluate(()=>App.Utils.formatearMonedaNativa(100,'USD')),'US$ 100,00');
 await page.screenshot({path:'.audit.local/ux-movimiento-form-1440.png'});
 await click('#modal-movimientos .modal-x');
 const emptyConsumos = fixtures.getConsumosTC;
 fixtures.getConsumosTC = {success:true,kpis:{},consumos:[{id_consumo_tarjeta:'ARS-TC',id_tarjeta:'QA-CARD',fecha:'2026-10-05',importe:20,moneda:'ARS',descripcion:'Consumo ARS',pagado:false},{id_consumo_tarjeta:'USD-TC',id_tarjeta:'QA-CARD',fecha:'2026-10-05',importe:10,moneda:'USD',descripcion:'Consumo USD',pagado:false}]};
 await page.evaluate(()=>App.API.invalidateAll());
 await click('#tab-btn-tarjetas');
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();await mod.cargar();mod._render(data);},fixtures.getConsumosTC);
 await click('#tc-edit-limit');await page.waitForSelector('#modal-tc-tope.modal-open');
 await click('#modal-tc-tope .modal-confirm');await page.waitForFunction(()=>!document.querySelector('#modal-tc-tope.modal-open'));
 await page.waitForFunction(()=>document.getElementById('tc-tope-kpi-val').textContent==='10%');
 assert.equal(await page.$eval('#tc-limit-amount',el=>el.textContent),'US$ 25,00');
 assert.equal(await page.$eval('#tc-limit-remaining',el=>el.textContent),'US$ 15,00');
 assert.equal(await page.$eval('#tc-kpi-val-ars',el=>el.textContent),'$ 20,00');
 assert.equal(await page.$eval('#tc-kpi-val-usd',el=>el.textContent),'US$ 10,00');
 await click('#tc-edit-limit');await page.waitForSelector('#modal-tc-tope.modal-open');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-tc-tope')).opacity==='1');
 await page.$eval('#form-tc-tope input[name=enabled]',el=>{el.checked=false;el.dispatchEvent(new Event('change',{bubbles:true}));});
 await click('#modal-tc-tope .modal-confirm');
 await page.waitForFunction(()=>document.querySelector('#tc-card-kpi-tope').classList.contains('tc-optional-goal'));

 await click('#tc-btn-pagar-resumen');
 await page.waitForSelector('#modal-tc-pagar-resumen.modal-open');
 const paymentText=await page.$eval('#modal-tc-pagar-resumen .modal-body',el=>el.textContent);
 assert.ok(paymentText.includes('$ 20,00') && paymentText.includes('US$ 10,00'),'payment confirmation keeps both native currencies under global USD');
 await click('#modal-tc-pagar-resumen .modal-x');
 fixtures.getConsumosTC = emptyConsumos;
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._render(data);},fixtures.getConsumosTC);
 await page.setViewport({width:390,height:844});
 for(const [nav,button] of [['nav-btn-dashboard','dash-btn-nuevo-movimiento'],['tab-btn-tarjetas','tc-btn-nuevo-inline'],['tab-btn-cc','cc-btn-nuevo'],['tab-btn-ahorro','aho-btn-nuevo'],['tab-btn-inversiones','inv-btn-nuevo']]){
  await openNavigation(390);await click('#'+nav);
  await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
  if(button==='dash-btn-nuevo-movimiento'){await click('#topbar-btn-nuevo');await click('[data-qa-action=egreso]');}else await click('#'+button);await page.waitForSelector('.modal-open');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.modal-open')).opacity==='1' && getComputedStyle(document.querySelector('.modal-open .modal-content')).transform==='matrix(1, 0, 0, 1, 0, 0)');
  const fit=await page.$eval('.modal-open .modal-dialog',el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth+2;});
  assert.ok(fit,'mobile form fits: '+button);
  await page.screenshot({path:'.audit.local/ux-form-'+button+'-390.png'});
  await click('.modal-open .modal-x');
 }

 await page.evaluate(()=>App.Store.setMes('2026-10'));
 await page.waitForNetworkIdle();
 // Cross-filtering uses real canvas clicks and keyboard modifiers, with historical category detail.
 await page.setViewport({width:1440,height:960});
 await click('#pill-ars');
 const movement=(id,cat,mes,importe,tipo='EGRESO')=>({id_movimiento:id,id_cuenta_principal:'QA',categoria_nombre:cat,fecha:mes+'-05',importe,tipo_mov:tipo,moneda:'ARS',descripcion:id});
 const current=[movement('VIVIENDA-OCT','Vivienda','2026-10',100),movement('COMIDA-OCT','Comida','2026-10',50),movement('SUELDO-OCT','Sueldo','2026-10',500,'INGRESO')];
 const historical=[movement('VIVIENDA-SEP','Vivienda','2026-09',40),movement('COMIDA-SEP','Comida','2026-09',10),...current,movement('VIVIENDA-NOV','Vivienda','2026-11',60)];
 const evolution=[{mes:'2026-07',disponible:20},{mes:'2026-08',disponible:30},{mes:'2026-09',ingresos:0,egresos:50,balance:-50,disponible:-50},{mes:'2026-10',ingresos:500,egresos:150,balance:350},
  {mes:'2026-11',egresos:60,resultado:-60,disponible:-90,ahorroPendiente:20,ahorroPrevisto:20},
  {mes:'2026-12',disponible:0},{mes:'2027-01',disponible:75},{mes:'2027-02',disponible:100}];
 const crossData={success:true,kpis:{ingresos:500,egresos:150,resultado:350},movimientos:current,movimientosHistoricos:historical,evolucionMensual:evolution,evolucionPorMoneda:{ARS:evolution},kpisPorMoneda:{ARS:{ingresos:500,egresos:150,resultado:350}}};
 fixtures.getDashboardData=crossData;
 const chartAsset=loaded.find(url=>url.includes('vendor_ui-'));
 const readChart=async id=>page.evaluate(async ({id,asset})=>{const module=await import(asset);const Chart=Object.values(module).find(value=>typeof value?.getChart==='function');const chart=Chart.getChart(document.getElementById(id));return chart ? {labels:chart.data.labels,datasets:chart.data.datasets.map(d=>d.data)} : null;},{id,asset:chartAsset});
 const canvasClick=async(id,index,dataset=0,mode='element',ctrl=false)=>{
  await page.$eval('#'+id,el=>el.scrollIntoView({block:'center'}));
  await page.waitForFunction(async({id,asset})=>{const module=await import(asset);const Chart=Object.values(module).find(value=>typeof value?.getChart==='function');return !Chart.getChart(document.getElementById(id))?.animating;},{},{id,asset:chartAsset});
  const point=await page.evaluate(async({id,asset,index,dataset,mode})=>{
   const module=await import(asset);const Chart=Object.values(module).find(value=>typeof value?.getChart==='function');const chart=Chart.getChart(document.getElementById(id));const bounds=chart.canvas.getBoundingClientRect();let p;
   if(mode==='legend'){const box=chart.legend.legendHitBoxes[index];p={x:chart.legend.left+box.left+box.width/2,y:chart.legend.top+box.top+box.height/2};}
   else if(mode==='axis')p={x:chart.scales.x.getPixelForValue(index),y:chart.chartArea.bottom+12};
   else p=chart.getDatasetMeta(dataset).data[index].getCenterPoint();
   return {x:bounds.x+p.x,y:bounds.y+p.y};
  },{id,asset:chartAsset,index,dataset,mode});
  if(ctrl)await page.keyboard.down('Control');await page.mouse.click(point.x,point.y);if(ctrl)await page.keyboard.up('Control');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 };
 for(const [name,nav,legend,bar,list] of [
  ['dashboard','nav-btn-dashboard','dash-categories-legend','dash-moneyflow-canvas','dash-mov-list']

 ]){
  await click('#'+nav);await page.evaluate(async({name,data})=>{const mod=await App.Modules[name].load();await mod.cargar();mod._render(data);},{name,data:crossData});
  await page.waitForFunction(name=>document.querySelector('.vista-container.active')?.id==='vista-'+name && getComputedStyle(document.querySelector('.vista-container.active')).opacity==='1',{},name);
  await click('#'+legend+' [aria-label="Filtrar: Vivienda"]');
  let text=await page.$eval('#'+list,el=>el.textContent);assert.ok(text.includes('VIVIENDA-OCT')&&!text.includes('COMIDA-OCT'),name+' category filters list');
  assert.deepEqual((await readChart(bar)).datasets,[[30,-50,350,-90,0,75]],name+' shows two prior months, selected month and three forward months');
  await page.keyboard.down('Control');await click('#'+legend+' [aria-label="Filtrar: Comida"]');await page.keyboard.up('Control');
  assert.ok((await page.$eval('#'+list,el=>el.textContent)).includes('COMIDA-OCT'),name+' Ctrl adds category');
  await canvasClick(bar,3,0);text=await page.$eval('#'+list,el=>el.textContent);assert.ok(text.includes('VIVIENDA-NOV')&&!text.includes('VIVIENDA-OCT'),name+' projected month filters the ledger');
  await canvasClick(bar,2,0,'axis',true);text=await page.$eval('#'+list,el=>el.textContent);assert.ok(text.includes('VIVIENDA-OCT')&&text.includes('VIVIENDA-NOV'),name+' Ctrl axis label adds month');
  await click('#vista-'+name+' .chart-filter-status button:last-child');
  await click('#dash-flow-prev');
  assert.deepEqual((await readChart(bar)).datasets,[[20,30,-50,350,-90,0]]);
  await click('#dash-flow-next');
  await click('#dash-flow-comparison');
  assert.deepEqual((await readChart(bar)).datasets,[[0,0,500,0,0,0],[0,50,150,60,0,0]]);
  await click('#dash-flow-available');
 }
 const ledgerDrawer = '#modal-filtros-vista-dashboard';
 const pickLedgerFilter = (name,value) => click(ledgerDrawer+' label:has(input[name="'+name+'"][value="'+value+'"])');
 await click('#dash-ledger-filters');
 await page.waitForFunction(selector => {
  const panel = document.querySelector(selector + ' .modal-content');
  return Math.abs(panel.getBoundingClientRect().right - innerWidth) < 2;
 }, {}, ledgerDrawer);
 assert.equal(await page.$(ledgerDrawer+' [name=period]'),null);
 const housingIcon = await page.$eval('#dash-mov-list .dh-item-icon[title="Vivienda"] svg',el=>el.innerHTML);
 assert.equal(await page.$eval(ledgerDrawer+' label:has(input[name="category"][value="Vivienda"]) svg',el=>el.innerHTML),housingIcon);
 await pickLedgerFilter('type','EGRESO');
 await pickLedgerFilter('category','Vivienda');
 assert.match(await page.$eval(ledgerDrawer+' .modal-confirm',el=>el.textContent),/1 movimiento/);
 await click(ledgerDrawer+' .modal-confirm');
 assert.deepEqual(await page.$$eval('#dash-mov-list .dh-drill-row',rows=>rows.map(row=>row.dataset.id)),['VIVIENDA-OCT']);
 assert.equal(await page.$eval('#dash-mov-list .dh-item-icon',el=>el.title),'Vivienda');
 await click('#dash-ledger-filters');
 await click(ledgerDrawer+' .dash-filter-reset');
 await pickLedgerFilter('order','lowest');
 await click(ledgerDrawer+' .modal-confirm');
 assert.deepEqual(await page.$$eval('#dash-mov-list .dh-drill-row',rows=>rows.map(row=>row.dataset.id)),['COMIDA-OCT','VIVIENDA-OCT','SUELDO-OCT']);
 await click('#dash-ledger-filters');
 await click(ledgerDrawer+' .dash-filter-reset');
 await pickLedgerFilter('view','category');
 await click(ledgerDrawer+' .modal-confirm');
 assert.ok(await page.$('#dash-mov-list [data-cat-group="Vivienda"]'));
 await click('#btn-admin');
 await click('#modal-admin-main [data-seccion="categorias"]');
 await click('#adm-btn-nueva-cat');
 await page.locator('#form-adm-cat input[name="nombre"]').fill('Vivienda');
 assert.equal(await page.$eval('#form-adm-cat .admin-category-icon svg',el=>el.innerHTML),housingIcon);
 await click('#modal-adm-cat .modal-x');
 await click('#modal-admin-main .modal-x');


 await click('#tab-btn-tarjetas');
 await page.evaluate(()=>App.Store.setGlobalCurrency('ARS'));
 const tcData={success:true,kpis:{},consumos:current.filter(m=>m.tipo_mov==='EGRESO').map(m=>({...m,id_consumo_tarjeta:m.id_movimiento,id_tarjeta:'QA-CARD',tarjeta_nombre:'Visa QA',tipo_consumo:'COMUN'}))};
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._render(data);},tcData);
 await click('#tc-categories-legend [aria-label="Filtrar: Vivienda"]');
 assert.equal((await readChart('tc-moneyflow-canvas')).datasets[0][2],100);
 assert.ok(!(await page.$eval('#tc-consumos-list',el=>el.textContent)).includes('COMIDA-OCT'));
 await page.keyboard.down('Control');
 await click('#tc-categories-legend [aria-label="Filtrar: Comida"]');
 await page.keyboard.up('Control');
 assert.equal((await readChart('tc-moneyflow-canvas')).datasets[0][2],150,'Ctrl adds another card category');
 await click('#vista-tarjetas .chart-filter-status button:last-child');

 const futureTC={...tcData.consumos[0],id_consumo_tarjeta:'FUTURE-NOV',descripcion:'VIVIENDA-NOV',fecha:'2026-11-05',importe:200};
 await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._renderProyecciones({
  consumos:data,rango:{desde:'2026-07',hasta:'2027-03'}
 });},[...tcData.consumos,futureTC,{...futureTC,id_consumo_tarjeta:'PAST-SEP',fecha:'2026-09-05',importe:80}]);
 assert.deepEqual((await readChart('tc-moneyflow-canvas')).datasets[0],[0,80,150,200,0,0]);
 const missingMonths = await page.$eval('#tc-moneyflow-summary',el=>el.textContent);
 assert.match(missingMonths,/Sin consumos registrados en esta selección: ago/);
 assert.match(await page.$eval('#tc-moneyflow-sub',el=>el.textContent),/QA · ARS/);
 await click('#tc-flow-prev');
 assert.deepEqual((await readChart('tc-moneyflow-canvas')).datasets[0],[0,0,80,150,200,0]);
 await click('#tc-flow-next');
 await canvasClick('tc-moneyflow-canvas',3,0);
 assert.ok((await page.$eval('#tc-consumos-list',el=>el.textContent)).includes('VIVIENDA-NOV'));
 assert.ok(!(await page.$eval('#tc-consumos-list',el=>el.textContent)).includes('VIVIENDA-OCT'));
 assert.match(await page.$eval('#tc-categories-legend [aria-label="Filtrar: Vivienda"] .category-breakdown-amount',el=>el.textContent),/200,00/);
 await click('#vista-tarjetas .chart-filter-status button:last-child');
 await click('#pill-usd');await page.waitForNetworkIdle();
 const usdTC={...tcData,consumos:[...tcData.consumos,{...futureTC,id_consumo_tarjeta:'USD-NATIVE',fecha:'2026-10-05',moneda:'USD',importe:25}]};
 await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._render(data);mod._renderProyecciones({consumos:data.consumos});},usdTC);
 assert.equal((await readChart('tc-moneyflow-canvas')).datasets[0][2],25,'USD forecast does not convert or sum pesos');
 assert.match(await page.$eval('#tc-categories-legend .category-breakdown-amount',el=>el.textContent),/US\$\s*25,00/);
 await click('#pill-ars');await page.waitForNetworkIdle();
 await click('#tab-btn-cc');
 const ccData={success:true,kpis:{},consumos:tcData.consumos.map(m=>({...m,id_consumo_cc:m.id_movimiento,importe_total:m.importe,pagador:'YO',mi_parte:m.importe/2}))};
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.cc.load();mod._render(data);},ccData);
 await click('#cc-categories-legend [aria-label="Filtrar: Vivienda"]');
 assert.equal((await readChart('cc-moneyflow-canvas')).datasets[0].at(-1),100);
 assert.ok(!(await page.$eval('#cc-consumos-list',el=>el.textContent)).includes('COMIDA-OCT'));
 await click('#vista-cc .chart-filter-status button:last-child');

 await click('#tab-btn-ahorro');
 const savings={success:true,kpis:{arsTotal:150,usdTotal:0,consolidadoArs:150},subcuentas:[],transferencias:current.filter(m=>m.tipo_mov==='EGRESO').map(m=>({...m,id_transferencia:m.id_movimiento,tipo_mov:'DEPOSITO',subcuenta_nombre:m.categoria_nombre}))};
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.ahorro.load();mod._render(data);},savings);
 await click('#aho-categories-legend [aria-label="Filtrar: Vivienda"]');
 assert.equal((await readChart('aho-moneyflow-canvas')).datasets[0].at(-1),100);
 assert.ok(!(await page.$eval('#aho-movimientos-list',el=>el.textContent)).includes('COMIDA-OCT'));
 await page.keyboard.down('Control');await click('#aho-categories-legend [aria-label="Filtrar: Comida"]');await page.keyboard.up('Control');
 assert.equal((await readChart('aho-moneyflow-canvas')).datasets[0].at(-1),150);
 await click('#vista-ahorro .chart-filter-status button:last-child');
 await click('#tab-btn-inversiones');
 const investment={success:true,kpis:{valorActual:150,costoTotal:150,gananciaTotal:0,rendimientoPorc:0},portfolio:[{id_operacion:'BTC-OP',ticker:'BTC',fecha:'2026-10-05',tipo_op:'COMPRA',cantidad:1,precio:100},{id_operacion:'AAPL-OP',ticker:'AAPL',fecha:'2026-10-05',tipo_op:'COMPRA',cantidad:1,precio:50}],tenencias:[{ticker:'BTC',moneda:'ARS',cantidad:1,precioProm:100,costoTotalArs:100,valorActualArs:100,gananciaArs:0,rendPct:0},{ticker:'AAPL',moneda:'ARS',cantidad:1,precioProm:50,costoTotalArs:50,valorActualArs:50,gananciaArs:0,rendPct:0}]};
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.inversiones.load();mod._render(data);},investment);
 await click('#inv-categories-legend [aria-label="Filtrar: Criptomonedas"]');
 assert.equal((await readChart('inv-moneyflow-canvas')).datasets[0].at(-1),100);
 assert.ok(!(await page.$eval('#inv-operaciones-list',el=>el.textContent)).includes('AAPL'));
 await page.keyboard.down('Control');await click('#inv-categories-legend [aria-label="Filtrar: CEDEARs"]');await page.keyboard.up('Control');
 assert.equal((await readChart('inv-moneyflow-canvas')).datasets[0].at(-1),150);
 await click('#vista-inversiones .chart-filter-status button:last-child');
 await page.screenshot({path:'.audit.local/ux-crossfilters.png',fullPage:true});
 // Row interaction, one installment badge, grouping, and manual payment without opening detail.
 await click('#nav-btn-dashboard');
 const manual=movement('MANUAL','Vivienda','2026-10',100);
 manual.descripcion='Alquiler (Cuota 2/3)';manual.cuota_actual=2;manual.cuota_total=3;manual.medio_pago='Transferencia';
 const cardMovement={...movement('CARD-LINK','Comida','2026-10',50),id_consumo_tarjeta_origen:'PURCHASE',medio_pago:'Tarjeta de Crédito'};
 const operationData={...crossData,movimientos:[manual,cardMovement,current[2]],movimientosHistoricos:[manual,cardMovement,current[2]]};
 fixtures.getDashboardData=operationData;
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.dashboard.load();await mod.cargar();mod._render(data);},operationData);
 assert.equal(await page.$('#tab-btn-movimientos'),null);
 assert.equal(await page.$eval('#dash-mov-list [data-id="MANUAL"] .dh-row-desc',el=>el.textContent),'Alquiler');
 assert.equal(await page.$eval('#dash-mov-list [data-id="MANUAL"] .operation-badge',el=>el.textContent),'Cuota 2/3');
 assert.equal(await page.$$eval('#dash-mov-list [data-cat-group="Ingresos"] [data-cat-group="Sueldo"]',els=>els.length),1);
 assert.equal(await page.$$eval('#dash-mov-list [data-cat-group="Gastos"] [data-cat-group="Vivienda"]',els=>els.length),1);
 assert.equal(await page.$$eval('.vista-container.active .dh-row-btn',els=>els.length),0);
 assert.equal(await page.$$eval('#dash-mov-list [data-id="CARD-LINK"] button[data-toggle-pago]',els=>els.length),0);
 await click('#dash-mov-list [data-id="MANUAL"] [data-toggle-pago]');
 await page.waitForFunction(()=>document.querySelector('#dash-mov-list [data-id="MANUAL"] [data-toggle-pago]')?.textContent==='Pagado');
 assert.equal(await page.$('.modal-open'),null,'payment click does not open detail');
 await click('#dash-mov-list [data-id="MANUAL"] [data-toggle-pago]');
 await page.waitForFunction(()=>document.querySelector('#dash-mov-list [data-id="MANUAL"] [data-toggle-pago]')?.textContent==='Pendiente');
 assert.deepEqual(paymentRequests.map(r=>[r.id,r.pagado]),[['MANUAL',true],['MANUAL',false]]);
 await page.focus('#dash-mov-list [data-id="MANUAL"]');await page.keyboard.press('Enter');
 await page.waitForSelector('#modal-dash-mov-detail.modal-open');
 assert.ok((await page.$eval('#modal-dash-mov-detail',el=>el.textContent)).includes('Cuota 2/3'));
 await click('#modal-dash-mov-detail .modal-x');
 await page.screenshot({path:'.audit.local/ux-summary-1440.png',fullPage:true});
 for(const width of [1024,768,390]) {
  await page.setViewport({width,height:960});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+2);
  const layout=await page.$eval('#dash-mov-list [data-id="MANUAL"]',el=>{
   const a=el.querySelector('.dh-col-main').getBoundingClientRect(),b=el.querySelector('.dh-col-medio').getBoundingClientRect(),c=el.querySelector('.dh-col-amount').getBoundingClientRect();
   const overlaps=(x,y)=>x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top;
   return !overlaps(a,b)&&!overlaps(a,c)&&!overlaps(b,c);
  });assert.ok(layout,'row cells fit at '+width);
  await page.$eval('#dash-widget-movimientos',el=>el.scrollIntoView({block:'start'}));
  await page.screenshot({path:'.audit.local/ux-summary-'+width+'.png',fullPage:true});
 }

 // Preview transfers only write browser-tab test records; opposite account gets same amount.
 const beforeTransfer=fixtures.getDashboardData;
 fixtures.getDashboardData={success:true,accountTransferMode:'testing',kpisPorMoneda:{ARS:{ingresos:500,egresos:0,resultado:500,disponible:500},USD:{ingresos:0,egresos:0,resultado:0}},movimientos:[income('TRANSFER-BASE','ARS',500)],evolucionPorMoneda:{ARS:[],USD:[]}};
 await page.setViewport({width:390,height:844});
 await page.evaluate(()=>{App.Store.setGlobalCurrency('ARS');App.API.invalidatePattern('getDashboardData');App.Events.emit('data:changed');});
 await page.waitForFunction(()=>!document.getElementById('dash-account-transfer').disabled);
 await click('#dash-account-transfer');
 await page.waitForSelector('#modal-account-transfer.modal-open');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-account-transfer')).opacity==='1');
 assert.equal(await page.$eval('#modal-account-transfer [name=origen]',el=>el.value),'QA');
 assert.equal(await page.$eval('#modal-account-transfer [name=destino]',el=>el.value),'EMPTY');
 await page.locator('#modal-account-transfer [name=importe]').fill('125');
 await page.locator('#modal-account-transfer [name=descripcion]').fill('Prueba de transferencia');
 await page.screenshot({path:'.audit.local/account-transfer-mobile.png'});
 await click('#modal-account-transfer .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-account-transfer.modal-open'));
 await page.waitForFunction(()=>document.querySelector('#dash-mov-list [data-id^="CT_"]')?.textContent.includes('125,00'));
 assert.match(await page.$eval('#dash-saldo-val',el=>el.textContent),/375,00/);
 assert.match(await page.$eval('#dash-breakdown-ingresos',el=>el.textContent),/500,00/);
 assert.match(await page.$eval('#dash-breakdown-egresos',el=>el.textContent),/0,00/);
 await page.waitForNetworkIdle();
 await page.select('#selector-cuenta','EMPTY');
 await page.waitForFunction(()=>App.Store.cuenta==='EMPTY'&&document.querySelector('#dash-saldo-val')?.textContent.includes('625,00'));
 await click('#dash-mov-list [data-id^="CT_"]');
 await page.waitForSelector('#modal-account-transfer.modal-open');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-account-transfer')).opacity==='1');
 assert.match(await page.$eval('#modal-account-transfer .modal-title',el=>el.textContent),/Editar transferencia/);
 await page.locator('#modal-account-transfer [name=importe]').fill('150');
 await click('#modal-account-transfer .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-account-transfer.modal-open'));
 await page.waitForFunction(()=>document.querySelector('#dash-saldo-val')?.textContent.includes('650,00'));
 await click('#dash-mov-list [data-id^="CT_"]');
 await page.waitForSelector('#modal-account-transfer.modal-open');
 await click('.account-transfer-delete');
 await page.waitForSelector('#modal-delete-account-transfer.modal-open');
 await click('#modal-delete-account-transfer .modal-confirm');
 await page.waitForFunction(()=>document.querySelector('#dash-saldo-val')?.textContent.includes('500,00')&&!document.querySelector('#dash-mov-list [data-id^="CT_"]'));
 await page.waitForNetworkIdle();
 await page.select('#selector-cuenta','QA');
 await page.waitForFunction(()=>App.Store.cuenta==='QA');
 await page.waitForNetworkIdle();
 fixtures.getDashboardData=beforeTransfer;
 await page.evaluate(()=>{App.API.invalidatePattern('getDashboardData');App.Events.emit('data:changed');});
 await page.setViewport({width:1440,height:960});
 await openNavigation(1440);
 await click('#tab-btn-tarjetas');
 await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._render(data);},{...tcData,consumos:tcData.consumos.map((r,i)=>({...r,descripcion:i===0?'Compra (3/3)':r.descripcion,cuota_actual:i===0?3:null,cuota_total:i===0?3:null}))});
 assert.equal(await page.$$eval('#tc-consumos-list button[data-toggle-pago-tc]',els=>els.length),0);
 assert.equal(await page.$eval('#tc-consumos-list [data-id="VIVIENDA-OCT"] .dh-item-icon',el=>el.title),'Vivienda');
 assert.equal(await page.$eval('#tc-consumos-list [data-id="COMIDA-OCT"] .operation-badge',el=>el.textContent),'Pago único');
 await click('#tc-purchase-filters');
 const cardFilter = '#modal-filtros-vista-tarjetas';
 assert.equal(await page.$eval(cardFilter+' label:has(input[name="category"][value="Vivienda"]) svg',el=>el.innerHTML),
   await page.$eval('#tc-consumos-list [data-id="VIVIENDA-OCT"] .dh-item-icon svg',el=>el.innerHTML));
 await click(cardFilter+' label:has(input[name="view"][value="category"])');
 await click(cardFilter+' .modal-confirm');
 assert.equal(await page.$$eval('#tc-consumos-list .tc-category-group',els=>els.length),2);
 assert.equal(await page.$eval('#tc-consumos-list [data-id="VIVIENDA-OCT"] .dh-row-desc',el=>el.textContent),'Compra');
 assert.equal(await page.$eval('#tc-consumos-list [data-id="VIVIENDA-OCT"] .operation-badge',el=>el.textContent),'Última cuota');
 await click('#tc-consumos-list [data-id="VIVIENDA-OCT"]');await page.waitForSelector('#modal-tc-detail.modal-open');await click('#modal-tc-detail .modal-x');
 await click('#tc-purchase-filters');
 await click(cardFilter+' .dash-filter-reset');
 await click(cardFilter+' .modal-confirm');
 const longPurchases = Array.from({length:18}, (_,i)=>({...tcData.consumos[0], id_consumo_tarjeta:'QA-RECENT-'+i,
   descripcion:'Consumo '+i+' con una descripción extensa para revisar el espacio de la fila',
   fecha:'2026-10-'+String(i+1).padStart(2,'0')}));
 await page.evaluate(async data=>{const mod=await App.Modules.tarjetas.load();mod._render(data);},{...tcData,consumos:longPurchases});
 const purchasesView = () => page.$eval('#tc-consumos-list',list=>{
  const toggle=document.getElementById('tc-show-purchases');
  return { rows:[...list.querySelectorAll('.tc-purchase-row')].map(row=>row.dataset.id),
   expanded:toggle.getAttribute('aria-expanded'), scroll:list.scrollHeight>list.clientHeight+1,
   outerToggle:toggle.previousElementSibling===list };
 });
 assert.deepEqual(await purchasesView(), { rows:['QA-RECENT-17','QA-RECENT-16','QA-RECENT-15','QA-RECENT-14'],
  expanded:'false',scroll:false,outerToggle:true });
 await click('#tc-show-purchases');
 const expandedPurchases = await purchasesView();
 assert.equal(expandedPurchases.rows.length,18);
 assert.equal(expandedPurchases.expanded,'true');
 assert.equal(expandedPurchases.scroll,true);
 await click('#tc-show-purchases');
 assert.equal((await purchasesView()).scroll,false);
 await click('#tab-btn-cc');await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.cc.load();mod._render(data);},ccData);
 await click('#cc-consumos-list .dh-drill-row');await page.waitForSelector('.modal-open');await click('.modal-open .modal-x');
 await click('#tab-btn-ahorro');await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.ahorro.load();mod._render(data);},{...savings,transferencias:savings.transferencias.map(r=>({...r,id_ahorro:r.id_transferencia}))});
 await click('#aho-movimientos-list .dh-drill-row');await page.waitForSelector('#modal-aho-detalle.modal-open');await click('.modal-open .modal-x');
 await click('#tab-btn-inversiones');await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.inversiones.load();mod._render(data);},investment);
 await click('#inv-operaciones-list .dh-drill-row');await page.waitForSelector('#modal-inv-detalle.modal-open');await click('.modal-open .modal-x');
 // Shared layout, bounded scrolling and aligned hierarchical amounts with a long ledger.
 const many=Array.from({length:40},(_,i)=>({...manual,id_movimiento:'LONG-'+i,descripcion:'Movimiento '+i,cuota_actual:null,cuota_total:null}));
 const longData={...operationData,movimientos:[current[2],...many],movimientosHistoricos:[current[2],...many]};
 for(const [nav,name,mainId,data] of [
  ['nav-btn-dashboard','dashboard','dash-widget-movimientos',longData],
  ['tab-btn-tarjetas','tarjetas','tc-widget-consumos',tcData],
  ['tab-btn-cc','cc','cc-widget-consumos',ccData],
  ['tab-btn-ahorro','ahorro','aho-widget-movimientos',savings],
  ['tab-btn-inversiones','inversiones','inv-widget-operaciones',investment]
 ]) {
  await click('#'+nav);await page.evaluate(async({name,data})=>{const mod=await App.Modules[name].load();mod._render(data);},{name,data});
  await page.waitForFunction(mainId=>{
   const main=document.getElementById(mainId),charts=main.parentElement.querySelector(mainId==='dash-widget-movimientos'?'#dash-widget-categories':'.ux-analytics-charts');
   if (mainId === 'tc-widget-consumos') return Math.abs(main.getBoundingClientRect().top - charts.getBoundingClientRect().top) < 2;
   return Math.abs(main.getBoundingClientRect().height - charts.getBoundingClientRect().height) < 2;
  },{},mainId);
  const style=await page.$eval('#'+mainId,el=>{
   const a=el.getBoundingClientRect(),b=el.parentElement.querySelector(el.id==='dash-widget-movimientos'?'#dash-widget-categories':'.ux-analytics-charts').getBoundingClientRect();
   const title=el.querySelector('.dh-badge-title');
   return {left:a.left< b.left, title:getComputedStyle(title).fontSize,family:getComputedStyle(title).fontFamily};
  });assert.ok(style.left);assert.equal(style.title,'16px');assert.ok(style.family.includes('Inter'));
 }
 await click('#nav-btn-dashboard');await page.waitForNetworkIdle();await page.evaluate(async data=>{const mod=await App.Modules.dashboard.load();mod._render(data);},longData);
 await page.waitForFunction(()=>document.getElementById('dash-mov-list').scrollHeight>document.getElementById('dash-mov-list').clientHeight);
 const edges=await page.$eval('#dash-mov-list',el=>{
  const master=el.querySelector('[data-cat-group="Gastos"] > .fca-header .fca-subtotal').getBoundingClientRect().right;
  const category=el.querySelector('[data-cat-group="Vivienda"] > .fca-header .fca-subtotal').getBoundingClientRect().right;
  const row=el.querySelector('[data-id="LONG-0"] .dh-col-amount').getBoundingClientRect().right;
  return [master,category,row];
 });assert.ok(Math.max(...edges)-Math.min(...edges)<2,'macro, category and row amounts share right edge: '+edges.join(', '));
 await page.focus('#dash-mov-list');await page.keyboard.press('End');
 await page.waitForFunction(()=>document.getElementById('dash-mov-list').scrollTop>0);
 const summaryLayout = await page.evaluate(() => {
  const [ledger, categories, funds] = ['movimientos', 'categories', 'moneyflow']
   .map(name => document.getElementById('dash-widget-' + name).getBoundingClientRect());
  return ledger.left < categories.left && Math.abs(ledger.top - categories.top) < 2
   && funds.top >= Math.max(ledger.bottom, categories.bottom)
   && Math.abs(funds.left - ledger.left) < 2 && Math.abs(funds.right - categories.right) < 2;
 });
 assert.ok(summaryLayout, 'desktop Resumen places the full-width funds chart below movements and categories');
 await page.screenshot({path:'.audit.local/ux-standard-desktop.png'});
 await page.setViewport({width:390,height:844});
 await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
 await page.waitForFunction(()=>document.getElementById('dash-widget-movimientos').style.height==='');
 await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+2);
 await page.screenshot({path:'.audit.local/ux-standard-mobile.png'});

 // Salary calculator is the only visible simulator; saved financial scenarios remain untouched.
 await page.setViewport({width:1440,height:960});await openNavigation(1440);
 await click('#tab-btn-planificacion');await page.waitForNetworkIdle();
 await page.waitForSelector('#salary-calculator[open]');
 assert.equal(await page.$('.planning-panel'),null,'financial scenario simulator hidden');
 await click('#salary-base-tab-1');
 assert.equal(await page.$eval('#salary-base-pane-1',el=>el.hidden),false);
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.$eval('#salary-base-tab-2',el=>el.getAttribute('aria-selected')),'true');
 await click('#salary-base-tab-0');

 // Salary calculator is independent of the cash-flow scenario and sends no API mutations.
 const countPlanWrites=planRequests.length;
 const countLedgerWrites=confirmationRequests.length;
 await page.type('[data-salary-base="salary"]','1.000,00');
 await page.type('[data-salary-base="seniorityRate"]','10');
 await page.type('[data-salary-base="meals"]','100');
 await page.type('[data-salary-base="agreementExtra"]','50');
 await page.type('[data-salary-base="association"]','40');
 for(const input of await page.$$('[data-salary-increase]')) await input.type('4');
 assert.deepEqual(await page.$$eval('[data-salary-net]',nodes=>nodes.map(node=>node.textContent.replace(/[^0-9,]/g,''))),['1070,70','1112,20','1153,70']);
 assert.match(await page.$eval('.salary-hero-net',el=>el.textContent),/1\.153,70/);
 assert.equal(await page.$eval('.salary-content',el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
 await page.$eval('.main-content',el=>el.scrollTop=0);
 await page.screenshot({path:'.audit.local/salary-projection-desktop.png'});
 await click('.salary-cap-settings > summary');
 assert.equal(await page.$eval('[data-salary-cap]',el=>el.checked),true);
 assert.match(await page.$eval('[data-salary-base="contributionCap"]',el=>el.value),/4\.967\.183,95/);
 await page.select('.salary-cap-settings [data-salary-cap-reference]','4861685.38');
 assert.match(await page.$eval('[data-salary-base="contributionCap"]',el=>el.value),/4\.861\.685,38/);
 await click('.salary-detail > summary');
 await page.waitForSelector('.salary-detail[open] .salary-tables',{visible:true});
 assert.ok((await page.$eval('.salary-tables',el=>el.textContent)).includes('Base de jubilación complementaria'));
 await page.select('.salary-detail-period select','base');
 assert.equal(await page.$$eval('.salary-tables table',nodes=>nodes.length),1);
 await page.select('.salary-detail-period select','');
 await page.setViewport({width:390,height:844});
 await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
 await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+2);
 assert.ok(await page.$eval('.salary-reset .icon',el=>el.getBoundingClientRect().width>0));
 assert.ok(await page.evaluate(()=>document.querySelector('.salary-hero').getBoundingClientRect().top < document.querySelector('.salary-form').getBoundingClientRect().top));
 assert.ok(await page.$eval('.salary-tables',el=>el.clientWidth>0&&el.getBoundingClientRect().right<=innerWidth+2&&getComputedStyle(el).overflowX==='auto'),'receipt table stays inside the mobile viewport and can scroll locally');
 await page.$eval('.main-content',el=>el.scrollTop=0);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#app-sidebar')).visibility==='hidden');
 await page.screenshot({path:'.audit.local/salary-mobile.png'});
 await page.$eval('[data-salary-receipt-month]',el=>{el.value='2026-11';el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.$eval('[data-salary-effective]',el=>{el.value='2026-12';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.select('[data-salary-basis]','manual');
 await page.$eval('[data-salary-basis-month]',el=>{el.value='2026-10';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.type('[data-salary-basis-amount="salary"]','900');
 await page.waitForFunction(()=>document.querySelector('.salary-metrics')?.textContent.includes('octubre de 2026'));
 await page.type('[data-vacation-days]','15');
 await page.waitForFunction(()=>document.querySelector('.salary-vacation-result')?.textContent.includes('129,00'));
 assert.equal(salaryWrites.length,0,'typing must not save');
 await click('.salary-save-base');
 await page.waitForFunction(()=>document.querySelector('.salary-save-status')?.textContent.includes('Recibo base guardado'));
 assert.equal(mockSalaryBase.month,'2026-11');
 assert.equal(mockSalaryBase.base.salary,1000);
 await click('.salary-delete-base');
 await page.waitForFunction(()=>document.querySelector('.salary-save-status')?.textContent.includes('Se quitó'));
 assert.equal(mockSalaryBase,null);
 await click('.salary-reset');
 assert.equal(await page.$eval('.salary-output',el=>el.hidden),true);
 await click('#salary-calculator > summary');
 assert.equal(planRequests.length,countPlanWrites);
 assert.equal(confirmationRequests.length,countLedgerWrites);
 await page.setViewport({width:1440,height:960});

 // A hidden scenario is retained in storage; changing an Ahorro objective does not edit it.
 const virtualMonth=await page.evaluate(()=>App.Store.mes);
 plans[`QA:ARS:${virtualMonth}`]={reserve:100,budgets:[{category:'FOOD',amount:400}]};
 fixtures.getDashboardData.kpisPorMoneda.ARS.reservas=50;
 await page.evaluate(()=>App.API.invalidateAll());
 // A planned savings amount is edited from Ahorro independently of other budget fields.
 await page.setViewport({width:1440,height:960});await openNavigation(1440);
 await click('#tab-btn-ahorro');await page.waitForSelector('#aho-planificar-ahorro');
 await click('#aho-planificar-ahorro');await page.waitForSelector('#modal-aho-plan.modal-open');
 assert.equal(await page.$eval('#aho-plan-reserve',el=>el.value),'0');
 await page.$eval('#aho-plan-reserve',el=>el.value='250');
 await click('#modal-aho-plan .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-aho-plan.modal-open'));
 assert.equal(planRequests.at(-1).reserveOnly,true);assert.equal(planRequests.at(-1).plan.reserve,250);assert.equal(planRequests.at(-1).plan.reserveInformational,true);
 await page.waitForFunction(()=>document.querySelector('#aho-monthly-target')?.textContent.includes('250,00'));
 await page.waitForFunction(()=>document.querySelector('#aho-monthly-actual')?.textContent.includes('50,00'));
 assert.equal(await page.$eval('#aho-monthly-percent',el=>el.textContent),'20%');
 assert.equal(plans[`${planRequests.at(-1).cuenta}:ARS:${planRequests.at(-1).mes}`].budgets[0].amount,400);assert.equal(plans[`${planRequests.at(-1).cuenta}:ARS:${planRequests.at(-1).mes}`].reserve,100);
 await openNavigation(1440);await click('#tab-btn-inversiones');
 await page.waitForSelector('#inv-registrar-transferencia',{visible:false});
 await click('details:has(#inv-registrar-transferencia) summary');
 await click('#inv-registrar-transferencia');await page.waitForSelector('#modal-inv-transferencia.modal-open');
 await page.select('#inv-transfer-tipo','RETIRO');
 await page.type('#inv-transfer-importe','50');
 await click('#modal-inv-transferencia .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-inv-transferencia.modal-open'));
 assert.equal(brokerRequests.at(-1).tipoOp,'RETIRO');assert.equal(brokerRequests.at(-1).importe,50);

 // Opening inventory is not a purchase, leaves cash unchanged, and displays no invented P&L.
 await click('#nav-btn-dashboard');await page.waitForNetworkIdle();
 const netBeforeOpening=await page.$eval('#dash-saldo-card',el=>el.textContent);
 await page.setViewport({width:390,height:844});await openNavigation(390);await click('#tab-btn-inversiones');
 await click('#inv-btn-posicion-inicial');await page.waitForSelector('#modal-inv-posicion-inicial.modal-open');
 assert.equal(await page.$eval('#modal-inv-posicion-inicial .modal-dialog',el=>el.getBoundingClientRect().width<=innerWidth),true);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-inv-posicion-inicial')).opacity==='1');
 await page.$eval('#inv-inicial-fecha',el=>{el.value='2026-01-05';el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.locator('#inv-inicial-broker').fill('Broker Test');
 await page.locator('#inv-inicial-ticker').fill('QAOPEN');
 await page.select('#inv-inicial-moneda','USD');
 await page.locator('#inv-inicial-cantidad').fill('27');
 await page.locator('#inv-inicial-valor').fill('45.75');
 assert.equal(await page.$eval('#inv-inicial-valor',el=>el.value),'45.75');
 assert.equal(await page.$eval('#inv-inicial-fecha',el=>el.value),'2026-01-05');
 await click('#modal-inv-posicion-inicial .modal-confirm');
 await page.waitForFunction(()=>document.querySelector('#inv-operaciones-list')?.textContent.includes('QAOPEN'));
 assert.equal(openingRequests.at(-1).tipoOp,'POSICION_INICIAL');assert.equal(openingRequests.at(-1).idCuenta,'QA');
 assert.equal(openingRequests.at(-1).costoHistorico,'');
 assert.match(await page.$eval('#inv-kpi-val-result',el=>el.textContent),/costo histórico/i);
 assert.match(await page.$eval('#inv-moneyflow-summary',el=>el.textContent),/Compras:.*0,00/);
 assert.match(await page.$eval('#inv-activos-cartera-list',el=>el.textContent),/QAOPEN.*Broker Test.*Referencia al/s);
 await click('#inv-tab-compras');
 assert.doesNotMatch(await page.$eval('#inv-operaciones-list',el=>el.textContent),/QAOPEN/);
 await click('#inv-tab-iniciales');
 assert.match(await page.$eval('#inv-operaciones-list',el=>el.textContent),/QAOPEN.*45,75/s);
 await click('.inv-btn-edit-opening');await page.waitForSelector('#modal-inv-posicion-inicial.modal-open');
 await page.$eval('#inv-inicial-valor',el=>el.value='49.00');
 await click('#modal-inv-posicion-inicial .modal-confirm');
 await page.waitForFunction(()=>document.querySelector('#inv-operaciones-list')?.textContent.includes('49,00'));
 assert.equal(openingRequests.at(-1).id,'INI_11111111-1111-4111-8111-111111111111');
 await page.setViewport({width:1440,height:960});await openNavigation(1440);await click('#nav-btn-dashboard');await page.waitForNetworkIdle();
 assert.equal(await page.$eval('#dash-saldo-card',el=>el.textContent),netBeforeOpening);
 await click('#tab-btn-inversiones');await page.waitForSelector('#inv-operaciones-list .inv-btn-delete');
 await click('#inv-operaciones-list .inv-btn-delete');
 await click('#modal-inv-del-confirm .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#inv-operaciones-list .inv-btn-edit-opening'));
 assert.equal(openingRequests.at(-1).idCuenta,'QA');
 console.log('PASS: mobile opening position, independent cost/valuation, edit/remove, no budget impact.');

 // Shared expenses: save an existing 0% split, then mark and reopen it independently.
 const sharedRow={id_consumo_cc:'QA-SHARED',fecha:'2026-10-10',descripcion:'Reintegro de prueba',
  id_categoria:'QA-CC-CAT',categoria_nombre:'Vivienda',importe_total:1234.56,pagador:'YO',porcentaje_imputado:0,
  mi_parte:0,saldo_pendiente:1234.56,estado_reintegro:'PENDIENTE'};
 fixtures.getConsumosCC={success:true,consumos:[sharedRow],consumosHistoricos:[sharedRow],kpis:{gastoYo:1234.56,saldoNeto:1234.56}};
 fixtures.admin_getCtaCorrienteUsuarios={success:true,data:[{id_usuario:'QA-CONTACT',nombre:'Contacto QA',id_cuenta_principal:'QA',es_yo:false}]};
 await page.evaluate(()=>{window._appCategorias=[{id_categoria:'QA-CC-CAT',nombre:'Vivienda',activa:true}];App.API.invalidatePattern('api_getConsumosCC');App.Store.invalidateModulo('cc');});
 await openNavigation(1440);await click('#tab-btn-cc');
 const qaShared='#cc-consumos-list [data-id="QA-SHARED"]';
 await page.waitForSelector(qaShared);
 assert.match(await page.$eval(qaShared,el=>el.textContent),/0%.*Pendiente/s);
 await click(qaShared);await click('#detail-cc-edit');
 assert.deepEqual(await page.$eval('#modal-cc.modal-open input[name="porcentaje_yo"]',el=>[el.value,el.checkValidity()]),['0',true]);
 await page.select('#modal-cc.modal-open select[name="id_usuario"]','QA-CONTACT');
 await click('#modal-cc.modal-open input[name="descuenta_neto"]');
 await click('#modal-cc.modal-open .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-cc.modal-open'));
 assert.equal(sharedRequests.at(-1).args[1].data.porcentajeYo,0);
 assert.equal(sharedRequests.at(-1).args[1].data.idUsuario,'QA-CONTACT');
 assert.equal(sharedRequests.at(-1).args[1].data.descuentaNeto,true);
 await page.waitForFunction(()=>document.querySelector('.cc-contact-card[data-id="QA-CONTACT"]')?.textContent.includes('Te debe'));
 await click(qaShared);
 assert.match(await page.$eval('#modal-cc-detail.modal-open',el=>el.innerText),/Descuento del neto/i);
 await click('#detail-cc-settle');
 await page.waitForFunction(()=>document.querySelector('#cc-consumos-list [data-id="QA-SHARED"]')?.textContent.includes('Saldado'));
 assert.match(await page.$eval('.cc-contact-card[data-id="QA-CONTACT"]',el=>el.textContent),/Al día/);
 assert.equal(sharedRequests.at(-1).args[0].saldado,true);
 await page.select('#cc-reimbursement-filter','PENDIENTE');
 assert.equal(await page.$(qaShared),null);
 await page.select('#cc-reimbursement-filter','SALDADO');
 await click(qaShared);await click('#detail-cc-settle');
 await page.waitForFunction(()=>!document.querySelector('#cc-consumos-list [data-id="QA-SHARED"]'));
 assert.equal(sharedRequests.at(-1).args[0].saldado,false);
 await page.select('#cc-reimbursement-filter','PENDIENTE');
 await page.waitForFunction(()=>document.querySelector('#cc-consumos-list [data-id="QA-SHARED"]')?.textContent.includes('Pendiente'));
 assert.match(await page.$eval('.cc-contact-card[data-id="QA-CONTACT"]',el=>el.textContent),/Te debe/);
 console.log('PASS: edit a zero-percent shared expense, settle, reopen and filter pending balances.');

 // Realistic family ledger, large figures and long labels at phone/tablet breakpoints.
 const richRows=[{...manual,id_movimiento:'RESP-MANUAL',id_categoria:'EDU',importe:539526,descripcion:'Adoratrices Matrícula del colegio familiar',categoria_nombre:'Educación y gastos familiares compartidos'},
 {...cardMovement,id_movimiento:'RESP-CARD',importe:48466.68,descripcion:'La segunda coo8758204-02/03-000-046 · Seguro del automóvil familiar'},
 {...current[2],id_movimiento:'RESP-INCOME',importe:3040200,descripcion:'Sueldo familiar de referencia'}];
 const richData={...operationData,movimientos:richRows,movimientosHistoricos:richRows,kpis:{ingresos:3040200,egresos:-587992.68,resultado:2452207.32},kpisPorMoneda:{ARS:{ingresos:3040200,egresos:587992.68,resultado:2452207.32}}};
 await page.setViewport({width:1440,height:960});await openNavigation(1440);await click('#nav-btn-dashboard');await page.waitForNetworkIdle();
 await click('#sidebar-collapse-btn');
 await page.$eval('.main-content',el=>el.scrollTop=0);
 await page.evaluate(async data=>{window._appCategorias=[{id_categoria:'EDU',nombre:'Educación y gastos familiares compartidos',tipo_mov:'EGRESO'}];const mod=await App.Modules.dashboard.load();mod._render(data);},richData);
 assert.equal(await page.$('#dash-saving-simulation'),null);
 assert.equal(await page.$('#dashboard-compare-accounts'),null);
 await click('#dash-balance-info');await page.waitForSelector('#modal-dash-balance-detail.modal-open');
 assert.match(await page.$eval('#modal-dash-balance-detail .balance-detail-lines',el=>el.textContent),/Ingresos.*Gastos.*Ahorro/s);
 await click('#modal-dash-balance-detail .modal-cancel');
 await click('#dash-spending-objectives-edit');await page.waitForSelector('#modal-spending-limits.modal-open');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-spending-limits')).opacity==='1' && getComputedStyle(document.querySelector('#modal-spending-limits .modal-content')).transform==='matrix(1, 0, 0, 1, 0, 0)');
 await page.locator('#modal-spending-limits input[data-category="__total__"]').fill('1000000');
 await page.select('#modal-spending-limits .objective-row:has(input[data-category="EDU"]) select','PERCENT');
 await page.locator('#modal-spending-limits input[data-category="EDU"]').fill('25');
 await click('#modal-spending-limits .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-spending-limits').classList.contains('modal-open'));
 await page.waitForSelector('#dash-spending-limits progress');
 assert.equal(await page.$eval('#dash-spending-limits progress',el=>el.max),1000000);
 await page.waitForSelector('[data-objective-category="EDU"] progress');
 assert.equal(await page.$eval('[data-objective-category="EDU"] progress',el=>el.max),760050);
 assert.ok(await page.$eval('[data-objective-category="EDU"] .spending-objective-caption',el=>el.textContent.includes('25%')));
 await click('#dash-spending-objectives-edit');await page.waitForSelector('#modal-spending-limits.modal-open');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#modal-spending-limits')).opacity==='1');
 await page.$eval('#modal-spending-limits input[data-category="EDU"]',el=>{el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await click('#modal-spending-limits .modal-confirm');
 await page.waitForFunction(()=>!document.querySelector('#modal-spending-limits.modal-open') && !document.querySelector('[data-objective-category="EDU"] progress'));
 assert.ok(await page.$eval('#dash-mov-list',el=>el.textContent.includes('Adoratrices')));

 for(const width of [320,360,390,412,600,767,768,820,1024,1440]) {
  await page.setViewport({width,height:900});
  await page.waitForNetworkIdle();
  await page.evaluate(async data=>{const mod=await App.Modules.dashboard.load();mod._render(data);},richData);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#vista-dashboard')).opacity==='1');
  if(width<=767) {
   await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
   assert.ok(await page.$eval('.app-header',el=>el.getBoundingClientRect().height<145),'compact header at '+width);
   await page.waitForFunction(()=>{const b=document.getElementById('mobile-modules'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&!document.body.classList.contains('modal-active');});
   await click('#mobile-modules');await page.waitForFunction(()=>document.getElementById('mobile-modules').getAttribute('aria-expanded')==='true');
   const drawer=await page.$eval('#app-sidebar',el=>({logos:[...el.querySelectorAll('.sidebar-logo-img')].filter(n=>n.getBoundingClientRect().width>0).length,collapse:getComputedStyle(el.querySelector('.sidebar-collapse-btn')).display,close:getComputedStyle(el.querySelector('.sidebar-close')).display,mainInert:document.querySelector('.main-wrapper').inert}));
   assert.equal(drawer.logos,1,'one logo at '+width);assert.equal(drawer.collapse,'none');assert.notEqual(drawer.close,'none');assert.ok(drawer.mainInert);
   await page.waitForFunction(()=>Math.abs(document.getElementById('app-sidebar').getBoundingClientRect().bottom-innerHeight)<2);
   if(width===390)await page.screenshot({path:'.audit.local/responsive-drawer-390.png'});
   await click('#sidebar-close');await page.waitForFunction(()=>document.getElementById('app-sidebar').inert);
   assert.equal(await page.$eval('#mobile-modules',el=>el.getAttribute('aria-expanded')),'false');
   await click('#mobile-modules');await page.keyboard.press('Escape');await page.waitForFunction(()=>document.getElementById('app-sidebar').inert);
   await page.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
  }
  if ([767,768].includes(width)) {
   await click('#dash-ledger-filters');
   assert.equal(await page.$eval('#modal-filtros-vista-dashboard .modal-dialog',el=>Math.round(el.getBoundingClientRect().width)),width===767?767:420);
   await click('#modal-filtros-vista-dashboard .modal-x');
  }
  const result=await page.evaluate(()=>{
   const boxes=nodes=>[...nodes].map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
   const overlap=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
   const cards=boxes(document.querySelectorAll('#dash-kpi-grid > *, .planning-metrics > *'));
   const header=boxes(document.querySelectorAll('.app-header-left,.app-header-actions,.app-header-center'));
   const inputs=boxes(document.querySelectorAll('#dash-widget-movimientos .dh-search-box,#dash-widget-movimientos .ux-filter-trigger'));
   const rows=[...document.querySelectorAll('#dash-mov-list .dh-drill-row')].every(el=>{const cells=boxes(el.querySelectorAll('.dh-col-main,.dh-col-medio,.dh-col-amount'));return cells.every((a,i)=>cells.every((b,j)=>i===j||!overlap(a,b)));});
   const all=[cards,header,inputs].every(group=>group.every((a,i)=>group.every((b,j)=>i===j||!overlap(a,b))));
   const fit=[...document.querySelectorAll('#dash-kpi-grid .finset-kpi-value')].every(el=>el.scrollWidth<=el.clientWidth+1);
   return {all,rows,fit,overflow:document.documentElement.scrollWidth>innerWidth+2 || document.querySelector('.main-content').scrollWidth>document.querySelector('.main-content').clientWidth+2};
  });
  assert.ok(result.all,'cards, header and search controls do not overlap at '+width);assert.ok(result.rows,'row columns at '+width);assert.ok(result.fit,'large KPI fits at '+width);assert.equal(result.overflow,false,'no page overflow at '+width);
  await page.$eval('#dash-widget-movimientos',el=>el.scrollIntoView({block:'start'}));
  await page.screenshot({path:'.audit.local/responsive-ledger-'+width+'.png'});
 }

 // Dedicated handset fixture with six records, enough to exercise the four-row preview.
 const older=['Servicios','Transporte','Salud'].map((category,i)=>({...manual,id_movimiento:'RESP-OLDER-'+i,fecha:'2026-10-01',importe:100*(i+1),descripcion:'Movimiento anterior '+i,categoria_nombre:category}));
 const phoneRows=[...richRows,...older];
 fixtures.getDashboardData={...richData,movimientos:phoneRows,movimientosHistoricos:phoneRows,kpis:{...richData.kpis,egresos:-588592.68,resultado:2451607.32},kpisPorMoneda:{ARS:{ingresos:3040200,egresos:588592.68,resultado:2451607.32},USD:{ingresos:0,egresos:0,resultado:0}}};
 await page.evaluate(()=>localStorage.removeItem('fluxo-summary-first-use:'+App.Auth.user.id));
 const phone=await browser.newPage();
 await phone.setViewport({width:412,height:915,isMobile:true,hasTouch:true,deviceScaleFactor:3});
 phone.on('pageerror',error=>errors.push(error.message));
 await phone.setRequestInterception(true);phone.on('request',request=>{
  const address=request.url();
  if(address.startsWith('https://qa.supabase.co/'))return request.respond({status:200,contentType:'application/json',body:JSON.stringify(user),headers:{'Access-Control-Allow-Origin':'*'}});
  if(!address.startsWith('http://127.0.0.1:')&&!address.startsWith('data:'))return request.abort();
  return request.continue();
 });
 await phone.goto(url,{waitUntil:'networkidle0'});
 await phone.waitForFunction(()=>window.App?.Auth?.user?.id && getComputedStyle(document.querySelector('#login-overlay')).display==='none');
 await phone.waitForSelector('.dash-recent-movements .dash-preview-row');
 assert.equal(await phone.$$eval('.dash-recent-movements .dash-preview-row',nodes=>nodes.length),4);
 assert.equal(await phone.$eval('#dash-ledger-toggle',el=>el.textContent.includes('6 movimientos')),true);
 await phone.waitForSelector('#dash-first-use-guide:not([hidden])');
 assert.equal(await phone.$eval('#dash-btn-nuevo-movimiento',el=>getComputedStyle(el).display),'none');
 assert.equal(await phone.$eval('#dash-widget-modules',el=>el.getBoundingClientRect().height),0);
 await phone.screenshot({path:'.audit.local/stitch-first-use.png'});
 await phone.locator('#dash-guide-ok').click();
 await phone.waitForFunction(()=>document.getElementById('dash-first-use-guide').hidden);
 await phone.locator('#dash-ledger-toggle').click();
 await phone.waitForSelector('#dash-mov-list [data-id="RESP-MANUAL"]');
 assert.equal(await phone.$$eval('#dash-mov-list .dh-drill-row',nodes=>nodes.length),6);
 await phone.locator('#dash-ledger-toggle').click();
 await phone.waitForFunction(()=>document.querySelectorAll('.dash-recent-movements .dash-preview-row').length===4);
 const verifyCategoryBreakdown=async (screen,id,total)=>{
   const visibleRows=()=>screen.$$eval(id+' .category-breakdown-row',rows=>rows.filter(row=>row.getClientRects().length).length);
   const toggle=id+' .category-breakdown-toggle';
   assert.equal(await visibleRows(),4);
   assert.equal(await screen.$$eval(id+' .category-breakdown-strip span',segments=>segments.length),5);
   await screen.locator(toggle).click();
   assert.equal(await visibleRows(),total);
   assert.equal(await screen.$eval(toggle,el=>el.getAttribute('aria-expanded')),'true');
   await screen.screenshot({path:`.audit.local/categories-${id.slice(1)}-${screen.viewport().width}.png`});
   await screen.locator(toggle).click();
   assert.equal(await visibleRows(),4);
 };
 assert.equal(await phone.$('#dash-categories-legend [aria-label="Filtrar: Sueldo"]'),null);
 await verifyCategoryBreakdown(phone,'#dash-categories-legend',5);
 await phone.$eval('.main-content',el=>el.scrollTop=0);
 await phone.screenshot({path:'.audit.local/stitch-summary-mobile.png'});
 await phone.reload({waitUntil:'networkidle0'});
 await phone.waitForSelector('.dash-recent-movements');
 assert.equal(await phone.$eval('#dash-first-use-guide',el=>el.hidden),true,'welcome is not repeated after reload');

 assert.equal(await phone.evaluate(()=>document.documentElement.clientWidth),412,'mobile layout viewport matches CSS width');
 assert.ok(await phone.$eval('.app-header',el=>el.getBoundingClientRect().height<145));
 assert.equal(await phone.$eval('#sidebar-toggle',el=>getComputedStyle(el).display),'none','no second navigation trigger');
 assert.equal(await phone.$eval('#btn-header-gemini',el=>getComputedStyle(el).display),'none');
 assert.equal(await phone.$eval('#mobile-nav',el=>el.lastElementChild.id),'mobile-nav-fluxo-ai');
 await phone.locator('#mobile-nav-fluxo-ai').click();
 await phone.waitForSelector('#gemini-panel.open');
 await phone.locator('#gemini-panel-close').click();
 assert.equal(await phone.evaluate(()=>document.activeElement.id),'mobile-nav-fluxo-ai');
 const verifyMobileFilters=async (trigger,id)=>{
   await phone.locator(trigger).click();
   await phone.waitForFunction(id=>{
     const drawer=document.querySelector(id+'.modal-open');
     if(!drawer)return false;
     const panel=drawer.querySelector('.modal-content').getBoundingClientRect();
     const close=drawer.querySelector('.modal-x').getBoundingClientRect();
     const title=drawer.querySelector('.modal-title').getBoundingClientRect();
     return Math.abs(panel.left)<1 && Math.abs(panel.right-innerWidth)<1 && close.right<=title.left;
   },{},id);
   assert.ok(await phone.$eval(id+' .modal-confirm',el=>el.textContent.startsWith('Aplicar filtros (')));
   await phone.screenshot({path:`.audit.local/mobile-${id.slice(1)}.png`});
   await phone.locator(id+' .modal-x').click();
   await phone.waitForFunction(id=>!document.querySelector(id+'.modal-open'),{},id);
 };
 await verifyMobileFilters('#dash-ledger-filters','#modal-filtros-vista-dashboard');
 assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2 || document.querySelector('.main-content').scrollWidth>document.querySelector('.main-content').clientWidth+2),false);
 const phoneHelp='#dash-kpi-grid .context-help-trigger';
 await phone.waitForSelector(phoneHelp);await phone.tap(phoneHelp);
 await phone.waitForFunction(()=>!document.getElementById('fluxo-context-help').hidden);
 assert.ok(await phone.$eval('#fluxo-context-help',el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1;}));
 await phone.screenshot({path:'.audit.local/help-touch-mobile.png'});
 await phone.tap(phoneHelp);assert.equal(await phone.$eval('#fluxo-context-help',el=>el.hidden),true,'second tap closes help');
 await phone.screenshot({path:'.audit.local/responsive-android-top.png'});
 await phone.$eval('#dash-widget-movimientos',el=>el.scrollIntoView({block:'start'}));
 await phone.screenshot({path:'.audit.local/responsive-android-ledger.png'});
 await phone.locator('#mobile-modules').click();await phone.waitForFunction(()=>Math.abs(document.getElementById('app-sidebar').getBoundingClientRect().bottom-innerHeight)<2);
 await phone.screenshot({path:'.audit.local/responsive-android-drawer.png'});
 await phone.locator('#sidebar-close').click();
 await phone.waitForFunction(()=>document.querySelector('#app-sidebar').inert);
 await phone.locator('#mobile-nav [data-vista="vista-tarjetas"]').click();
 await phone.waitForFunction(()=>document.querySelector('#page-title').textContent==='Tarjetas');
 assert.equal(await phone.$eval('#mobile-nav [data-vista="vista-tarjetas"]',el=>el.getAttribute('aria-current')),'page');
 await phone.waitForNetworkIdle();
 await phone.evaluate(async data=>{
   const today=App.Store.mes;
   const mod=await App.Modules.tarjetas.load();
   mod._render({...data,consumos:data.consumos.map(row=>({...row,fecha:today+row.fecha.slice(7)}))});
 },{...tcData,consumos:longPurchases.slice(0,6).map((row,i)=>({...row,categoria_nombre:['Vivienda','Comida','Salud','Servicios','Transporte','Compras'][i]}))});
 await phone.waitForSelector('.tc-strip-card[aria-pressed="true"] .tc-strip-mobile-name',{visible:true});
 assert.equal(await phone.$eval('#tc-card-strip',el=>getComputedStyle(el).display),'flex');
 assert.ok(await phone.$eval('#tc-card-kpi-tope',el=>el.getBoundingClientRect().height<120));
 assert.ok(await phone.$eval('#tc-mobile-import',el=>el.getBoundingClientRect().height>0));
 assert.equal(await phone.$$eval('#tc-consumos-list .tc-purchase-row',nodes=>nodes.length),4);
 assert.ok(await phone.$eval('#tc-consumos-list',el=>el.scrollHeight<=el.clientHeight+1));
 await phone.screenshot({path:'.audit.local/mobile-tarjetas.png'});
 await phone.locator('#tc-show-purchases').click();
 assert.equal(await phone.$$eval('#tc-consumos-list .tc-purchase-row',nodes=>nodes.length),6);
 await verifyMobileFilters('#tc-purchase-filters','#modal-filtros-vista-tarjetas');
 await phone.locator('#tc-purchase-filters').click();
 await phone.locator('#modal-filtros-vista-tarjetas label:has([name="category"][value="Vivienda"])').click();
 await phone.locator('#modal-filtros-vista-tarjetas label:has([name="category"][value="Comida"])').click();
 assert.match(await phone.$eval('#modal-filtros-vista-tarjetas .modal-confirm',el=>el.textContent),/2 consumos/);
 await phone.locator('#modal-filtros-vista-tarjetas .modal-x').click();
 await verifyCategoryBreakdown(phone,'#tc-categories-legend',6);
 await phone.locator('#mobile-modules').click();
 await phone.waitForFunction(()=>!document.querySelector('#app-sidebar').inert);
 await phone.locator('#sidebar-close').click();
 await phone.close();
 await page.setViewport({width:1440,height:960});
 await page.evaluate(async data=>{const mod=await App.Modules.dashboard.load();mod._render(data);},fixtures.getDashboardData);
 await verifyCategoryBreakdown(page,'#dash-categories-legend',5);
 await page.setViewport({width:390,height:844});await page.waitForNetworkIdle();
 await page.evaluate(()=>window.toggleAppTheme());
 assert.equal(await page.$eval('html',el=>el.dataset.theme),'dark');
 await click('#mobile-modules');await page.waitForFunction(()=>document.getElementById('mobile-modules').getAttribute('aria-expanded')==='true');
 const darkLogos=await page.$eval('#app-sidebar',el=>[...el.querySelectorAll('.sidebar-logo-img')].filter(n=>n.getBoundingClientRect().width>0).map(n=>n.className));
 assert.equal(darkLogos.length,1);assert.ok(darkLogos[0].includes('logo-dark'));
 await click('#sidebar-close');
 assert.deepEqual(errors,[]);
 console.log('PASS: login, salary-only simulator, independent optional savings and expense goals, seven modules, five responsive views, shared analytics layout and typography, aligned totals and bounded ledger scrolling; account module gating, card selection, crossed chart filters, grouped Resumen, badges, row details and payment toggles, five mobile forms, currency percentages, theme and CSP (mocked API).');
}catch(error){console.log({confirmationRequests});if(browser){const pages=await browser.pages();console.log(await pages.at(-1).evaluate(()=>({toasts:[...document.querySelectorAll('.toast')].map(e=>e.textContent),inputs:[...document.querySelectorAll('#modal-confirm-planned-expense input, #modal-confirm-planned-expense select')].map(e=>({name:e.name,value:e.value,valid:e.checkValidity(),validation:e.validationMessage}))})));console.log(await pages.at(-1).evaluate(()=>[...document.querySelectorAll('.vista-container.active *')].filter(el=>el.scrollWidth>el.clientWidth+3&&el.getBoundingClientRect().width>0).map(el=>({tag:el.tagName,id:el.id,classes:el.className,width:el.clientWidth,scroll:el.scrollWidth})).slice(0,20)));await pages.at(-1).screenshot({path:'.audit.local/ux-failure.png'});}throw error;}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
