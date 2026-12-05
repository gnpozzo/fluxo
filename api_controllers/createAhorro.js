import { CASH_ROUTES } from '../shared/financial-model.js';
import { inputError } from '../api_lib/validation.js';
import { readAll } from '../api_lib/read-all.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import crypto from 'crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    const supabase = getSupabaseClient(req);
    let ahorroData = req.body;
    if (Array.isArray(ahorroData)) {
      ahorroData = ahorroData[0];
    } else if (ahorroData && Array.isArray(ahorroData.args)) {
      ahorroData = ahorroData.args[0];
    } else if (typeof ahorroData === 'string') {
      try {
        const parsed = JSON.parse(ahorroData);
        ahorroData = Array.isArray(parsed) ? parsed[0] : (parsed.args ? parsed.args[0] : parsed);
      } catch (e) {}
    }
    ahorroData = ahorroData || {};
    
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    const tipo_transfer = (ahorroData.tipo_transfer || ahorroData.tipo || 'DEPOSITO').toUpperCase();
    const { fecha, idSubcuenta, descripcion } = ahorroData;
    const moneda = ahorroData.moneda || 'ARS';
    const importe = Number(ahorroData.importe);
    
    const idCuenta = await resolveUserCuenta(supabase, ahorroData.idCuenta, userId);
    if (!idCuenta) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: La cuenta no pertenece al usuario autenticado.' });
    }

    const viaBroker = ahorroData.viaBroker === true;
    if (!['DEPOSITO','RETIRO'].includes(tipo_transfer)) throw inputError('Tipo de ahorro inválido.');
    if (viaBroker && !idSubcuenta) throw inputError('Elegí la alcancía de la transferencia.');
    if (idSubcuenta) {
      const {data:sub,error} = await supabase.from('ahorro_subcuentas').select('id_subcuenta,moneda').eq('id_subcuenta',idSubcuenta).eq('user_id',userId).eq('id_cuenta_principal',idCuenta).maybeSingle();
      if (error) throw error;
      if (!sub || sub.moneda !== moneda) throw inputError('Alcancía o moneda no disponible.',403);
    }
    if (viaBroker && tipo_transfer === 'RETIRO') {
      const entries = await readAll(()=>supabase.from('ahorros').select('id_ahorro,importe,tipo_transfer').eq('user_id',userId).eq('id_subcuenta',idSubcuenta).eq('moneda',moneda).lte('fecha',fecha).order('fecha').order('id_ahorro'));
      const saved = entries.reduce((n,entry)=>n+(entry.tipo_transfer==='DEPOSITO'?1:-1)*Number(entry.importe),0);
      if (importe > saved + 0.000001) throw inputError('El importe supera el saldo de la alcancía para esa fecha.');
    }
    const ID_CATEGORIA_AHORRO = 'CAT_AHORRO';
    let importePrincipal = importe;
    let desc_principal = `${tipo_transfer} de Ahorro (${moneda}) - ${descripcion || ''}`;
    
    const tipo_mov_principal = (tipo_transfer === 'DEPOSITO') ? 'EGRESO' : 'INGRESO';
    const idAhorro = 'AHO_' + crypto.randomUUID();
    const idMovimiento = crypto.randomUUID();
    
    // Insert into movimientos first
    const movResult = await supabase.from('movimientos').insert({
      id_movimiento: idMovimiento,
      id_cuenta_principal: idCuenta,
      user_id: userId,
      fecha: fecha,
      id_categoria: ID_CATEGORIA_AHORRO,
      tipo_mov: tipo_mov_principal,
      descripcion: desc_principal,
      importe: importePrincipal,
      moneda,
      medio_pago: viaBroker ? CASH_ROUTES.SAVINGS_BROKER : 'Transferencia',
      id_transfer_ahorro: idAhorro
    });
    if (movResult.error) throw movResult.error;
    
    // Insert into ahorros with fallback if id_subcuenta column does not exist in schema cache
    const ahorroRow = {
      id_ahorro: idAhorro,
      user_id: userId,
      id_movimiento_origen: idMovimiento,
      fecha: fecha,
      tipo_transfer: tipo_transfer,
      moneda: moneda,
      importe: importe,
      descripcion: descripcion
    };
    if (idSubcuenta) ahorroRow.id_subcuenta = idSubcuenta;

    let ahResult = await supabase.from('ahorros').insert(ahorroRow);
    if (ahResult.error && ahResult.error.message && ahResult.error.message.includes('id_subcuenta')) {
      delete ahorroRow.id_subcuenta;
      ahResult = await supabase.from('ahorros').insert(ahorroRow);
    }
    if (ahResult.error) throw ahResult.error;
    
    return res.status(200).json({ success: true, data: { id_ahorro: idAhorro } });
  } catch (err) {
    console.error('[API -> createAhorro]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
