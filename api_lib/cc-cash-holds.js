import { money, sharedBalance } from '../shared/finance.js';
import { readInBatches } from './read-all.js';
import { getCcSettlements } from './cc-settlements.js';

// Opt-in only: card/ledger-linked expenses already reduce available money.
export function ccCashHold(row, preferences) {
  const id = row.id_cc_consumo;
  if (!Object.hasOwn(preferences?.cc_cash_holds ?? {}, id) ||
      preferences.cc_cash_holds[id] !== true ||
      Object.hasOwn(preferences?.cc_settlements ?? {}, id)) return 0;
  return Math.max(0, sharedBalance(row.importe, row.porcentaje_imputado, row.pagador).balance);
}

export async function monthlyCcCashHolds(db, userId, accounts, from, to, preferences) {
  const ids = Object.keys(preferences?.cc_cash_holds ?? {}).filter(id =>
    preferences.cc_cash_holds[id] === true && !Object.hasOwn(preferences?.cc_settlements ?? {}, id));
  const totals = new Map();
  if (!accounts.length || !ids.length) return totals;
  const rows = await readInBatches(ids, batch => db.from('cc_consumos')
    .select('id_cc_consumo,id_cuenta_principal,fecha,importe,porcentaje_imputado,pagador')
    .eq('user_id', userId).in('id_cuenta_principal', accounts).in('id_cc_consumo', batch)
    .gte('fecha', from).lte('fecha', to).order('id_cc_consumo'));
  for (const row of rows) {
    const key = `${row.id_cuenta_principal}:${row.fecha.slice(0, 7)}`;
    totals.set(key, money((totals.get(key) ?? 0) + ccCashHold(row, preferences)));
  }
  return totals;
}

// Called inside the same per-owner transaction as the expense write.
export async function setCcCashHolds(db, userId, ids, enabled) {
  if (enabled === undefined) return;
  const { preferences } = await getCcSettlements(db, userId);
  const current = preferences.cc_cash_holds ?? {};
  if (ids.every(id => (Object.hasOwn(current, id) && current[id] === true) === enabled)) return;
  const holds = { ...current };
  for (const id of ids) {
    if (enabled) holds[id] = true;
    else delete holds[id];
  }
  const result = await db.from('perfiles_usuario').upsert({
    id: userId, preferencias: { ...preferences, cc_cash_holds: holds }, updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (result.error) throw result.error;
}
