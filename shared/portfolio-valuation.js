import { holdings } from './finance.js';

const sumWhenKnown=(rows,key)=>rows.some(row=>row[key]==null) ? null : rows.reduce((sum,row)=>sum+row[key],0);

export function valuePortfolio(operations, quotes={}, rate=null) {
  const fx=Number(rate)>0 ? Number(rate) : null;
  const tenencias=holdings(operations).filter(h=>h.quantity>0.000001).map(h=>{
    const quote=quotes[h.ticker]?.currency===h.moneda ? quotes[h.ticker] : null;
    const price=h.reference?.price ?? quote?.price ?? null;
    const value=price!==null ? h.quantity*price : null;
    const valueArs=value===null ? null : h.moneda==='USD' ? (fx && value*fx) : value;
    const valueUsd=value===null ? null : h.moneda==='USD' ? value : (fx && value/fx);
    const costUsd=h.moneda==='USD' ? h.costNative : (h.costArs===null || !fx ? null : h.costArs/fx);
    const profit=(amount,cost)=>amount===null || cost===null ? null : amount-cost;
    return {...h,cantidad:h.quantity,costoTotalArs:h.costArs,costoTotalUsd:costUsd,
      precioProm:h.costNative===null ? null : h.costNative/h.quantity,
      precioActual:price,valorActualArs:valueArs,valorActualUsd:valueUsd,
      gananciaArs:profit(valueArs,h.costArs),gananciaUsd:profit(valueUsd,costUsd),
      rendPct:value===null || h.costNative===null || h.costNative<=0 ? null : (value-h.costNative)/h.costNative*100};
  });
  const valorActual=sumWhenKnown(tenencias,'valorActualArs'), valorActualUsd=sumWhenKnown(tenencias,'valorActualUsd');
  const costoTotal=sumWhenKnown(tenencias,'costoTotalArs'), costoTotalUsd=sumWhenKnown(tenencias,'costoTotalUsd');
  const gain=(v,c)=>v===null || c===null ? null : v-c;
  const percentage=(v,c)=>v===null || c===null ? null : c>0 ? (v-c)/c*100 : 0;
  return {tenencias,kpis:{
    valorActual,valorActualUsd,costoTotal,costoTotalUsd,
    gananciaTotal:gain(valorActual,costoTotal),gananciaTotalUsd:gain(valorActualUsd,costoTotalUsd),
    rendimientoPorc:percentage(valorActual,costoTotal),rendimientoPorcUsd:percentage(valorActualUsd,costoTotalUsd),
    valuacionCompleta:valorActual!==null, usaReferencia:tenencias.some(h=>Boolean(h.reference)),
  }};
}
