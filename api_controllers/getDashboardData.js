import { readAccountTransferRows, transferPreview } from '../api_lib/account-transfers.js';
import { monthlyCcCashHolds } from '../api_lib/cc-cash-holds.js';
import { normalizeFinancialAmounts } from '../api_lib/financial-read.js';
import { monthBounds } from '../shared/finance.js';
import { summarize, savingAvailability, effectiveSavingsTarget, financialKind, evolution, rollingMonths, certainty } from '../shared/financial-model.js';
import { operationInfo } from '../shared/operation.js';
import { readAll, readInBatches } from '../api_lib/read-all.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';

// [Origen -> api -> getDashboardData.js]
// v6.0.0
// Serverless Function para Vercel. 
// Reemplaza a las APIS de Google Apps Script ejecutando las consultas con cliente nativo Rest.
// Provee seguridad centralizada y valida variables de Entorno local vs Prod.

export default async function handler(req, res) {
  // Manejo de preflight y validación de métodos (CORS es manejado por vercel.json)
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  try {
    const supabase = getSupabaseClient(req);
    let finalArgs = [];
    if (Array.isArray(req.body)) {
      finalArgs = req.body;
    } else if (req.body && Array.isArray(req.body.args)) {
      finalArgs = req.body.args;
    } else if (typeof req.body === 'string') {
      try { finalArgs = JSON.parse(req.body); if (finalArgs.args) finalArgs = finalArgs.args; } catch(e){}
    } else if (req.body && typeof req.body === 'object') {
      finalArgs = [req.body.cuenta || req.body.idCuenta, req.body.fechaInicio, req.body.fechaFin];
    }

    if (Array.isArray(finalArgs[0])) {
      finalArgs = finalArgs[0];
    }
    const [cuenta, fechaInicio, fechaFin] = finalArgs;

    if (!cuenta) throw new Error("Parámetros insuficientes");

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'No autenticado' });
    }

    const resolvedCuenta = await resolveUserCuenta(supabase, cuenta, userId);
    if (!resolvedCuenta) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: La cuenta no pertenece al usuario autenticado.' });
    }

    const movimientos=await readAll(()=>supabase.from('movimientos').select('*, categorias(nombre)').eq('id_cuenta_principal',resolvedCuenta).eq('user_id',userId).gte('fecha',fechaInicio).lte('fecha',fechaFin).order('fecha',{ascending:false}).order('id_movimiento'));

    await normalizeFinancialAmounts(supabase,movimientos,userId);
    // Map categorization name & series info
    if (movimientos && movimientos.length > 0) {
      const recurIds = [...new Set(movimientos.map(m => m.recur_group_id).filter(Boolean))];
      let recurCountsMap = {};
      if (recurIds.length > 0) {
        const recurRows=await readInBatches(recurIds,batch=>supabase.from('movimientos').select('recur_group_id').in('recur_group_id',batch).eq('user_id',userId).order('id_movimiento'));
        if (recurRows) {
          recurRows.forEach(r => {
            recurCountsMap[r.recur_group_id] = (recurCountsMap[r.recur_group_id] || 0) + 1;
          });
        }
      }

      movimientos.forEach(m => {
        m.categoria_nombre = m.categorias?.nombre || 'General';
        if (m.recur_group_id && recurCountsMap[m.recur_group_id]) {
          m.series_total = recurCountsMap[m.recur_group_id];
        }
        const info = operationInfo(m);
        m.descripcion = info.description;
        if (info.total > 1) { m.cuota_actual = info.current; m.cuota_total = info.total; }

      });
    }



    // Estado de pagos desde logs (persistencia sin requerir migración DDL estricta)
    const { data: logRows } = await supabase
      .from('logs')
      .select('contexto')
      .eq('funcion', 'ESTADO_PAGOS')
      .eq('mensaje', userId)
      .order('id', {ascending:false})
      .limit(1);
    const pagosMap = logRows?.[0]?.contexto || {};

    movimientos.forEach(m => { m.pagado = !!pagosMap[m.id_movimiento]?.pagado; m.fecha_pago = pagosMap[m.id_movimiento]?.fecha_pago || null; m.is_pago_tc = financialKind(m) === 'CARD_PAYMENT'; m.financial_kind = financialKind(m); m.certainty = certainty(m); });

    const monthKey = fechaInicio.slice(0, 7);
    const {data:profile, error:profileError} = await supabase.from('perfiles_usuario').select('preferencias').eq('id',userId).maybeSingle();
    if (profileError) throw profileError;
    // Consulta histórica y proyectada para evolución temporal (12 meses móviles + resto del año en curso)
    const [yNum, mNum] = fechaInicio.split('-').map(Number);
    const activeMesKey = `${yNum}-${String(mNum).padStart(2, '0')}`;

    // 11 meses atrás para 12M histórico
    const dHist = new Date(Date.UTC(yNum, mNum - 1, 1));
    dHist.setUTCMonth(dHist.getUTCMonth() - 11);
    const startRange = `${dHist.getUTCFullYear()}-${String(dHist.getUTCMonth() + 1).padStart(2, '0')}-01`;

    // Hasta fin de año en curso para proyecciones
    const endRange = monthBounds(rollingMonths(activeMesKey).at(-1))[1];

    const [histMovs, ccHolds, transfers] = await Promise.all([
      readAll(()=>supabase.from('movimientos').select('*, categorias(nombre)').eq('id_cuenta_principal',resolvedCuenta).eq('user_id',userId).gte('fecha',startRange).lte('fecha',endRange).order('fecha').order('id_movimiento')),
      monthlyCcCashHolds(supabase, userId, [resolvedCuenta], startRange, endRange, profile?.preferencias),
      readAccountTransferRows(supabase,userId,startRange,endRange,[resolvedCuenta])
    ]);
    movimientos.push(...transfers.filter(t=>t.fecha>=fechaInicio && t.fecha<=fechaFin));
    const kpisPorMoneda = { ARS: summarize(movimientos, 'ARS'), USD: summarize(movimientos, 'USD') };
    const ccHoldFor = (currency, month) => currency === 'ARS' ? ccHolds.get(`${resolvedCuenta}:${month}`) : 0;
    for (const currency of ['ARS','USD']) {
      const goal = effectiveSavingsTarget(profile?.preferencias?.financial_plans?.[`${resolvedCuenta}:${currency}:${monthKey}`]);
      Object.assign(kpisPorMoneda[currency], savingAvailability(kpisPorMoneda[currency], goal, ccHoldFor(currency, monthKey)));
    }


    await normalizeFinancialAmounts(supabase,histMovs,userId);
    histMovs.forEach(m => {
      m.categoria_nombre = m.categorias?.nombre || 'General';
      const info = operationInfo(m); m.descripcion = info.description;
      if (info.total > 1) { m.cuota_actual = info.current; m.cuota_total = info.total; }
      m.pagado = !!pagosMap[m.id_movimiento]?.pagado;
      m.fecha_pago = pagosMap[m.id_movimiento]?.fecha_pago || null;
      m.is_pago_tc = m.id_categoria === 'CAT_PAGO_TC' || m.descripcion?.toLowerCase().startsWith('pago resumen:');
    });

    histMovs.push(...transfers);
    const months = rollingMonths(startRange.slice(0, 7), 23);
    const evolucionPorMoneda = { ARS: evolution(histMovs, months, 'ARS'), USD: evolution(histMovs, months, 'USD') };
    for(const currency of ['ARS','USD']) for(const item of evolucionPorMoneda[currency]) {
      Object.assign(item,savingAvailability(item,effectiveSavingsTarget(profile?.preferencias?.financial_plans?.[`${resolvedCuenta}:${currency}:${item.mes}`]), ccHoldFor(currency, item.mes)));
    }
    const evolucionMensual = evolucionPorMoneda.ARS;
    return res.status(200).json({
      success: true,
      accountTransferMode: transferPreview() ? 'testing' : transfers.unavailable ? null : 'live',
      kpis: { ...kpisPorMoneda.ARS, egresos: -kpisPorMoneda.ARS.egresos },
      monedaKpis: 'ARS',
      kpisPorMoneda,
      movimientos: movimientos || [],
      evolucionMensual,
      movimientosHistoricos: histMovs,
      evolucionPorMoneda
    });


  } catch (err) {
    console.error('[API -> getDashboardData -> ERROR]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
