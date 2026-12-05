import crypto from 'node:crypto';

// Old plans did not have item IDs. Derive stable IDs on reads, without writes.
export function scenarioItems(plan={}) {
  return (plan.scenarios||[]).map((s,index)=>({...s,id:s.id || 'legacy-'+crypto.createHash('sha256').update(JSON.stringify([index,s.description,s.amount])).digest('hex').slice(0,32)}));
}
