import crypto from 'node:crypto';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { inputError } from '../api_lib/validation.js';
import { civilDate, monthBounds, todayArgentina, money } from '../shared/finance.js';
import { financialKind } from '../shared/financial-model.js';
import { scenarioItems } from '../api_lib/financial-plans.js';

// atomicRequest locks the user and commits movement + removal from plan together.
export default async function handler(req,res) {
  const db=getSupabaseClient(req),user=req.user.id;
  const body=req.body?.args?.[0] || req.body || {};
  const {cuenta,mes,moneda='ARS',scenarioId,existingMovementId}=body;
  monthBounds(mes);
  if(!['ARS','USD'].includes(moneda) || typeof scenarioId!=='string') throw inputError('Gasto previsto inválido.');
  if(mes>todayArgentina().slice(0,7)) throw inputError('Podés confirmar este gasto cuando llegue su mes.');
  const {data:account,error}=await db.from('cuentas_principales').select('id_cuenta_principal').eq('user_id',user).eq('id_cuenta_principal',cuenta).maybeSingle();
  if(error) throw error;if(!account) throw inputError('La cuenta no pertenece al usuario.',403);
  const {data:profile,error:profileError}=await db.from('perfiles_usuario').select('preferencias').eq('id',user).maybeSingle();
  if(profileError) throw profileError;
  const preferences=profile?.preferencias || {},plans={...(preferences.financial_plans || {})},key=`${cuenta}:${moneda}:${mes}`,plan=plans[key] || {};
  const confirmed=plan.confirmedExpenses || {};
  if(Object.hasOwn(confirmed,scenarioId)) return res.json({success:true,idMovimiento:confirmed[scenarioId].idMovimiento,alreadyConfirmed:true});
  const scenarios=scenarioItems(plan),item=scenarios.find(s=>s.id===scenarioId);
  if(!item) throw inputError('Este gasto ya no está en el plan. Actualizá la pantalla.',409);
  let movement;
  if(existingMovementId) {
    const {data:found,error:lookup}=await db.from('movimientos').select('*').eq('id_movimiento',existingMovementId).eq('user_id',user).eq('id_cuenta_principal',cuenta).maybeSingle();
    if(lookup) throw lookup;
    if(!found || financialKind(found)!=='EXPENSE' || (found.moneda||'ARS')!==moneda || found.fecha.slice(0,7)!==mes || found.fecha>todayArgentina()) throw inputError('Elegí un gasto de esa cuenta, moneda y mes que ya haya ocurrido.',403);
    movement=found;
  } else {
    const fecha=civilDate(body.fecha),importe=Number(body.importe),description=String(body.descripcion || item.description).trim();
    if(fecha.slice(0,7)!==mes || fecha>todayArgentina()) throw inputError('La fecha debe pertenecer al mes del gasto y no ser futura.');
    if(!Number.isFinite(importe) || importe<=0 || importe>1e12 || !description || description.length>160) throw inputError('Revisá el importe y la descripción.');
    if(!['Transferencia','Débito','Efectivo'].includes(body.medioPago)) throw inputError('Para una compra con tarjeta, cargá el consumo en Tarjetas y luego elegí el gasto ya registrado.');
    const {data:category,error:categoryError}=await db.from('categorias').select('id_categoria,user_id,tipo_mov').eq('id_categoria',body.idCategoria).maybeSingle();
    if(categoryError) throw categoryError;
    if(!category || (category.user_id && category.user_id!==user) || category.tipo_mov!=='EGRESO' || ['CAT_PAGO_TC','CAT_AHORRO','CAT_INVERSION','CAT_REINTEGRO_TC'].includes(category.id_categoria)) throw inputError('La categoría no está disponible.',403);
    movement={id_movimiento:crypto.randomUUID(),user_id:user,id_cuenta_principal:cuenta,fecha,importe:money(importe),moneda,tipo_mov:'EGRESO',id_categoria:category.id_categoria,descripcion:description,medio_pago:body.medioPago};
    const result=await db.from('movimientos').insert(movement);if(result.error) throw result.error;
  }
  plans[key]={...plan,scenarios:scenarios.filter(s=>s.id!==scenarioId),confirmedExpenses:{...confirmed,[scenarioId]:{idMovimiento:movement.id_movimiento,fecha:movement.fecha,importe:Number(movement.importe),description:item.description,estimatedAmount:item.amount}}};
  const saved=await db.from('perfiles_usuario').upsert({id:user,preferencias:{...preferences,financial_plans:plans},updated_at:new Date().toISOString()},{onConflict:'id'});
  if(saved.error) throw saved.error;
  return res.json({success:true,idMovimiento:movement.id_movimiento,alreadyConfirmed:false});
}
