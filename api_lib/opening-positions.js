import crypto from 'node:crypto';
import { civilDate, holdings, todayArgentina } from '../shared/finance.js';
import { inputError } from './validation.js';
import { readAll } from './read-all.js';

export const OPENING_KIND = 'POSICION_INICIAL';
export const OPENING_ID = /^INI_[a-f0-9-]{36}$/i;
const STORE = 'investment_opening_positions';

export async function readOpeningPositions(db, account, owner) {
  const {data, error}=await db.from('perfiles_usuario').select('preferencias').eq('id',owner).maybeSingle();
  if(error) throw error;
  const preferences=data?.preferencias || {};
  const records=preferences[STORE];
  return {preferences, positions:Array.isArray(records?.[account]) ? records[account] : []};
}

async function persist(db, account, owner, preferences, positions) {
  const {error}=await db.from('perfiles_usuario').upsert({
    id:owner, preferencias:{...preferences,[STORE]:{...preferences[STORE],[account]:positions}},updated_at:new Date().toISOString()
  },{onConflict:'id'});
  if(error) throw error;
}

export function investmentOperations(db, account, owner) {
  return readAll(()=>db.from('inversiones_movimientos').select('*').eq('id_cuenta_principal',account)
    .eq('user_id',owner).order('fecha').order('created_at').order('id_inversion_mov'));
}

function amount(value, label, optional=false) {
  if(optional && (value===null || value===undefined || value==='')) return null;
  const n=Number(value);
  if(!['string','number'].includes(typeof value) || !Number.isFinite(n) || n<=0 || n>1e12) throw inputError(label+' inválido.');
  return n;
}

export function validateOpening(data) {
  const ticker=typeof data.ticker==='string' ? data.ticker.trim().toUpperCase() : '';
  const broker=typeof data.broker==='string' ? data.broker.trim().replace(/\s+/g,' ') : '';
  if(!/^[A-Z0-9][A-Z0-9.\-]{0,23}$/.test(ticker)) throw inputError('Ticker inválido.');
  if(!broker || broker.length>60) throw inputError('Ingresá el nombre del bróker (hasta 60 caracteres).');
  if(!['USD','ARS'].includes(data.moneda)) throw inputError('Moneda inválida.');
  const fecha=civilDate(data.fecha);
  if(fecha>todayArgentina()) throw inputError('La fecha de corte no puede estar en el futuro.');
  const cost=amount(data.costoHistorico,'Costo histórico',true);
  const fx=data.moneda==='USD' && cost!==null ? amount(data.tipoCambioHistorico,'Tipo de cambio histórico',true) : null;
  return {
    id_inversion_mov:'INI_'+crypto.randomUUID(),created_at:new Date().toISOString(),
    ticker,broker,fecha,moneda:data.moneda,tipo_operacion:OPENING_KIND,
    cantidad_nominales:amount(data.cantidad,'Número de unidades'),
    valor_referencia:amount(data.valorReferencia,'Valor de referencia'),
    costo_historico:cost,tipo_cambio_historico:fx,
    importe_total_ars:cost!==null && (data.moneda==='ARS'||fx!==null) ? cost*(fx||1) : null,
  };
}

const sameAsset=(a,b)=>a.ticker===b.ticker && (a.moneda||'ARS')===(b.moneda||'ARS');
const sameBroker=(a,b)=>a.broker.toLowerCase()===b.broker.toLowerCase();

export function validateInvestmentChronology(positions, operations) {
  if(positions.some(p=>operations.some(op=>sameAsset(op,p) && op.tipo_operacion==='COMPRA' && String(op.fecha).slice(0,10)<=p.fecha))) {
    throw inputError('Ya hay una compra de ese ticker en esa moneda antes o en la fecha de corte. Revisala para no duplicar la tenencia.');
  }
  try { holdings([...positions,...operations]); }
  catch(e) { throw inputError(e.message); }
}

export async function saveOpeningPosition(db, account, owner, data) {
  const row=validateOpening(data);
  const {preferences,positions}=await readOpeningPositions(db,account,owner);
  const existing=data.id ? positions.find(p=>p.id_inversion_mov===data.id) : null;
  if(data.id && !existing) throw inputError('No se encontró la posición inicial en esta cuenta.',404);
  if(existing) {
    row.id_inversion_mov=existing.id_inversion_mov;
    row.created_at=existing.created_at;
  }
  const rest=positions.filter(p=>p.id_inversion_mov!==row.id_inversion_mov);
  if(rest.some(p=>sameAsset(p,row) && sameBroker(p,row))) throw inputError('Ya existe una posición inicial para este bróker, ticker y moneda.',409);
  if(rest.length>=200) throw inputError('Hay demasiadas posiciones iniciales en esta cuenta.');
  const next=[...rest,row];
  validateInvestmentChronology(next,await investmentOperations(db,account,owner));
  await persist(db,account,owner,preferences,next);
  return row.id_inversion_mov;
}

export async function deleteOpeningPosition(db, account, owner, id) {
  const {preferences,positions}=await readOpeningPositions(db,account,owner);
  const rest=positions.filter(p=>p.id_inversion_mov!==id);
  if(rest.length===positions.length) throw inputError('No se encontró la posición inicial en esta cuenta.',404);
  validateInvestmentChronology(rest,await investmentOperations(db,account,owner));
  await persist(db,account,owner,preferences,rest);
}
