import { mountPlanner } from '../core/FinancialPlanner.js';
import { mountSalaryCalculator } from './SalaryCalculator.js';
export class PlanificacionModule {
  get vistaId(){return 'vista-planificacion';}
  init(){}
  destruir(){}
  _buildVista(){
    const root = document.getElementById(this.vistaId);
    if (!root) return;
    mountPlanner(root);
    mountSalaryCalculator(root);
  }
  cargar(){this._buildVista();document.querySelector('#vista-planificacion .planning-panel')?.dispatchEvent(new Event('planning:refresh'));}
}
