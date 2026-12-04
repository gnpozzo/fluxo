export function settingKey(name) { return `${name}:${App.Store.cuenta}:${App.Store.globalCurrency || 'ARS'}`; }

export function readSetting(name) {
  const saved=App.Store.preferencias?.[settingKey(name)];
  if(saved) return saved;
  // Preserve the old device preference as a fallback until the next explicit save.
  try {return JSON.parse(localStorage.getItem(`fluxo_${name}:`+(App.Auth?.user?.id||'anonymous')) || 'null');} catch {return null;}
}

export async function saveSetting(name,value) {
  const identity=App.Auth?.user?.id;
  if(!['meta_ahorro','tope_tc'].includes(name) || !value || typeof value!=='object') throw new Error('Preferencia inválida.');
  if(name==='meta_ahorro') {
    if(!Number.isFinite(Number(value.montoObjetivo)) || Number(value.montoObjetivo)<=0 || (value.fechaLimite && !/^\d{4}-\d{2}-\d{2}$/.test(value.fechaLimite))) throw new Error('Revisá importe y fecha del objetivo.');
    value={titulo:String(value.titulo||'Objetivo de ahorro').slice(0,160),montoObjetivo:Number(value.montoObjetivo),fechaLimite:value.fechaLimite||null,margenLibreMensual:Number(value.margenLibreMensual)||null,idSubcuenta:value.idSubcuenta||null};
  } else if(!Number.isFinite(Number(value.topePorcentaje)) || Number(value.topePorcentaje)<1 || Number(value.topePorcentaje)>100) throw new Error('El límite debe estar entre 1% y 100%.');
  const key=settingKey(name);
  const response=await App.API.fetch('/api/admin_saveUserPreferences',{body:{preferencias:{[key]:value}}});
  if(!response.success) throw new Error(response.error || 'No se pudo guardar la preferencia.');
  if(identity===App.Auth?.user?.id) App.Store.setPreferencias(response.preferencias || {...App.Store.preferencias,[key]:value});
  return value;
}
