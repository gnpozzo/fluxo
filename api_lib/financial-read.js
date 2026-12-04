import { readInBatches } from './read-all.js';

// Normalize the display of legacy USD investment movements from their native
// source. Do not rewrite stored history or infer a foreign exchange rate.
export async function normalizeInvestmentAmounts(db, rows, userId) {
  const ids=rows.filter(r=>r.moneda==='USD' && r.id_transfer_inversion).map(r=>r.id_movimiento);
  if(!ids.length) return rows;
  const sources=await readInBatches(ids,batch=>db.from('inversiones_movimientos').select('id_movimiento_origen,cantidad_nominales,precio_compra,moneda').eq('user_id',userId).in('id_movimiento_origen',batch).order('id_movimiento_origen'));
  const map=new Map(sources.map(s=>[s.id_movimiento_origen,s]));
  for(const row of rows) {
    const source=map.get(row.id_movimiento);
    if(source?.moneda==='USD') row.importe=Number(source.cantidad_nominales)*Number(source.precio_compra);
  }
  return rows;
}
