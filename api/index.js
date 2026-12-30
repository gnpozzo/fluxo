import accountTransfers from '../api_controllers/accountTransfers.js';
import { salaryCalculatorBase } from '../api_controllers/salaryCalculatorBase.js';
import getFinancialPlan from '../api_controllers/getFinancialPlan.js';
import admin_confirmPlannedExpense from '../api_controllers/admin_confirmPlannedExpense.js';
import admin_saveFinancialPlan from '../api_controllers/admin_saveFinancialPlan.js';
import createMovimientosBatch from '../api_controllers/createMovimientosBatch.js';
import admin_deleteAhorroSubcuenta from '../api_controllers/admin_deleteAhorroSubcuenta.js';
import admin_deleteCategoria from '../api_controllers/admin_deleteCategoria.js';
import admin_deleteCtaCorrienteUsuario from '../api_controllers/admin_deleteCtaCorrienteUsuario.js';
import admin_deleteCuentaPrincipal from '../api_controllers/admin_deleteCuentaPrincipal.js';
import admin_deleteTarjeta from '../api_controllers/admin_deleteTarjeta.js';
import admin_getAhorroSubcuentas from '../api_controllers/admin_getAhorroSubcuentas.js';
import admin_getCategorias from '../api_controllers/admin_getCategorias.js';
import admin_getCtaCorrienteUsuarios from '../api_controllers/admin_getCtaCorrienteUsuarios.js';
import admin_getCuentasPrincipales from '../api_controllers/admin_getCuentasPrincipales.js';
import admin_getTarjetas from '../api_controllers/admin_getTarjetas.js';
import admin_saveAhorroSubcuenta from '../api_controllers/admin_saveAhorroSubcuenta.js';
import admin_saveCategoria from '../api_controllers/admin_saveCategoria.js';
import admin_saveCtaCorrienteUsuario from '../api_controllers/admin_saveCtaCorrienteUsuario.js';
import admin_saveCuentaPrincipal from '../api_controllers/admin_saveCuentaPrincipal.js';
import admin_saveTarjeta from '../api_controllers/admin_saveTarjeta.js';
import createAhorro from '../api_controllers/createAhorro.js';
import createConsumoCC from '../api_controllers/createConsumoCC.js';
import createConsumoTC from '../api_controllers/createConsumoTC.js';
import createInversion from '../api_controllers/createInversion.js';
import createMovimiento from '../api_controllers/createMovimiento.js';
import deleteAhorro from '../api_controllers/deleteAhorro.js';
import deleteConsumoCC from '../api_controllers/deleteConsumoCC.js';
import deleteConsumoTC from '../api_controllers/deleteConsumoTC.js';
import deleteInversion from '../api_controllers/deleteInversion.js';
import deleteMovimiento from '../api_controllers/deleteMovimiento.js';
import getAhorros from '../api_controllers/getAhorros.js';
import getConfig from '../api_controllers/getConfig.js';
import getConsumosCC from '../api_controllers/getConsumosCC.js';
import getConsumosTC from '../api_controllers/getConsumosTC.js';
import getDashboardData from '../api_controllers/getDashboardData.js';
import getDolarCotizaciones from '../api_controllers/getDolarCotizaciones.js';
import getInitialData from '../api_controllers/getInitialData.js';
import getMarketData from '../api_controllers/getMarketData.js';
import getNotificaciones from '../api_controllers/getNotificaciones.js';
import getPortfolio from '../api_controllers/getPortfolio.js';
import getProyeccionTC from '../api_controllers/getProyeccionTC.js';
import getUserInfo from '../api_controllers/getUserInfo.js';
import updateAhorro from '../api_controllers/updateAhorro.js';
import updateConsumoCC from '../api_controllers/updateConsumoCC.js';
import updateConsumoCCSettlement from '../api_controllers/updateConsumoCCSettlement.js';
import updateConsumoTC from '../api_controllers/updateConsumoTC.js';
import updateMovimiento from '../api_controllers/updateMovimiento.js';
import telegramWebhook from '../api_controllers/telegramWebhook.js';
import sendReminders from '../api_controllers/sendReminders.js';
import parseStatement from '../api_controllers/parseStatement.js';
import aiAdvisor from '../api_controllers/aiAdvisor.js';
import admin_getRecordatorios from '../api_controllers/admin_getRecordatorios.js';
import admin_saveRecordatorio from '../api_controllers/admin_saveRecordatorio.js';
import admin_deleteRecordatorio from '../api_controllers/admin_deleteRecordatorio.js';
import togglePago from '../api_controllers/togglePago.js';
import searchTickers from '../api_controllers/searchTickers.js';
import admin_saveUserPreferences from '../api_controllers/admin_saveUserPreferences.js';
import { authenticateUser } from '../api_lib/auth.js';
import { atomicRequest } from '../api_lib/transaction.js';
import { validateFinancialInput, inputError, isWriteEndpoint } from '../api_lib/validation.js';


