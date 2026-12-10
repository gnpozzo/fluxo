import { CASH_ROUTES } from '../shared/financial-model.js';
import { inputError } from '../api_lib/validation.js';
import { investmentOperations, OPENING_KIND, readOpeningPositions, saveOpeningPosition, validateInvestmentChronology } from '../api_lib/opening-positions.js';
import { bookingRate } from '../api_lib/exchange.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import crypto from 'crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    const supabase = getSupabaseClient(req);
    let operacionData = req.body;
    if (Array.isArray(operacionData)) {
      operacionData = operacionData[0];
    } else if (operacionData && Array.isArray(operacionData.args)) {
      operacionData = operacionData.args[0];
    } else if (typeof operacionData === 'string') {
      try {
        const parsed = JSON.parse(operacionData);
        operacionData = Array.isArray(parsed) ? parsed[0] : (parsed.args ? parsed.args[0] : parsed);
      } catch (e) {}
    }
    operacionData = operacionData || {};
    
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    const idCuenta = await resolveUserCuenta(supabase, operacionData.idCuenta, userId);
    if (!idCuenta) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: La cuenta no pertenece al usuario autenticado.' });
    }

    const { tipoOp, fecha, moneda = 'ARS' } = operacionData;
    if (tipoOp===OPENING_KIND) {
      const id=await saveOpeningPosition(supabase,idCuenta,userId,{...operacionData,moneda});
      return res.status(200).json({success:true,data:{id_operacion:id}});
    }
    if (!['COMPRA','VENTA','FONDEO','RETIRO'].includes(tipoOp)) throw inputError('Tipo de operación inválido.');
    if (tipoOp === 'FONDEO' || tipoOp === 'RETIRO') {
      const importe = Number(operacionData.importe);
      if (!Number.isFinite(importe) || importe <= 0) throw inputError('Ingresá un importe válido.');
      const idMovimiento = crypto.randomUUID();
      const {error} = await supabase.from('movimientos').insert({
        id_movimiento:idMovimiento,id_cuenta_principal:idCuenta,user_id:userId,fecha,moneda,importe,
        id_categoria:'CAT_INVERSION',tipo_mov:tipoOp==='FONDEO'?'EGRESO':'INGRESO',
        descripcion:tipoOp==='FONDEO'?'Fondeo del bróker desde cuenta corriente':'Retiro del bróker a cuenta corriente',
        medio_pago:CASH_ROUTES.BROKER_CASH
      });
      if (error) throw error;
      return res.status(200).json({success:true,data:{id_movimiento:idMovimiento}});
    }
    if (operacionData.fondos && !['CORRIENTE','BROKER'].includes(operacionData.fondos)) throw inputError('Origen de fondos inválido.');
    const internal = tipoOp === 'VENTA' || operacionData.fondos === 'BROKER';

    const ticker = (operacionData.ticker || 'ACTIVO').toUpperCase().trim();
    const cantidad = Number(operacionData.cantidad) || 0;
    const precio = Number(operacionData.precio) || 0;
    
    const ID_CATEGORIA_INVERSION = 'CAT_INVERSION';
    let importe_total_ars = cantidad * precio;
    
    if (moneda === 'USD') {
      const venta = await bookingRate(supabase, operacionData);
      importe_total_ars = importe_total_ars * venta;
    }

    if (!Number.isFinite(importe_total_ars) || importe_total_ars <= 0) {
      importe_total_ars = (cantidad * precio) || 0;
    }
    
    const tipo_mov_principal = (tipoOp === 'COMPRA') ? 'EGRESO' : 'INGRESO';
    const desc_principal = `${tipoOp} ${ticker} (${moneda}) - ${cantidad} nom. @ ${precio}`;
    const idInversion = 'INV_' + crypto.randomUUID();
    const idMovimiento = crypto.randomUUID();
    
    const invRow = {
      id_inversion_mov: idInversion,
      id_movimiento_origen: idMovimiento,
      id_cuenta_principal: idCuenta,
      user_id: userId,
      ticker: ticker,
      fecha: fecha,
      tipo_operacion: tipoOp,
      moneda: moneda,
      cantidad_nominales: cantidad,
      precio_compra: precio,
      importe_total_ars: importe_total_ars
    };

    const [existing,{positions}]=await Promise.all([investmentOperations(supabase,idCuenta,userId),readOpeningPositions(supabase,idCuenta,userId)]);
    validateInvestmentChronology(positions,[...existing,invRow]);
    const movResult = await supabase.from('movimientos').insert({
      id_movimiento: idMovimiento,
      id_cuenta_principal: idCuenta,
      user_id: userId,
      fecha: fecha,
      id_categoria: ID_CATEGORIA_INVERSION,
      tipo_mov: tipo_mov_principal,
      descripcion: desc_principal,
      importe: cantidad * precio,
      medio_pago: internal ? CASH_ROUTES.BROKER_INTERNAL : CASH_ROUTES.BROKER_CASH,
      id_transfer_inversion: idInversion,
      moneda: moneda
    });
    if (movResult.error) throw movResult.error;
    
    const invResult = await supabase.from('inversiones_movimientos').insert(invRow);
    if (invResult.error) throw invResult.error;
    
    return res.status(200).json({ success: true, data: { id_operacion: idInversion } });
  } catch (err) {
    console.error('[API -> createInversion]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
