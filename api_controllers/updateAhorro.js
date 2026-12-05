import { CASH_ROUTES } from '../shared/financial-model.js';
import { inputError } from '../api_lib/validation.js';
import { readAll } from '../api_lib/read-all.js';
import { getSupabaseClient } from '../api_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    const supabase = getSupabaseClient(req);
    const bodyArgs = Array.isArray(req.body?.args) ? req.body.args : (Array.isArray(req.body) ? req.body : null);
    let request = null;
    let rawId = null;

    if (bodyArgs) {
      if (bodyArgs[1] && typeof bodyArgs[1] === 'object') {
        request = bodyArgs[1];
        rawId = typeof bodyArgs[0] === 'string' ? bodyArgs[0] : null;
      } else if (bodyArgs[0] && typeof bodyArgs[0] === 'object') {
        request = bodyArgs[0];
      } else {
        request = {};
        rawId = typeof bodyArgs[0] === 'string' ? bodyArgs[0] : null;
      }
    } else if (req.body && typeof req.body === 'object') {
      request = req.body;
    } else {
      request = {};
    }
    
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    const id_ahorro = request.id_ahorro || request.original?.id || rawId;
    const data = (request.data && Object.keys(request.data).length > 0) ? request.data : request;
    const tipo_transfer = (data.tipo_transfer || data.tipo || 'DEPOSITO').toUpperCase();
    const { fecha, idSubcuenta, descripcion } = data;
    const moneda = data.moneda || 'ARS';
    const importe = Number(data.importe);
    if (!['DEPOSITO','RETIRO'].includes(tipo_transfer)) throw inputError('Tipo de ahorro inválido.');
    const {data:existing,error:lookup} = await supabase.from('movimientos').select('id_cuenta_principal,medio_pago').eq('id_transfer_ahorro',id_ahorro).eq('user_id',userId).maybeSingle();
    if (lookup) throw lookup;
    if (!existing) throw inputError('No se encontró el movimiento de ahorro.',404);
    const viaBroker = typeof data.viaBroker === 'boolean' ? data.viaBroker : existing.medio_pago === CASH_ROUTES.SAVINGS_BROKER;
    if (viaBroker && !idSubcuenta) throw inputError('Elegí la alcancía de la transferencia.');
    if (idSubcuenta) {
      const {data:sub,error} = await supabase.from('ahorro_subcuentas').select('id_subcuenta,moneda').eq('id_subcuenta',idSubcuenta).eq('user_id',userId).eq('id_cuenta_principal',existing.id_cuenta_principal).maybeSingle();
      if (error) throw error;
      if (!sub || sub.moneda !== moneda) throw inputError('Alcancía o moneda no disponible.',403);
    }
    if (viaBroker && tipo_transfer === 'RETIRO') {
      const entries = await readAll(()=>supabase.from('ahorros').select('id_ahorro,importe,tipo_transfer').eq('user_id',userId).eq('id_subcuenta',idSubcuenta).eq('moneda',moneda).neq('id_ahorro',id_ahorro).lte('fecha',fecha).order('fecha').order('id_ahorro'));
      const saved = entries.reduce((n,entry)=>n+(entry.tipo_transfer==='DEPOSITO'?1:-1)*Number(entry.importe),0);
      if (importe > saved + 0.000001) throw inputError('El importe supera el saldo de la alcancía para esa fecha.');
    }
    
    let importePrincipal = importe;
    let desc_principal = `${tipo_transfer} de Ahorro (${moneda}) - ${descripcion || ''}`;
    
    const tipo_mov_principal = (tipo_transfer === 'DEPOSITO') ? 'EGRESO' : 'INGRESO';
    
    // Update ahorros (scoped to user_id) with fallback if id_subcuenta does not exist
    const updateAhorroFields = {
      fecha: fecha,
      tipo_transfer: tipo_transfer,
      moneda: moneda,
      importe: importe,
      descripcion: descripcion
    };
    if (idSubcuenta) updateAhorroFields.id_subcuenta = idSubcuenta;

    let ahResult = await supabase.from('ahorros').update(updateAhorroFields).eq('id_ahorro', id_ahorro).eq('user_id', userId);
    if (ahResult.error && ahResult.error.message && ahResult.error.message.includes('id_subcuenta')) {
      delete updateAhorroFields.id_subcuenta;
      ahResult = await supabase.from('ahorros').update(updateAhorroFields).eq('id_ahorro', id_ahorro).eq('user_id', userId);
    }
    if (ahResult.error) throw ahResult.error;
    
    // Update movimientos (scoped to user_id)
    const movResult = await supabase.from('movimientos').update({
      fecha: fecha,
      tipo_mov: tipo_mov_principal,
      descripcion: desc_principal,
      importe: importePrincipal,
      moneda,
      medio_pago: viaBroker ? CASH_ROUTES.SAVINGS_BROKER : 'Transferencia'
    }).eq('id_transfer_ahorro', id_ahorro).eq('user_id', userId);
    if (movResult.error) throw movResult.error;
    
    return res.status(200).json({ success: true, data: { id_ahorro: id_ahorro } });
  } catch (err) {
    console.error('[API -> updateAhorro]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
