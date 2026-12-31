import { enhanceView } from './Presentation.js';

const settingsRecoveryParam = 'fluxo-reabrir-config';
const retryingSettings = new URL(window.location.href).searchParams.has(settingsRecoveryParam);
let refreshingSettings = false;

export function resumeSettingsAfterRefresh() {
  if (!retryingSettings) return;
  const url = new URL(window.location.href);
  url.searchParams.delete(settingsRecoveryParam);
  window.history.replaceState(window.history.state, '', url);
  window.App.Modules.admin.cargar();
}

function recoverSettingsImport(error) {
  const failedAsset = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i
    .test(error.message);
  if (!failedAsset) return false;
  if (refreshingSettings) return true;
  if (retryingSettings || navigator.onLine === false || document.querySelector('.modal-open')) return false;

  refreshingSettings = true;
  const url = new URL(window.location.href);
  url.searchParams.set(settingsRecoveryParam, '1');
  window.location.replace(url.href);
  return true;
}
export function lazyModule(id, loader, exportName) {
  let instance, pending;
  const load=async()=>{
    if(!pending) pending=loader().then(exports=>{
      instance=new exports[exportName]();
      const build=instance._buildVista.bind(instance);
      instance._buildVista=(...args)=>{const result=build(...args);enhanceView(document.getElementById(instance.vistaId),id);return result;};
      instance.init();
      return instance;
    }).catch(error=>{pending=null;throw error;});
    return pending;
  };
  return new Proxy({}, { get(_target,property) {
    if(property==='moduleId') return id;
    if(property==='init') return ()=>{};
    if(property==='destruir') return ()=>instance?.destruir();
    if(property==='load') return load;
    if(property==='then') return undefined;
    return (...args)=>load().then(module=>module[property](...args)).catch(error=>{
      console.error('[Module]',id,error.message);
      if (id === 'admin' && property === 'cargar' && recoverSettingsImport(error)) return false;
      window.App.Toast?.error('No se pudo abrir el módulo. Volvé a intentarlo.');
      return false;
    });
  }});
}
