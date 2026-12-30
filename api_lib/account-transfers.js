import { readAll } from './read-all.js';
import { transferRows } from '../shared/account-transfers.js';

export const transferPreview = () => process.env.VERCEL_ENV === 'preview';
export async function readAccountTransferRows(db,userId,start,end,accountIds) {
  // Preview shares production Supabase. It must not read or write actual transfers.
  if (transferPreview()) return [];
  let transfers;
  try { transfers=await readAll(()=>db.from('account_transfers').select('*').eq('user_id',userId).gte('fecha',start).lte('fecha',end).order('fecha').order('id')); }
  catch(error) {
    // A premature deployment must not break the existing dashboard; disable writes
    // only for a missing table. All other errors remain visible.
    if(['42P01','PGRST205'].includes(error.code))return Object.assign([], {unavailable:true});
    throw error;
  }
  if (!transfers.length) return [];
  const names=await readAll(()=>db.from('cuentas_principales').select('id_cuenta_principal,nombre').eq('user_id',userId).order('id_cuenta_principal'));
  return transferRows(transfers,names).filter(r=>accountIds.includes(r.id_cuenta_principal));
}
