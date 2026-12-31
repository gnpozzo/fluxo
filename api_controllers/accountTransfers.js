import { getSupabaseClient } from '../api_lib/supabase.js';
import { inputError } from '../api_lib/validation.js';
import { cleanAccountTransfer } from '../shared/account-transfers.js';
import { transferPreview } from '../api_lib/account-transfers.js';
import crypto from 'node:crypto';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req,res) {
  if (transferPreview()) throw inputError('Las transferencias de testing no modifican la base de producción.', 403);
  const db=getSupabaseClient(req),userId=req.user.id;
  const payload=req.body?.args?.[0] || (Array.isArray(req.body)?req.body[0]:req.body) || {};
  const endpoint=req.query.endpoint;
  let existing;
  if (endpoint!=='createAccountTransfer') {
    if (!uuid.test(payload.id||'')) throw inputError('Transferencia inválida.');
    const {data,error}=await db.from('account_transfers').select('*').eq('user_id',userId).eq('id',payload.id).maybeSingle();
    if(error)throw error;
    if(!data)throw inputError('No se encontró la transferencia.',404);
    existing=data;
  }
  if (endpoint==='deleteAccountTransfer') {
    const {error}=await db.from('account_transfers').delete().eq('user_id',userId).eq('id',existing.id);
    if(error)throw error;
    return res.status(200).json({success:true});
  }
  const fields=cleanAccountTransfer(payload);
  const {data:accounts,error:accountError}=await db.from('cuentas_principales').select('id_cuenta_principal').eq('user_id',userId).eq('activa',true).in('id_cuenta_principal',[fields.origen,fields.destino]);
  if(accountError)throw accountError;
  if(accounts?.length!==2)throw inputError('Las dos cuentas deben estar activas y pertenecerte.',403);
  const id=existing?.id || crypto.randomUUID();
  const query=existing?db.from('account_transfers').update(fields).eq('id',id).eq('user_id',userId):db.from('account_transfers').insert({id,user_id:userId,...fields});
  const {data,error}=await query.select().single();
  if(error)throw error;
  return res.status(200).json({success:true,data});
}
