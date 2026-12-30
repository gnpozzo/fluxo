import { civilDate, money } from './finance.js';
export const ACCOUNT_TRANSFER_KIND = 'ACCOUNT_TRANSFER';

export function cleanAccountTransfer(input = {}) {
  const { origen, destino, fecha, moneda, importe, descripcion = '' } = input;
  if (typeof origen !== 'string' || !origen || typeof destino !== 'string' || !destino || origen === destino)
    throw Object.assign(new Error('Elegí dos cuentas distintas.'), { status: 400 });
  if (!['ARS','USD'].includes(moneda)) throw Object.assign(new Error('Moneda inválida.'), { status: 400 });
  const amount = Number(importe);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12 || money(amount) !== amount)
    throw Object.assign(new Error('Ingresá un importe positivo de hasta dos decimales.'), {status:400});
  if(typeof fecha!=='string'||fecha.length!==10)throw Object.assign(new Error('Fecha inválida.'),{status:400});
  return {origen,destino,fecha:civilDate(fecha),moneda,importe:amount,descripcion:String(descripcion).trim().slice(0,160)};
}

// One stored transfer becomes two opposite *views*, never two independent writes.
export function transferRows(transfers = [], accounts = []) {
  const names = new Map(accounts.map(a=>[a.id_cuenta_principal,a.nombre]));
  return transfers.flatMap(t => ['origen','destino'].map(side=>{
    const outgoing = side==='origen';
    return {id_movimiento:'CT_'+t.id+'_'+side,id_cuenta_principal:t[side],
      tipo_mov:outgoing?'EGRESO':'INGRESO', fecha:t.fecha, moneda:t.moneda, importe:Number(t.importe),
      descripcion:(names.get(t.origen)||'Cuenta de origen')+' → '+(names.get(t.destino)||'Cuenta de destino')+(t.descripcion?' · '+t.descripcion:''),
      categoria_nombre:'Transferencias entre cuentas', medio_pago:'Entre cuentas', financial_kind:ACCOUNT_TRANSFER_KIND,
      account_transfer_id:t.id, account_transfer:t, pagado:true};
  }));
}
