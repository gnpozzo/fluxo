import { readAll } from '../api_lib/read-all.js';
import { ccCashHold } from '../api_lib/cc-cash-holds.js';
import { getCcSettlements } from '../api_lib/cc-settlements.js';
import { money, sharedBalance } from '../shared/finance.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const supabase = getSupabaseClient(req);
    let finalArgs = [];
    if (Array.isArray(req.body)) {
      finalArgs = req.body;
    } else if (req.body && Array.isArray(req.body.args)) {
      finalArgs = req.body.args;
    } else if (typeof req.body === 'string') {
      try { finalArgs = JSON.parse(req.body); if (finalArgs.args) finalArgs = finalArgs.args; } catch(e){}
    }
    let [cuenta, fechaInicio, fechaFin] = finalArgs;

    if (!cuenta) throw new Error("Falta id de cuenta");

    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });

    const resolvedCuenta = await resolveUserCuenta(supabase, cuenta, userId);
    if (!resolvedCuenta) {
      return res.status(403).json({ success: false, error: 'Acceso denegado: La cuenta no pertenece al usuario autenticado.' });
    }
    cuenta = resolvedCuenta;

    const start = new Date(fechaInicio + 'T12:00:00Z'); start.setUTCMonth(start.getUTCMonth()-11);
    const historyStart = start.toISOString().slice(0,7)+'-01';
    const [historicos, detalles, contactos, { preferences, settlements }] = await Promise.all([
      readAll(() => supabase.rpc('get_consumos_cc_list', { p_id_cuenta: cuenta, p_fecha_inicio: historyStart, p_fecha_fin: fechaFin })),
      // The existing RPC does not return the contact or category IDs needed to edit in place.
      readAll(() => supabase.from('cc_consumos').select('id_cc_consumo,id_usuario,id_categoria')
        .eq('user_id', userId).eq('id_cuenta_principal', cuenta).gte('fecha', historyStart).lte('fecha', fechaFin)
        .order('id_cc_consumo')),
      readAll(() => supabase.from('cta_corriente_usuarios').select('id_usuario,nombre')
        .eq('user_id', userId).eq('id_cuenta_principal', cuenta).order('id_usuario')),
      getCcSettlements(supabase, userId)
    ]);
    const refs = new Map(detalles.map(c => [c.id_cc_consumo, c]));
    const names = new Map(contactos.map(c => [c.id_usuario, c.nombre]));
    const consumosHistoricos = historicos.map(c => {
      const ref = refs.get(c.id_cc_consumo);
      const contact = ref?.id_usuario ?? c.id_usuario ?? null;
      const { own, balance } = sharedBalance(c.importe || 0, c.porcentaje_imputado, c.pagador);
      const fechaSaldado = Object.hasOwn(settlements, c.id_cc_consumo) ? settlements[c.id_cc_consumo] : null;
      return {
        ...c,
        id_consumo_cc: c.id_cc_consumo,
        id_usuario: contact,
        id_categoria: ref?.id_categoria ?? c.id_categoria,
        contacto_nombre: names.get(contact) ?? c.contacto_nombre ?? null,
        importe_total: Number(c.importe || 0),
        mi_parte: own,
        saldo_pendiente: fechaSaldado ? 0 : balance,
        fecha_saldado: fechaSaldado,
        descuenta_neto: Object.hasOwn(preferences.cc_cash_holds ?? {}, c.id_cc_consumo) && preferences.cc_cash_holds[c.id_cc_consumo] === true,
        descuento_neto: ccCashHold(c, preferences),
        estado_reintegro: fechaSaldado ? 'SALDADO' : balance ? 'PENDIENTE' : 'SIN_REINTEGRO'
      };
    });
    const consumos = consumosHistoricos.filter(c => c.fecha >= fechaInicio && c.fecha <= fechaFin);
    const kpis = consumos.reduce((sum, c) => {
      sum[c.pagador === 'YO' ? 'gastoYo' : 'gastoOtro'] += c.importe_total;
      sum.saldoNeto += c.saldo_pendiente;
      return sum;
    }, { saldoNeto: 0, gastoYo: 0, gastoOtro: 0 });
    kpis.saldoNeto = money(kpis.saldoNeto);
    return res.status(200).json({ success: true, kpis, consumos, consumosHistoricos });

  } catch (err) {
    console.error('[API -> getConsumosCC Error]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}

