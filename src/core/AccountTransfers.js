import { cleanAccountTransfer, transferRows } from '../../shared/account-transfers.js';
import { money, todayArgentina } from '../../shared/finance.js';

let transferModal, deleteModal;
const key=()=> 'fluxo-testing-transfers:'+App.Auth.user?.id;
const getTesting=()=>JSON.parse(sessionStorage.getItem(key())||'[]');
function setTesting(transfers){sessionStorage.setItem(key(),JSON.stringify(transfers));}

function applyTransfers(kpis={},rows=[]) {
  const received=rows.filter(r=>r.tipo_mov==='INGRESO').reduce((n,r)=>n+r.importe,0);
  const sent=rows.filter(r=>r.tipo_mov==='EGRESO').reduce((n,r)=>n+r.importe,0);
  const delta=money(received-sent);
  return {...kpis,transferenciasEntrantes:money((kpis.transferenciasEntrantes||0)+received),
    transferenciasSalientes:money((kpis.transferenciasSalientes||0)+sent),
    resultado:money((kpis.resultado||0)+delta),disponible:money((kpis.disponible??kpis.resultado??0)+delta),
    ...(kpis.balance!==undefined?{balance:money(kpis.balance+delta)}:{})};
}

// ONLY the preview deployment returns testing mode; no demo transfer reaches the shared database.
// Session data is scoped to the signed-in user and browser tab.
export function includeTestingTransfers(data) {
  if(data.accountTransferMode!=='testing')return data;
  const rows=transferRows(getTesting(),App.Store.cuentas).filter(r=>r.id_cuenta_principal===App.Store.cuenta);
  const current=rows.filter(r=>r.fecha.slice(0,7)===App.Store.mes);
  const kpisPorMoneda={},evolucionPorMoneda={};
  for(const moneda of ['ARS','USD']){
    const matching=rows.filter(r=>r.moneda===moneda);
    kpisPorMoneda[moneda]=applyTransfers(data.kpisPorMoneda?.[moneda]||{},current.filter(r=>r.moneda===moneda));
    evolucionPorMoneda[moneda]=(data.evolucionPorMoneda?.[moneda]||[]).map(k=>applyTransfers(k,matching.filter(r=>r.fecha.slice(0,7)===k.mes)));
  }
  return {...data,kpisPorMoneda,evolucionPorMoneda,kpis:kpisPorMoneda.ARS,
    movimientos:[...(data.movimientos||[]),...current],movimientosHistoricos:[...(data.movimientosHistoricos||[]),...rows]};
}

function refresh(){App.API.invalidatePattern('getDashboardData');App.API.invalidatePattern('getFinancialPlan');App.Events.emit('data:changed');}
export function openAccountTransfer(mode, existing=null) {
  const accounts=App.Store.cuentas.filter(a=>a.activa!==false);
  if(accounts.length<2)return App.Toast.error('Necesitás al menos dos cuentas activas.');
  const editing=!!existing, context={cuenta:App.Store.cuenta,mes:App.Store.mes,user:App.Auth.user?.id};
  const currency=existing?.moneda||App.Store.globalCurrency||'ARS', today=todayArgentina();
  const esc=App.Utils.escapeHtml;
  const options=selected=>accounts.map(a=>`<option value="${esc(a.id_cuenta_principal)}" ${selected===a.id_cuenta_principal?'selected':''}>${esc(a.nombre)}</option>`).join('');
  const origin=existing?.origen||context.cuenta,destination=existing?.destino||accounts.find(a=>a.id_cuenta_principal!==origin)?.id_cuenta_principal;
  transferModal ||= new App.Modal('modal-account-transfer');
  transferModal.open({titulo:editing?'Editar transferencia':'Transferir entre cuentas',size:'sm',confirmLabel:editing?'Guardar cambios':'Registrar transferencia',
    body:`<form class="account-transfer-form">
      ${mode==='testing'?'<p class="account-transfer-test">Testing: estos registros son de prueba y quedan solo en esta pestaña.</p>':''}
      <label>Desde<select class="input" name="origen" required>${options(origin)}</select></label>
      <label>Hacia<select class="input" name="destino" required>${options(destination)}</select></label>
      <div class="account-transfer-amount"><label>Importe<input type="number" class="input" name="importe" min="0.01" step="0.01" inputmode="decimal" required value="${existing?Number(existing.importe):''}"></label><label>Moneda<select class="input" name="moneda"><option ${currency==='ARS'?'selected':''}>ARS</option><option ${currency==='USD'?'selected':''}>USD</option></select></label></div>
      <label>Fecha<input type="date" class="input" name="fecha" required value="${existing?.fecha||(today.startsWith(context.mes)?today:context.mes+'-01')}"></label>
      <label>Concepto (opcional)<input class="input" name="descripcion" maxlength="160" value="${esc(existing?.descripcion||'')}" placeholder="Ej.: cubrir gastos del hogar"></label>
      <p class="planning-note">Resta de una cuenta y suma a la otra. No es ingreso ni gasto y no mueve dinero en el banco.</p>
      ${editing?'<button type="button" class="btn btn-outline btn-sm account-transfer-delete">Eliminar transferencia</button>':''}
    </form>`,
    onConfirm:async()=>{
      if(context.user!==App.Auth.user?.id||context.cuenta!==App.Store.cuenta||context.mes!==App.Store.mes)throw new Error('Cambió la cuenta o el mes. Abrí el formulario de nuevo.');
      const form=transferModal.getForm();if(!form.reportValidity())throw new Error('Completá los campos obligatorios.');
      const input=cleanAccountTransfer(Object.fromEntries(new FormData(form)));
      if(input.fecha.slice(0,7)!==context.mes)throw new Error('Elegí una fecha del mes seleccionado.');
      if(mode==='testing'){
        const current=getTesting(),id=existing?.id||crypto.randomUUID();
        setTesting([...current.filter(t=>t.id!==id),{id,...input}]);
      }else{
        await App.API.fetch('/api/'+(editing?'update':'create')+'AccountTransfer',{body:{...input,...(editing?{id:existing.id}:{})}});
      }
      transferModal.close();refresh();App.Toast.success(editing?'Transferencia actualizada':'Transferencia registrada');
    }
  });
  const form=transferModal.getForm();
  form.querySelector('[name=origen]').addEventListener('change',()=>{if(form.elements.destino.value===form.elements.origen.value)form.elements.destino.value=accounts.find(a=>a.id_cuenta_principal!==form.elements.origen.value).id_cuenta_principal;});
  form.querySelector('.account-transfer-delete')?.addEventListener('click',()=>{
    transferModal.close();
    deleteModal ||= new App.Modal('modal-delete-account-transfer');
    deleteModal.open({titulo:'Eliminar transferencia',body:'<p>Se quitará el registro de ambas cuentas y se recalculará el disponible. No se realiza ninguna operación bancaria.</p>',
      confirmLabel:'Eliminar',danger:true,size:'sm',onConfirm:async()=>{
        if(context.user!==App.Auth.user?.id)throw new Error('Cambió la sesión.');
        if(mode==='testing')setTesting(getTesting().filter(t=>t.id!==existing.id));
        else await App.API.fetch('/api/deleteAccountTransfer',{body:{id:existing.id}});
        deleteModal.close();refresh();App.Toast.success('Transferencia eliminada');
      }});
  });
}
