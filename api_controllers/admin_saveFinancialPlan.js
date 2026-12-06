import { getSupabaseClient } from '../api_lib/supabase.js';
import { inputError } from '../api_lib/validation.js';
import { rollingMonths } from '../shared/financial-model.js';
import crypto from 'node:crypto';

export default async function handler(req,res) {
  const db=getSupabaseClient(req),userId=req.user.id;
  const body=req.body?.args?.[0] || req.body || {};
  const {cuenta,mes,moneda='ARS',plan={},repeat=1,reserveOnly=false}=body;
  if(reserveOnly && repeat!==1) throw inputError('Solo se puede cambiar el ahorro del mes seleccionado.');
  if(!['ARS','USD'].includes(moneda) || ![1,3,6,12].includes(repeat)) throw inputError('Período o moneda inválidos.');
  const months=rollingMonths(mes,repeat);
  const {data:account,error}=await db.from('cuentas_principales').select('id_cuenta_principal').eq('user_id',userId).eq('id_cuenta_principal',cuenta).maybeSingle();
  if(error) throw error;
  if(!account) throw inputError('La cuenta no pertenece al usuario.',403);
  const amount=value=>{const n=Number(value||0);if(!Number.isFinite(n)||n<0||n>1e12) throw inputError('Importe de planificación inválido.');return Math.round(n*100)/100;};
  if(!Array.isArray(plan.incomes||[]) || plan.incomes?.length>50) throw inputError('Demasiados ingresos virtuales.');
  if(!Array.isArray(plan.budgets||[]) || plan.budgets?.length>100 || !Array.isArray(plan.scenarios||[]) || plan.scenarios?.length>50) throw inputError('Demasiados elementos de planificación.');
  const budgets=(plan.budgets||[]).map(b=>({category:String(b.category||''),amount:amount(b.amount)}));
  if(new Set(budgets.map(b=>b.category)).size!==budgets.length || budgets.some(b=>!b.category || ['CAT_PAGO_TC','CAT_REINTEGRO_TC','CAT_AHORRO','CAT_INVERSION'].includes(b.category))) throw inputError('Categorías duplicadas o no presupuestables.');
  if(budgets.length) {
    const {data:categories,error:categoryError}=await db.from('categorias').select('id_categoria,user_id,tipo_mov').in('id_categoria',budgets.map(b=>b.category));
    if(categoryError) throw categoryError;
    if(budgets.some(b=>!categories.some(c=>c.id_categoria===b.category && (!c.user_id || c.user_id===userId) && c.tipo_mov==='EGRESO'))) throw inputError('Categoría no disponible.',403);
  }
  const scenarios=(plan.scenarios||[]).map(s=>{const installments=Number(s.installments||1);if(!Number.isInteger(installments)||installments<1||installments>120)throw inputError('Las cuotas deben estar entre 1 y 120.');return {installments,id:typeof s.id==='string' && /^[\w-]{1,80}$/.test(s.id)?s.id:crypto.randomUUID(),description:String(s.description||'Gasto previsto').trim().slice(0,160),amount:amount(s.amount)};});
  const incomes=(plan.incomes||[]).map(s=>({id:typeof s.id==='string' && /^[\w-]{1,80}$/.test(s.id)?s.id:crypto.randomUUID(),description:String(s.description||'Ingreso virtual').trim().slice(0,160),amount:amount(s.amount)}));
  if(new Set(incomes.map(s=>s.id)).size!==incomes.length)throw inputError('Ingresos virtuales duplicados.');
  if(new Set(scenarios.map(s=>s.id)).size!==scenarios.length) throw inputError('Gastos previstos duplicados.');
  const clean={income:amount(plan.income),reserve:amount(plan.reserve),budgets,scenarios,incomes};
  const {data:profile,error:profileError}=await db.from('perfiles_usuario').select('preferencias').eq('id',userId).maybeSingle();
  if(profileError) throw profileError;
  const preferences=profile?.preferencias || {},store=reserveOnly?'financial_plans':'virtual_financial_plans',plans={...(preferences[store]||{})};
  for(const month of months) {
    const key=`${cuenta}:${moneda}:${month}`;
    plans[key]=reserveOnly ? {...(plans[key] || {}),reserve:clean.reserve,reserveInformational:plan.reserveInformational===undefined?plans[key]?.reserveInformational===true:plan.reserveInformational===true} : {...clean,scenarios:month===mes?scenarios:(plans[key]?.scenarios||[]),incomes:month===mes?incomes:(plans[key]?.incomes||[])};
  }
  const result=await db.from('perfiles_usuario').upsert({id:userId,preferencias:{...preferences,[store]:plans},updated_at:new Date().toISOString()},{onConflict:'id'});
  if(result.error) throw result.error;
  return res.status(200).json({success:true});
}
