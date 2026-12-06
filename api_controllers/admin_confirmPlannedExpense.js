// Kept for cached clients: virtual scenarios can never create or link ledger entries.
export default async function handler(req,res) {
  return res.status(410).json({success:false,error:'La planificación es virtual. Registrá gastos reales desde Movimientos o Tarjetas.'});
}
