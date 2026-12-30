import { readAccountTransferRows } from '../api_lib/account-transfers.js';
import { monthlyCcCashHolds } from '../api_lib/cc-cash-holds.js';
import { normalizeFinancialAmounts } from '../api_lib/financial-read.js';
import { scenarioItems, virtualExpenses } from '../api_lib/financial-plans.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { readAll } from '../api_lib/read-all.js';
import { planMonth, rollingMonths, effectiveSavingsTarget } from '../shared/financial-model.js';
import { monthBounds } from '../shared/finance.js';

export default async function handler(req,res) {
  if(req.method!=='POST') return res.status(405).json({success:false,error:'Method Not Allowed'});
  try {
    const db=getSupabaseClient(req), userId=req.user?.id;
    if(!userId) return res.status(401).json({success:false,error:'No autenticado'});
    const body=req.body?.args?.[0] || req.body || {};
    const {cuenta,mes,moneda='ARS'}=body;
    if(!['ARS','USD'].includes(moneda)) return res.status(400).json({success:false,error:'Moneda inválida'});
    const months=rollingMonths(mes);
    const {data:accounts,error}=await db.from('cuentas_principales').select('id_cuenta_principal,nombre').eq('user_id',userId).eq('activa',true);
    if(error) throw error;
    const selected=accounts.filter(a=>cuenta==='ALL' || a.id_cuenta_principal===cuenta);
    if(!selected.length) return res.status(403).json({success:false,error:'Ámbito no disponible'});
    const [{data:profile,error:profileError},{data:logs,error:logError}]=await Promise.all([
      db.from('perfiles_usuario').select('preferencias').eq('id',userId).maybeSingle(),
      db.from('logs').select('contexto').eq('funcion','ESTADO_PAGOS').eq('mensaje',userId).order('id',{ascending:false}).limit(1)
    ]);
    if(profileError || logError) throw profileError || logError;
    const preferences=profile?.preferencias||{};
    const plans=preferences[body.actualSavings===true?'financial_plans':'virtual_financial_plans'] || {};
    const accountIds = selected.map(a=>a.id_cuenta_principal);
    const first = mes+'-01', last = monthBounds(months.at(-1))[1];
    const [storedRows, ccHolds, transfers] = await Promise.all([
      readAll(()=>db.from('movimientos').select('*, categorias(nombre)').eq('user_id',userId).in('id_cuenta_principal',accountIds).gte('fecha',first).lte('fecha',last).order('fecha').order('id_movimiento')),
      moneda === 'ARS' ? monthlyCcCashHolds(db,userId,accountIds,first,last,preferences) : new Map(),
      readAccountTransferRows(db,userId,first,last,accountIds)
    ]);
    const rows=storedRows.map(row=>({...row}));
    await normalizeFinancialAmounts(db,rows,userId);
    const state=logs?.[0]?.contexto || {};
    rows.forEach(r=>{r.pagado=!!state[r.id_movimiento]?.pagado;});
    rows.push(...transfers);
    const byAccount=selected.map(account=>({...account,plans:Object.fromEntries(Object.entries(plans).filter(([key])=>key.startsWith(`${account.id_cuenta_principal}:${moneda}:`)).map(([key,value])=>[key.slice(-7),value])),months:months.map(month=>{
      const stored=plans[`${account.id_cuenta_principal}:${moneda}:${month}`] || {};
      const plan={...stored,scenarios:scenarioItems(stored)};
      const expenses=body.actualSavings===true?[]:virtualExpenses(plans,account.id_cuenta_principal,moneda,month);
      return {mes:month,plan,virtualExpenses:expenses,...planMonth(rows.filter(r=>r.id_cuenta_principal===account.id_cuenta_principal && r.fecha.slice(0,7)===month),{...plan,scenarios:expenses,pendingCcHold:ccHolds.get(`${account.id_cuenta_principal}:${month}`),actualReserve:effectiveSavingsTarget(preferences.financial_plans?.[`${account.id_cuenta_principal}:${moneda}:${month}`])},moneda)};
    })}));
    const totals=months.map((month,index)=>{
      const items=byAccount.map(a=>a.months[index]);
      const total={mes:month};
      for(const key of ['ingresos','egresos','comprometido','estimado','presupuestado','ingresosPrevistos','ingresosVirtuales','baseRegistrada','reservaPrevista','reintegrosPendientes','escenarios','resultadoPrevisto','margenPlanificado','margenEscenario','egresosPendientes']) total[key]=Math.round(items.reduce((n,r)=>n+r[key],0)*100)/100;
      return total;
    });
    return res.status(200).json({success:true,cuenta,mes,moneda,accounts:byAccount,months:totals,
      cobertura:'Simulación: combina registros existentes con ingresos y gastos virtuales. Guardar o eliminar escenarios no modifica movimientos, tarjetas ni objetivos de ahorro. No representa tu saldo bancario.'});
  } catch(error) {return res.status(error.status||500).json({success:false,error:error.status?error.message:'No se pudo consultar la planificación.'});}
}
