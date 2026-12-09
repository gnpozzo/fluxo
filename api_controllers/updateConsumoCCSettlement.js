import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import { getCcSettlements } from '../api_lib/cc-settlements.js';
import { sharedBalance, todayArgentina } from '../shared/finance.js';
import { inputError } from '../api_lib/validation.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'No autenticado.' });
  const db = getSupabaseClient(req);
  const { idCuenta, id, saldado } = req.body?.args?.[0] ?? (Array.isArray(req.body) ? req.body[0] : req.body) ?? {};
  if (typeof idCuenta !== 'string' || !idCuenta.trim() || typeof id !== 'string' ||
      !/^[\w-]{1,160}$/.test(id) || typeof saldado !== 'boolean') {
    throw inputError('Seleccioná un gasto compartido y su nuevo estado.');
  }
  const cuenta = await resolveUserCuenta(db, idCuenta, userId);
  if (!cuenta) throw inputError('La cuenta no pertenece al usuario.', 403);
  const { data: gasto, error } = await db.from('cc_consumos')
    .select('id_cc_consumo,importe,pagador,porcentaje_imputado')
    .eq('user_id', userId).eq('id_cuenta_principal', cuenta).eq('id_cc_consumo', id).maybeSingle();
  if (error) throw error;
  if (!gasto) throw inputError('No se encontró el gasto en esta cuenta.', 404);
  if (saldado && !sharedBalance(gasto.importe, gasto.porcentaje_imputado, gasto.pagador).balance) {
    throw inputError('Este gasto no tiene un importe para saldar.');
  }
  const { preferences, settlements } = await getCcSettlements(db, userId);
  const current = Object.hasOwn(settlements, id) ? settlements[id] : null;
  if (saldado === Boolean(current)) {
    return res.status(200).json({ success: true, saldado, fecha_saldado: current });
  }
  const updated = { ...settlements };
  const date = saldado ? todayArgentina() : null;
  if (saldado) updated[id] = date;
  else delete updated[id];
  const result = await db.from('perfiles_usuario').upsert({
    id: userId, preferencias: { ...preferences, cc_settlements: updated }, updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (result.error) throw result.error;
  return res.status(200).json({ success: true, saldado, fecha_saldado: date });
}
