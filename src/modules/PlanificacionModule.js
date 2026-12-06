import { mountPlanner } from '../core/FinancialPlanner.js';
export class PlanificacionModule {
  get vistaId(){return 'vista-planificacion';}
  init(){}
  destruir(){}
  _buildVista(){mountPlanner(document.getElementById(this.vistaId));}
  cargar(){this._buildVista();document.querySelector('#vista-planificacion .planning-panel')?.dispatchEvent(new Event('planning:refresh'));}
}
