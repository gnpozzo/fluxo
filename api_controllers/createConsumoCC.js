import { addMonthsSafe, sharedBalance } from '../shared/finance.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import crypto from 'crypto';
import { setCcCashHolds } from '../api_lib/cc-cash-holds.js';
import { inputError } from '../api_lib/validation.js';



export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    const supabase = getSupabaseClient(req);
    let consumo = req.body;
    if (Array.isArray(consumo)) {
      consumo = consumo[0];
    } else if (consumo && Array.isArray(consumo.args)) {
      consumo = consumo.args[0];
    } else if (typeof consumo === 'string') {
      try {
        const parsed = JSON.parse(consumo);
        consumo = Array.isArray(parsed) ? parsed[0] : (parsed.args ? parsed.args[0] : parsed);
      } catch (e) {}
    }
    consumo = consumo || {};

    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    if (consumo.idCuenta) {
      const resolved = await resolveUserCuenta(supabase, consumo.idCuenta, userId);
      if (!resolved) return res.status(403).json({ success: false, error: 'Acceso denegado: La cuenta no pertenece al usuario autenticado.' });
      consumo.idCuenta = resolved;
    }

    const tipo = consumo.tipo || (consumo.tipoConsumo === 'COMUN' ? 'SIMPLE' : (consumo.tipoConsumo || 'SIMPLE'));
    const porcentajeImputado = (consumo.porcentajeImputado !== undefined && consumo.porcentajeImputado !== null)
      ? consumo.porcentajeImputado
      : (consumo.usaPorcentaje ? consumo.porcentajeYo : 50);
    
    if (consumo.descuentaNeto !== undefined && typeof consumo.descuentaNeto !== 'boolean') {
      throw inputError('La opción de descontar del neto debe ser sí o no.');
    }
    if (consumo.descuentaNeto && sharedBalance(consumo.importe, porcentajeImputado, consumo.pagador).balance <= 0) {
      throw inputError('Solo se descuenta del neto un reintegro a cobrar.');
    }
    const ccItems = [];
    const fechaBase = new Date(consumo.fecha + 'T12:00:00Z');
    const recurGroupId = (tipo !== 'SIMPLE') ? 'CC_REC_' + crypto.randomUUID() : null;

    if (tipo === 'SIMPLE') {
      const fechaISO = fechaBase.toISOString().split('T')[0];
      ccItems.push({
        id_cc_consumo: crypto.randomUUID(),
        id_cuenta_principal: consumo.idCuenta,
        user_id: userId,
        id_categoria: consumo.idCategoria,
        id_usuario: consumo.idUsuario || null,
        fecha: fechaISO,
        descripcion: consumo.descripcion,
        importe: consumo.importe,
        pagador: consumo.pagador,
        porcentaje_imputado: porcentajeImputado
      });
    } else if (tipo === 'CUOTAS') {
      const cuotasARegistrar = (consumo.cuotaTotal - consumo.cuotaActual) + 1;
      if (cuotasARegistrar < 1) throw new Error('La cuota actual no puede ser mayor al total.');
      for (let i = 0; i < cuotasARegistrar; i++) {
        const fechaISO = addMonthsSafe(fechaBase, i).toISOString().split('T')[0];
        ccItems.push({
          id_cc_consumo: crypto.randomUUID(),
          id_cuenta_principal: consumo.idCuenta,
          user_id: userId,
          id_categoria: consumo.idCategoria,
          id_usuario: consumo.idUsuario || null,
          fecha: fechaISO,
          descripcion: consumo.descripcion,
          importe: consumo.importe,
          pagador: consumo.pagador,
          porcentaje_imputado: porcentajeImputado,
          recur_group_id: recurGroupId,
          nro_cuota: consumo.cuotaActual + i,
          total_cuotas: consumo.cuotaTotal
        });
      }
    } else if (tipo === 'RECURRENTE') {
      if (consumo.periodos < 1) throw new Error('El número de períodos debe ser al menos 1.');
      for (let i = 0; i < consumo.periodos; i++) {
        const fechaISO = addMonthsSafe(fechaBase, i).toISOString().split('T')[0];
        ccItems.push({
          id_cc_consumo: crypto.randomUUID(),
          id_cuenta_principal: consumo.idCuenta,
          user_id: userId,
          id_categoria: consumo.idCategoria,
          id_usuario: consumo.idUsuario || null,
          fecha: fechaISO,
          descripcion: consumo.descripcion,
          importe: consumo.importe,
          pagador: consumo.pagador,
          porcentaje_imputado: porcentajeImputado,
          recur_group_id: recurGroupId
        });
      }
    } else {
      throw new Error('Tipo de consumo CC no reconocido: ' + tipo);
    }

    if (ccItems.length === 0) throw new Error('No se generaron registros CC para insertar.');

    let insertRes = await supabase.from('cc_consumos').insert(ccItems);
    if (insertRes.error && insertRes.error.message && insertRes.error.message.includes('id_usuario')) {
      ccItems.forEach(item => { delete item.id_usuario; });
      insertRes = await supabase.from('cc_consumos').insert(ccItems);
    }
    if (insertRes.error) throw insertRes.error;
    await setCcCashHolds(supabase, userId, ccItems.map(row => row.id_cc_consumo), consumo.descuentaNeto);

    return res.status(200).json({ success: true, data: { count: ccItems.length } });
  } catch (err) {
    console.error('[API -> createConsumoCC]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
