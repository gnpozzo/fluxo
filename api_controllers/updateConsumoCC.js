import { addMonthsSafe, civilDate, sharedBalance } from '../shared/finance.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import { setCcCashHolds } from '../api_lib/cc-cash-holds.js';
import { getCcSettlements } from '../api_lib/cc-settlements.js';
import { inputError, validateFinancialInput } from '../api_lib/validation.js';
import crypto from 'crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    const supabase = getSupabaseClient(req);
    const bodyArgs = Array.isArray(req.body?.args) ? req.body.args : (Array.isArray(req.body) ? req.body : null);
    let request = null;
    let rawScope = null;

    if (bodyArgs) {
      if (bodyArgs[1] && typeof bodyArgs[1] === 'object') {
        request = bodyArgs[1];
        rawScope = typeof bodyArgs[2] === 'string' ? bodyArgs[2] : null;
      } else if (bodyArgs[0] && typeof bodyArgs[0] === 'object') {
        request = bodyArgs[0];
        rawScope = typeof bodyArgs[1] === 'string' ? bodyArgs[1] : null;
      } else {
        request = {};
      }
    } else if (req.body && typeof req.body === 'object') {
      request = req.body;
    } else {
      request = {};
    }
    
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    const { original = {}, data = {} } = request || {};
    const scope = request.scope || rawScope || 'SINGLE';
    const consumo = (data && Object.keys(data).length > 0) ? data : request;
    
    if (!consumo.idCuenta) throw inputError('Seleccioná una cuenta.');
    const cuenta = await resolveUserCuenta(supabase, consumo.idCuenta, userId);
    if (!cuenta) throw inputError('La cuenta no pertenece al usuario.', 403);
    consumo.idCuenta = cuenta;
    const tipo = consumo.tipo || (consumo.tipoConsumo === 'COMUN' ? 'SIMPLE' : (consumo.tipoConsumo || 'SIMPLE'));
    const porcentajeImputado = Number(consumo.porcentajeImputado ?? (consumo.usaPorcentaje ? consumo.porcentajeYo : 50));
    const fields = {
      id_categoria: consumo.idCategoria,
      id_usuario: consumo.idUsuario || null,
      fecha: civilDate(consumo.fecha),
      descripcion: consumo.descripcion,
      importe: Number(consumo.importe),
      pagador: consumo.pagador,
      porcentaje_imputado: porcentajeImputado
    };
    validateFinancialInput({ importe: fields.importe, porcentajeImputado });
    if (consumo.descuentaNeto !== undefined && typeof consumo.descuentaNeto !== 'boolean') {
      throw inputError('La opción de descontar del neto debe ser sí o no.');
    }
    if (consumo.descuentaNeto && sharedBalance(fields.importe, porcentajeImputado, fields.pagador).balance <= 0) {
      throw inputError('Solo se descuenta del neto un reintegro a cobrar.');
    }
    if (!fields.id_categoria || typeof fields.descripcion !== 'string' || !fields.descripcion.trim() ||
        !['YO', 'OTRO'].includes(fields.pagador)) throw inputError('Completá los datos del gasto.');
    if (fields.id_usuario) {
      const { data: contact, error } = await supabase.from('cta_corriente_usuarios').select('id_usuario')
        .eq('id_usuario', fields.id_usuario).eq('id_cuenta_principal', cuenta).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      if (!contact) throw inputError('El contacto no pertenece a esta cuenta.', 403);
    }
    // Editing only this occurrence preserves the ID, original series and settlement.
    if (scope === 'SINGLE') {
      const id = original.consumoId || original.id || original.id_cc_consumo || bodyArgs?.[0];
      if (typeof id !== 'string' || !id) throw inputError('Seleccioná un gasto compartido.');
      const { data: current, error } = await supabase.from('cc_consumos')
        .select('id_cc_consumo,id_usuario,importe,pagador,porcentaje_imputado')
        .eq('user_id', userId).eq('id_cuenta_principal', cuenta).eq('id_cc_consumo', id).maybeSingle();
      if (error) throw error;
      if (!current) throw inputError('No se encontró el gasto en esta cuenta.', 404);
      const changesDistribution = fields.importe !== Number(current.importe) ||
        fields.porcentaje_imputado !== Number(current.porcentaje_imputado ?? 50) ||
        fields.pagador !== current.pagador || fields.id_usuario !== (current.id_usuario ?? null);
      if (changesDistribution) {
        const { settlements } = await getCcSettlements(supabase, userId);
        if (Object.hasOwn(settlements, id)) throw inputError('Volvé a marcarlo como pendiente antes de cambiar su reparto.');
      }
      const result = await supabase.from('cc_consumos').update(fields)
        .eq('user_id', userId).eq('id_cuenta_principal', cuenta).eq('id_cc_consumo', id);
      if (result.error) throw result.error;
      await setCcCashHolds(supabase, userId, [id], consumo.descuentaNeto);
      return res.status(200).json({ success: true, data: {} });
    }

    if (scope !== 'SERIES' || typeof original.recurGroupId !== 'string' || !original.recurGroupId) {
      throw inputError('No se encontró la serie del gasto.');
    }
    const first = civilDate(original.fecha);
    const { data: series, error: seriesError } = await supabase.from('cc_consumos').select('id_cc_consumo')
      .eq('recur_group_id', original.recurGroupId).eq('user_id', userId).eq('id_cuenta_principal', cuenta).gte('fecha', first);
    if (seriesError) throw seriesError;
    if (!series?.length) throw inputError('No se encontró la serie en esta cuenta.', 404);
    const { settlements, preferences } = await getCcSettlements(supabase, userId);
    if (series.some(c => Object.hasOwn(settlements, c.id_cc_consumo) || preferences.cc_cash_holds?.[c.id_cc_consumo] === true)) {
      throw inputError('La serie contiene gastos saldados o que descuentan del neto. Editá cada cuota por separado.');
    }
    const result = await supabase.from('cc_consumos').delete()
      .eq('recur_group_id', original.recurGroupId).eq('user_id', userId).eq('id_cuenta_principal', cuenta).gte('fecha', first);
    if (result.error) throw result.error;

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
    }

    if (!ccItems.length) throw inputError('La serie no generó gastos válidos.');
    const { error: insertError } = await supabase.from('cc_consumos').insert(ccItems);
    if (insertError) throw insertError;
    await setCcCashHolds(supabase, userId, ccItems.map(row => row.id_cc_consumo), consumo.descuentaNeto);

    return res.status(200).json({ success: true, data: {} });
  } catch (err) {
    console.error('[API -> updateConsumoCC]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