async function dispatch(req, res) {
  try {
    const endpoint = req.query?.endpoint || req.url.split('?')[0].split('/').pop();
    
    switch(endpoint) {
      case 'createAccountTransfer':
      case 'updateAccountTransfer':
      case 'deleteAccountTransfer': return await accountTransfers(req,res);
      case 'getSalaryCalculatorBase': return await salaryCalculatorBase(req,res);
      case 'admin_saveSalaryCalculatorBase': return await salaryCalculatorBase(req,res,true);
      case 'getFinancialPlan': return await getFinancialPlan(req,res);
      case 'admin_confirmPlannedExpense': return await admin_confirmPlannedExpense(req,res);
      case 'admin_saveFinancialPlan': return await admin_saveFinancialPlan(req,res);
      case 'admin_deleteAhorroSubcuenta': return await admin_deleteAhorroSubcuenta(req, res);
      case 'admin_deleteCategoria': return await admin_deleteCategoria(req, res);
      case 'admin_deleteCtaCorrienteUsuario': return await admin_deleteCtaCorrienteUsuario(req, res);
      case 'admin_deleteCuentaPrincipal': return await admin_deleteCuentaPrincipal(req, res);
      case 'admin_deleteTarjeta': return await admin_deleteTarjeta(req, res);
      case 'admin_getAhorroSubcuentas': return await admin_getAhorroSubcuentas(req, res);
      case 'admin_getCategorias': return await admin_getCategorias(req, res);
      case 'admin_getCtaCorrienteUsuarios': return await admin_getCtaCorrienteUsuarios(req, res);
      case 'admin_getCuentasPrincipales': return await admin_getCuentasPrincipales(req, res);
      case 'admin_getTarjetas': return await admin_getTarjetas(req, res);
      case 'admin_saveAhorroSubcuenta': return await admin_saveAhorroSubcuenta(req, res);
      case 'admin_saveCategoria': return await admin_saveCategoria(req, res);
      case 'admin_saveCtaCorrienteUsuario': return await admin_saveCtaCorrienteUsuario(req, res);
      case 'admin_saveCuentaPrincipal': return await admin_saveCuentaPrincipal(req, res);
      case 'admin_saveTarjeta': return await admin_saveTarjeta(req, res);
      case 'createAhorro': return await createAhorro(req, res);
      case 'createConsumoCC': return await createConsumoCC(req, res);
      case 'createConsumoTC': return await createConsumoTC(req, res);
      case 'createInversion': return await createInversion(req, res);
      case 'createMovimientosBatch': return await createMovimientosBatch(req,res);
      case 'createMovimiento': return await createMovimiento(req, res);
      case 'deleteAhorro': return await deleteAhorro(req, res);
      case 'deleteConsumoCC': return await deleteConsumoCC(req, res);
      case 'deleteConsumoTC': return await deleteConsumoTC(req, res);
      case 'deleteInversion': return await deleteInversion(req, res);
      case 'deleteMovimiento': return await deleteMovimiento(req, res);
      case 'getAhorros': return await getAhorros(req, res);
      case 'getConfig': return await getConfig(req, res);
      case 'getConsumosCC': return await getConsumosCC(req, res);
      case 'getConsumosTC': return await getConsumosTC(req, res);
      case 'getDashboardData': return await getDashboardData(req, res);
      case 'getDolarCotizaciones': return await getDolarCotizaciones(req, res);
      case 'getInitialData': return await getInitialData(req, res);
      case 'getMarketData': return await getMarketData(req, res);
      case 'getNotificaciones': return await getNotificaciones(req, res);
      case 'getPortfolio': return await getPortfolio(req, res);
      case 'getProyeccionTC': return await getProyeccionTC(req, res);
      case 'getUserInfo':
      case 'api_getUserInfo': return await getUserInfo(req, res);
      case 'updateAhorro': return await updateAhorro(req, res);
      case 'updateConsumoCC': return await updateConsumoCC(req, res);
      case 'updateConsumoCCSettlement': return await updateConsumoCCSettlement(req, res);
      case 'updateConsumoTC': return await updateConsumoTC(req, res);
      case 'updateMovimiento': return await updateMovimiento(req, res);
      case 'telegramWebhook': return await telegramWebhook(req, res);
      case 'sendReminders': return await sendReminders(req, res);
      case 'parseStatement': return await parseStatement(req, res);
      case 'admin_getRecordatorios': return await admin_getRecordatorios(req, res);
      case 'admin_saveRecordatorio': return await admin_saveRecordatorio(req, res);
      case 'admin_deleteRecordatorio': return await admin_deleteRecordatorio(req, res);
      case 'aiAdvisor': return await aiAdvisor(req, res);
      case 'togglePago':
      case 'api_togglePago': return await togglePago(req, res);
      case 'searchTickers':
      case 'api_searchTickers': return await searchTickers(req, res);
      case 'admin_saveUserPreferences':
      case 'api_admin_saveUserPreferences': return await admin_saveUserPreferences(req, res);

      default:
        return res.status(404).json({ success: false, error: 'Endpoint not found: ' + endpoint });
    }
  } catch (err) {
    console.error('[API Router Error]', err);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}

export default async function handler(req,res) {
  const endpoint=(req.query?.endpoint || req.url.split('?')[0].split('/').pop()).replace(/^api_/,'');
  req.query={...req.query,endpoint};
  if (endpoint === 'getSalaryCalculatorBase' || endpoint === 'admin_saveSalaryCalculatorBase') res.setHeader('Cache-Control', 'no-store');
  try {
    const publicEndpoints=['getConfig','telegramWebhook','sendReminders'];
    if (!publicEndpoints.includes(endpoint) && !await authenticateUser(req,res)) return;
    const writes=isWriteEndpoint(endpoint);
    if(writes) {
      if(req.method!=='POST') return res.status(405).json({success:false,error:'Method Not Allowed'});
      let body=req.body; if(typeof body==='string') { try { body=JSON.parse(body); } catch { return res.status(400).json({success:false,error:'JSON inválido.'}); } }
      req.body=body;
      const args=Array.isArray(body)?body:(body?.args || [body]);
      for(const item of args) if(item && typeof item==='object') { try{validateFinancialInput(item)}catch(error){error.status ||=400; throw error;} }
      if(/^create(Movimiento|Ahorro|ConsumoCC|ConsumoTC|Inversion)$/.test(endpoint)) {
        const input=args[0];
        const rows=input?.batch ? input.consumos : [input];
        if(!Array.isArray(rows)||!rows.length) throw inputError('Faltan los datos de la operación.');
        for(const row of rows) {
          if(!row?.fecha || (endpoint!=='createInversion' && row.importe===undefined)) throw inputError('Fecha e importe son obligatorios.');
        }
      }
      return await atomicRequest(req,res,dispatch,endpoint);
    }
    if(Array.isArray(req.body) && req.body.length===1 && Array.isArray(req.body[0])) req.body=req.body[0];
    return await dispatch(req,res);
  } catch(error) {
    console.error('[API]',endpoint,error.message);
    return res.status(error.status || 500).json({success:false,error:error.status ? error.message : 'No se pudo completar la operación.'});
  }
}
