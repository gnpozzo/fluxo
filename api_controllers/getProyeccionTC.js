import { getSupabaseClient } from '../api_lib/supabase.js';
import { resolveUserCuenta } from '../api_lib/auth.js';
import { readAll } from '../api_lib/read-all.js';
import { cardProjection, rollingMonths, certainty } from '../shared/financial-model.js';
import { addMonthsSafe, monthBounds } from '../shared/finance.js';

export default async function handler(req, res) {
  if(req.method !== 'POST') return res.status(405).json({success:false,error:'Method Not Allowed'});
  try {
    const db=getSupabaseClient(req), userId=req.user?.id;
    if(!userId) return res.status(401).json({success:false,error:'No autenticado'});
    const raw=typeof req.body==='string'?JSON.parse(req.body):req.body;
    const args=Array.isArray(raw)?raw:raw?.args || [raw?.cuenta,raw?.mes,raw?.idTarjeta];
    const [account,month,cardId]=Array.isArray(args[0])?args[0]:args;
    const months = rollingMonths(month);
    const firstMonth = addMonthsSafe(month + '-01', -11).toISOString().slice(0, 7);
    const lastMonth = months.at(-1);
    const end = monthBounds(lastMonth)[1];
    const accountId=await resolveUserCuenta(db,account,userId);
    if(!accountId) return res.status(403).json({success:false,error:'La cuenta no pertenece al usuario.'});
    const {data:cards,error}=await db.from('tarjetas').select('id_tarjeta,nombre').eq('user_id',userId).eq('id_cuenta_principal',accountId);
    if(error) throw error;
    const ids=cards.filter(c=>!cardId || c.id_tarjeta===cardId).map(c=>c.id_tarjeta);
    const rows=ids.length?await readAll(()=>db.from('consumos_tc').select('*, categorias(nombre)').eq('user_id',userId).in('id_tarjeta',ids).gte('fecha',firstMonth+'-01').lte('fecha',end).order('fecha').order('id_consumo_tarjeta')):[];
    const consumos=rows.map(c=>({...c,categoria_nombre:c.categorias?.nombre||'General',tarjeta_nombre:cards.find(t=>t.id_tarjeta===c.id_tarjeta)?.nombre,certainty:certainty(c)}));
    const porMoneda={ARS:cardProjection(consumos,month,'ARS'),USD:cardProjection(consumos,month,'USD')};
    return res.status(200).json({success:true,cuenta:accountId,mes:month,rango:{desde:firstMonth,hasta:lastMonth},consumos,porMoneda,proyeccion:porMoneda.ARS,
      cobertura:'Cuotas y recurrencias registradas. No estima compras nuevas, ajustes ni impuestos no informados.'});
  }catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'No se pudo consultar la proyección.'});}
}
