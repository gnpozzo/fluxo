import { mountSalaryCalculator } from './SalaryCalculator.js';
export class PlanificacionModule {
  get vistaId(){return 'vista-planificacion';}
  init(){}
  destruir(){}
  _buildVista(){
    const root = document.getElementById(this.vistaId);
    if (!root) return;
    mountSalaryCalculator(root);
  }
  cargar(){this._buildVista();}
}
