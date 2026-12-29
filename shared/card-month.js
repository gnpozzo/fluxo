import { money } from './finance.js';
import { financialKind } from './financial-model.js';

const nativeAmount = row => Number(row.importe) || 0;
const currencyOf = row => row.moneda === 'USD' ? 'USD' : 'ARS';
const sum = (rows, currency) => money(rows.filter(r => currencyOf(r) === currency).reduce((n,r) => n + nativeAmount(r), 0));

export function externalCardCharge(row, ownerId) {
  if (row.id_cuenta_imputada != null && ownerId != null) return String(row.id_cuenta_imputada) !== String(ownerId);
  return row.es_incidencia_externa === true || (row.es_incidencia_externa == null && !!row.imputado && !!row.cuenta_imputada_nombre && row.cuenta_imputada_nombre !== 'Propios');
}

// Statement totals are tied to their maturity, never to the closing month.
// Zero is the legacy default for an unknown/reset statement; don't treat zero as confirmation.
export function cardMonthSummary(cards, rows, month, selected = null, ownerId = null) {
  const scoped = (cards || []).filter(c => selected == null || String(c.id_tarjeta) === String(selected));
  const result = {};
  for (const currency of ['ARS','USD']) {
    const entries = scoped.map(card => {
      const pool = (rows || []).filter(r => String(r.id_tarjeta) === String(card.id_tarjeta));
      const registered = sum(pool, currency);
      const statement = Number(card['total_resumen_' + currency.toLowerCase()]);
      const confirmed = String(card.fecha_vencimiento_actual || '').slice(0,7) === month && Number.isFinite(statement) && statement > 0;
      return {id:card.id_tarjeta, registered, pending:sum(pool.filter(r=>!r.pagado),currency),
        own:sum(pool.filter(r=>!externalCardCharge(r,ownerId)),currency),
        statement: confirmed ? money(statement) : null, amount: confirmed ? money(statement) : registered, confirmed};
    });
    const total = key => money(entries.reduce((n, e) => n + (e[key] ?? 0),0));
    result[currency] = {entries, amount:total('amount'), registered:total('registered'), pending:total('pending'), own:total('own'),
      statement:total('statement'), confirmedCount:entries.filter(e=>e.confirmed).length, estimatedCount:entries.filter(e=>!e.confirmed).length};
  }
  return result;
}

export function incomeForCardLimit(rows, currency, salaryOnly) {
  const eligible = (rows || []).filter(r => currencyOf(r) === currency && financialKind(r) === 'INCOME');
  const salaryCategory = row => /^(sueldo(s)?|haberes|salario(s)?|remuneraci[oó]n(es)?)\b/i.test(String(row.categoria_nombre || row.categorias?.nombre || '').trim());
  return money(eligible.filter(r => !salaryOnly || salaryCategory(r)).reduce((n,r) => n + Math.abs(nativeAmount(r)),0));
}

export function assessCardLimit(summary, rows, settings = {}, currency = 'ARS', officialRate = null) {
  const pct = Math.min(100,Math.max(1,Number(settings.topePorcentaje) || 25));
  const key = settings.modo === 'PERSONAL' ? 'own' : 'amount';
  const base = rows == null ? null : incomeForCardLimit(rows,currency,settings.baseIngreso==='SUELDO');
  const usd = summary?.USD?.[key] || 0;
  const needsQuote = currency === 'ARS' && usd !== 0;
  const validQuote = Number(officialRate) > 0 && Number.isFinite(Number(officialRate));
  const amount = needsQuote && !validQuote ? null : currency === 'USD' ? usd : money((summary?.ARS?.[key] || 0) + usd * (validQuote ? Number(officialRate) : 0));
  const limit = base == null || base <= 0 ? null : money(base * pct/100);
  const evaluated = amount != null && limit != null && limit > 0;
  const ratio = evaluated ? amount/limit : null;
  return {pct,base,amount,limit,ratio,available:evaluated?money(limit-amount):null,
    usedPct:evaluated?100*amount/base:null,reason:rows==null?'loading':base<=0?'no-income':amount==null?'no-quote':null,
    convertedUsd:needsQuote && validQuote ? usd : 0};
}
