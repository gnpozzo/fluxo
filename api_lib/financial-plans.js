import crypto from 'node:crypto';

// Old plans did not have item IDs. Derive stable IDs on reads, without writes.
export function scenarioItems(plan={}) {
  return (plan.scenarios||[]).map((s,index)=>({...s,id:s.id || 'legacy-'+crypto.createHash('sha256').update(JSON.stringify([index,s.description,s.amount])).digest('hex').slice(0,32)}));
}

// Expand virtual purchases by maturity only on reads. The final installment absorbs rounding.
export function virtualExpenses(plans,account,currency,month) {
  const prefix=`${account}:${currency}:`,target=Number(month.slice(0,4))*12+Number(month.slice(5,7));
  return Object.entries(plans).filter(([key])=>key.startsWith(prefix)).flatMap(([key,plan])=>{
    const origin=key.slice(prefix.length),start=Number(origin.slice(0,4))*12+Number(origin.slice(5,7)),index=target-start;
    return scenarioItems(plan).flatMap(item=>{
      const count=Number(item.installments||1);
      if(!Number.isInteger(count)||count<1||count>120||index<0||index>=count)return [];
      const cents=Math.round(Number(item.amount||0)*100),part=Math.floor(cents/count);
      return [{...item,origin,installments:count,installment:index+1,totalAmount:item.amount,amount:(index===count-1?cents-part*(count-1):part)/100}];
    });
  });
}
