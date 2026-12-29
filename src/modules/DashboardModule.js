import { mountSpendingLimits } from '../core/SpendingLimits.js';
import { openAccountOverview } from '../core/AccountOverview.js';
import { readSetting, saveSetting } from '../core/FinancialSettings.js';
import { financialKind } from '../../shared/financial-model.js';
import { dashboardCurrencyView } from '../../shared/dashboard-currency.js';
import { dashboardProjection } from '../../shared/dashboard-projection.js';
import { chartFont } from '../core/DesignSystem.js';
import { operationInfo, operationBadge, paymentStatus, togglePayment } from '../core/OperationPresentation.js';
import { ChartFilters, monthKey, movementDimensions, filteredEvolution } from '../core/ChartFilters.js';
'use strict';
import Chart from 'chart.js/auto';
/* ============================================================
   module-dashboard.html — v6.0.0
   Dashboard unificado One-Page App.
   Muestra KPIs globales, acordeón de movimientos,
   tarjetas de crédito con modales, gastos compartidos y ahorro.
   ============================================================ */

export class DashboardModule extends BaseModule {

  #cross = new ChartFilters(() => { this.#renderMovimientos(); this.#renderMoneyFlowChart(); this.#renderTopCategoriesWidget(); this.#cross.status(document.getElementById(this.vistaId)); });
  get moduleId() { return 'dashboard'; }
  get vistaId()  { return 'vista-dashboard'; }

  get _createEndpoint() { return null; }
  get _updateEndpoint() { return null; }
  get _deleteEndpoint() { return null; }

  #movData     = [];
  #viewMode = 'detail'; // 'portfolio' | 'detail'
  #movFilter = 'ALL'; // 'ALL' | 'INGRESO' | 'EGRESO'
  #movSearch = '';
  #selectedMovCategoria = 'ALL';
  #selectedMovMedio = 'ALL';
  #moneyFlowChartInstance = null;
  #categoriesDonutInstance = null;
  #evolucionMode = 'ingresos_vs_gastos'; // 'ingresos_vs_gastos' | 'balance'
  #donutMetric = 'gastos'; // 'gastos' | 'ingresos'
  #ahorroTotal = 0;
  #inversionesTotal = 0;
  #metaAhorro = null;
  #topeTC = null;
  #tcConsumosSubtotal = 0;
  #evolucionMensual = [];
  #historyMovs = [];
  #moneyFlowPeriod = '6M'; // '6M' | '12M' | 'YTD'
  #kpisData = {};
  #lastRender = null;

  get movData() { return this.#movData; }

  // --- SECCIÓN 1: CICLO DE VIDA ---

  init() {
    this._buildVista();
    this._bindListeners();
    this._subscribeEvents();
    App.log('DashboardModule', 'init', 'Dashboard unificado iniciado');
  }

  destruir() {
    this.#moneyFlowChartInstance?.destroy();
    this.#categoriesDonutInstance?.destroy();
    super.destruir();
  }

  async cargar() {
    await this.#cargarDetail();
  }

  async #cargarPortfolio() {
    const cuentas = App.Store.cuentas;
    const mes = App.Store.mes;
    if (!cuentas.length || !mes) return;

    // Show portfolio, hide detail
    const pEl = document.getElementById('dash-portfolio-view');
    const dEl = document.getElementById('dash-detail-view');
    if (pEl) pEl.style.display = '';
    if (dEl) dEl.style.display = 'none';

    const { fechaInicio, fechaFin } = this.#calcFechas(mes);
    const grid = document.getElementById('dash-portfolio-grid');
    if (!grid) return;

    const ICON_SVG = {
      home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      briefcase: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
      wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>',
      piggy: '<circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/>',
      building: '<rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><path d="M9 22v-4h6v4"/>',
      user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"/>',
      star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'
    };

    grid.innerHTML = cuentas.map(c => {
      const iconSvg = ICON_SVG[c.icono] || ICON_SVG.home;
      return `
      <div class="portfolio-card" data-cuenta-id="${c.id_cuenta_principal}">
        <div class="portfolio-card-header">
          <span class="portfolio-card-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${iconSvg}</svg>
          </span>
          <span class="portfolio-card-name">${App.Utils.escapeHtml(c.nombre)}</span>
        </div>
        <div class="portfolio-card-kpis">
          <div class="portfolio-kpi">
            <span class="portfolio-kpi-label">Ingresos</span>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="portfolio-kpi-icon kpi-green"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg></span>
              <span class="portfolio-kpi-val positivo" id="pf-ing-${c.id_cuenta_principal}">—</span>
            </div>
          </div>
          <div class="portfolio-kpi">
            <span class="portfolio-kpi-label">Gastos</span>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="portfolio-kpi-icon kpi-red"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg></span>
              <span class="portfolio-kpi-val negativo" id="pf-egr-${c.id_cuenta_principal}">—</span>
            </div>
          </div>
          <div class="portfolio-kpi portfolio-kpi-balance">
            <span class="portfolio-kpi-label">Balance</span>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="portfolio-kpi-icon kpi-blue"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></span>
              <span class="portfolio-kpi-val" id="pf-bal-${c.id_cuenta_principal}">—</span>
            </div>
          </div>
        </div>
        <div class="portfolio-card-footer">Ver detalle →</div>
      </div>`;
    }).join('');

    // Bind click
    grid.querySelectorAll('.portfolio-card').forEach(card => {
      card.addEventListener('click', () => {
        const cid = card.dataset.cuentaId;
        this.#enterDetailMode(cid);
      });
    });

    // Load KPIs for each account in parallel
    cuentas.forEach(async (c) => {
      try {
        const resp = await App.API.swr(
          'api_getDashboardData',
          [c.id_cuenta_principal, fechaInicio, fechaFin, c.requiere_ajuste_cc_tc ?? false],
          App.API.defaultTtl
        );
        const d = resp.data;
        if (d?.success) {
          const ingEl = document.getElementById(`pf-ing-${c.id_cuenta_principal}`);
          const egrEl = document.getElementById(`pf-egr-${c.id_cuenta_principal}`);
          const balEl = document.getElementById(`pf-bal-${c.id_cuenta_principal}`);
          if (ingEl) ingEl.textContent = App.Utils.formatearMoneda(d.kpis.ingresos);
          if (egrEl) egrEl.textContent = App.Utils.formatearMoneda(d.kpis.egresos);
          if (balEl) {
            balEl.textContent = App.Utils.formatearMoneda(d.kpis.resultado);
            balEl.className = 'portfolio-kpi-val' + (d.kpis.resultado > 0 ? ' positivo' : d.kpis.resultado < 0 ? ' negativo' : '');
          }
        }
      } catch (_) {}
    });
  }

  #enterDetailMode(cuentaId) {
    this.#viewMode = 'detail';
    const sel = document.getElementById('selector-cuenta');
    if (sel) sel.value = cuentaId;
    const pEl = document.getElementById('dash-portfolio-view');
    const dEl = document.getElementById('dash-detail-view');
    if (pEl) pEl.style.display = 'none';
    if (dEl) dEl.style.display = '';
    this.#renderDetailNav(cuentaId);
    if (App.Store.cuenta !== cuentaId) {
      App.Store.setCuenta(cuentaId);
    } else {
      this.#cargarDetail();
    }
    App.updateAccountSelectorVisibility();
  }

  #exitToPortfolio() {
    this.#viewMode = 'portfolio';
    this.#cargarPortfolio();
    App.updateAccountSelectorVisibility();
  }

  #renderDetailNav(cuentaId) {
    const nav = document.getElementById('dash-detail-nav');
    if (!nav) return;
    const cuentas = App.Store.cuentas;
    const current = cuentas.find(c => c.id_cuenta_principal === cuentaId);

    nav.innerHTML = `
      <button class="btn btn-ghost btn-sm dash-back-btn" id="dash-back-portfolio">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Portfolio
      </button>
      <div class="dash-detail-nav-center">
        <span class="dash-detail-nav-title">${App.Utils.escapeHtml(current?.nombre || '')}</span>
      </div>
    `;

    // Bind nav events
    document.getElementById('dash-back-portfolio')?.addEventListener('click', () => this.#exitToPortfolio());
  }

  async #cargarDetail() {
    const { cuenta, mes } = App.Store;
    if (!cuenta || !mes) return;

    // Reuse the app's quote cache, refreshing it on navigation without blocking the ledger.
    if (App.Store.globalCurrency === 'ARS') {
      const update = data => {
        const official = data?.success && data.oficial;
        if (official) App.Store.setDolarOficial(official.venta, official.fechaActualizacion);
      };
      App.API.swr('api_getDolarCotizaciones', [], 10 * 60_000, update)
        .then(({ data }) => update(data))
        .catch(() => { /* no rate: show the native ARS balance with a warning */ });
    }

    const { fechaInicio, fechaFin } = this.#calcFechas(mes);
    const cuentaObj      = App.Store.cuentas.find(c => c.id_cuenta_principal === cuenta);
    const requiereAjuste = cuentaObj?.requiere_ajuste_cc_tc ?? false;

    // Toggle detailed module card scorecards based on active settings
    const cardTarjetas = document.getElementById('dash-card-tarjetas');
    const cardCC = document.getElementById('dash-card-cc');
    const cardAhorro = document.getElementById('dash-card-ahorro');
    const cardInversiones = document.getElementById('dash-card-inversiones');

    const hasTarjetas = cuentaObj?.modulo_tarjetas_activo ?? (window._appTarjetas || []).some(t => t.id_cuenta_principal === cuentaObj?.id_cuenta_principal);
    const hasAhorro = cuentaObj?.modulo_ahorro_activo ?? (window._appSubcuentas || []).some(s => s.id_cuenta_principal === cuentaObj?.id_cuenta_principal);

    if (cardTarjetas) cardTarjetas.style.display = hasTarjetas ? '' : 'none';
    if (cardCC) cardCC.style.display = (cuentaObj?.modulo_cc_activo ?? true) ? '' : 'none';
    if (cardAhorro) cardAhorro.style.display = hasAhorro ? '' : 'none';
    if (cardInversiones) cardInversiones.style.display = (cuentaObj?.modulo_inversiones_activo ?? true) ? '' : 'none';

    this.#mostrarKpiSkeletons();

    try {
      const resp = await App.API.swr(
        'api_getDashboardData',
        [cuenta, fechaInicio, fechaFin, requiereAjuste],
        App.API.defaultTtl,
        (freshData) => { if (App.Store.cuenta===cuenta && App.Store.mes===mes && freshData?.success) this._render(freshData); }
      );
      if(App.Store.cuenta!==cuenta || App.Store.mes!==mes) return;
      this._render(resp.data);

      if (hasTarjetas) {
        this.#loadTarjetas(cuenta, fechaInicio, fechaFin);
      }
      if (cuentaObj?.modulo_cc_activo) {
        this.#loadCC(cuenta, fechaInicio, fechaFin);
      }
      if (hasAhorro) {
        this.#loadAhorro(cuenta, fechaInicio, fechaFin);
      }
      if (cuentaObj?.modulo_inversiones_activo) {
        this.#loadInversiones(cuenta);
      }
    } catch (err) {
      App.error('DashboardModule', 'cargar', 'Error', err);
      App.Toast.error('Error al cargar dashboard: ' + (err.message || 'Error desconocido'));
    }
  }

  // --- SECCIÓN 2: RENDER PRINCIPAL ---

  _render(data) {
    this.#cross.resetContext([App.Store.cuenta, App.Store.mes, App.Store.globalCurrency].join(':'));
    this.#cross.status(document.getElementById(this.vistaId));
    if (!data?.success) return;

    const currency = App.Store.globalCurrency || 'ARS';
    const format=value=>App.Utils.formatearMonedaNativa(value,currency);
    const quote = App.Store.officialQuote;
    const view = dashboardCurrencyView(data, currency, quote?.rate);
    const kpis = { ...view.kpis, egresos: -view.kpis.egresos };
    mountSpendingLimits(document.getElementById('dash-spending-limits'), view.rows, view.usdCardTotal>0 && view.convertedCount===0);
    this.#lastRender = { cuenta: App.Store.cuenta, mes: App.Store.mes, data };

    const saldoValEl = document.getElementById('dash-saldo-val');
    const convValEl = document.getElementById('dash-conversion-val');
    if(data.kpisPorMoneda?.USD && convValEl) {
      const usd=data.kpisPorMoneda.USD;
      convValEl.dataset.saldoUsd='USD '+Number(usd.resultado).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    }
    const breakdownIngresosEl = document.getElementById('dash-breakdown-ingresos');
    const breakdownEgresosEl = document.getElementById('dash-breakdown-egresos');

    const plan = App.Store.preferencias?.financial_plans?.[`${App.Store.cuenta}:${currency}:${App.Store.mes}`];
    const projection = dashboardProjection(kpis, plan?.reserve);
    if (saldoValEl) {
      saldoValEl.textContent = format(projection.projected);
      saldoValEl.classList.toggle('negativo', projection.projected < 0);
    }

    if (convValEl) {
      convValEl.textContent = projection.amount
        ? 'Ahorro proyectado: ' + format(projection.amount)
        : 'Sin ahorro proyectado';
      convValEl.classList.toggle('dashboard-saving-tag', projection.amount > 0);
    }
    const controls = document.getElementById('dash-projection-controls');
    if (controls) controls.hidden = document.getElementById('btn-toggle-privacy')?.getAttribute('aria-pressed') === 'true';
    const pendingEl = document.getElementById('dash-projection-pending');
    if (pendingEl) pendingEl.textContent = projection.pendingRefunds
      ? `No incluye ${format(projection.pendingRefunds)} de reintegros pendientes.` : '';
    const wrap = document.getElementById('dash-projection-calc');
    if (wrap) {
      const item = (id, val) => { const el = wrap.querySelector('#' + id); if (el) el.textContent = val; };
      item('dash-calc-ingresos', format(kpis.ingresos));
      item('dash-calc-egresos', format(kpis.egresos));
      item('dash-calc-apartado', format(-projection.netSaved));
      item('dash-calc-restante', format(-projection.remaining));
      item('dash-calc-reintegros', format(-projection.pendingRefunds));
      item('dash-calc-total', format(projection.projected));
      item('dash-calc-fx', !view.usdCardTotal ? '' : view.convertedCount && quote
        ? `Tarjeta en USD ya incluida en egresos: ${App.Utils.formatearMonedaNativa(view.usdCardTotal, 'USD')} → ${format(view.convertedCardTotal)} al oficial venta ${format(quote.rate)}${quote.date ? ' (' + String(quote.date).slice(0, 10) + ')' : ''}.`
        : `No incluye ${App.Utils.formatearMonedaNativa(view.usdCardTotal, 'USD')} de tarjeta: falta cotización oficial.`);
    }

    const simulator = document.getElementById('dash-saving-simulation');
    if (simulator) {
      const context = [App.Store.cuenta, App.Store.mes, currency].join(':');
      const input = simulator.querySelector('input[type="number"]');
      const toggle = simulator.querySelector('input[type="checkbox"]');
      const output = simulator.querySelector('output');
      const refund = simulator.querySelector('#dash-sim-refund');
      if (simulator.dataset.context !== context || simulator.dataset.target !== String(projection.amount)) {
        simulator.open = false;
        input.value = projection.amount;
        toggle.checked = false;
        simulator.dataset.context = context;
        simulator.dataset.target = projection.amount;
      }
      refund.hidden = !projection.pendingRefunds;
      const update = () => {
        if (!input.validity.valid) { output.textContent = 'Revisá el importe'; return; }
        const draft = dashboardProjection(kpis, input.valueAsNumber, !refund.hidden && toggle.checked);
        output.textContent = format(draft.projected);
        output.classList.toggle('negativo', draft.projected < 0);
      };
      input.oninput = toggle.onchange = update;
      update();
    }
    if (breakdownIngresosEl) {
      breakdownIngresosEl.textContent = format(kpis.ingresos);
    }
    if (breakdownEgresosEl) {
      breakdownEgresosEl.textContent = format(kpis.egresos);
    }

    this.#movData = view.rows;
    this.#historyMovs = view.historicalRows;
    this.#evolucionMensual = view.history;
    this.#kpisData = kpis || {};

    // Calculate trends vs previous month from evolucionMensual
    const hist = this.#evolucionMensual;
    const currentMes = App.Store.mes;
    const currIdx = hist.findIndex(h => h.mes === currentMes);
    let prev = null;
    if (currIdx > 0) {
      prev = hist[currIdx - 1];
    } else if (hist.length >= 2) {
      prev = hist[hist.length - 2];
    }

    const ingTrendEl = document.getElementById('dash-ingresos-trend');
    if (ingTrendEl) {
      if (prev && prev.ingresos > 0) {
        const diff = (kpis.ingresos || 0) - prev.ingresos;
        const pct = Math.min(Math.abs((diff / prev.ingresos) * 100), 999).toFixed(1);
        const isUp = diff >= 0;
        ingTrendEl.className = `finset-trend-pill ${isUp ? 'trend-up' : 'trend-down'}`;
        ingTrendEl.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="${isUp ? '18 15 12 9 6 15' : '6 9 12 15 18 9'}"/></svg><span>${isUp ? '+' : '-'}${pct}%</span>`;
      } else {
        ingTrendEl.className = 'finset-trend-pill trend-up';
        ingTrendEl.innerHTML = '<span>Ingresos</span>';
      }
    }

    const gasTrendEl = document.getElementById('dash-gastos-trend');
    if (gasTrendEl) {
      if (prev && prev.egresos > 0) {
        const diff = Math.abs(kpis.egresos || 0) - prev.egresos;
        const pct = Math.min(Math.abs((diff / prev.egresos) * 100), 999).toFixed(1);
        const spentMore = diff > 0;
        gasTrendEl.className = `finset-trend-pill ${spentMore ? 'trend-down' : 'trend-up'}`;
        gasTrendEl.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="${spentMore ? '6 9 12 15 18 9' : '18 15 12 9 6 15'}"/></svg><span>${spentMore ? '+' : '-'}${pct}%</span>`;
      } else {
        gasTrendEl.className = 'finset-trend-pill trend-neutral';
        gasTrendEl.innerHTML = '<span>Gastos</span>';
      }
    }

    // Render FinSet Widgets
    this.#renderMoneyFlowChart();
    this.#renderTopCategoriesWidget();
    this.#renderMovimientos();
    this.#updateMetaKpi();
    this.#updateTcLimitKpi();
    document.querySelector('.planning-panel')?.dispatchEvent(new Event('planning:refresh'));
  }

  // --- SECCIÓN 3: BUILD DOM ---

  _buildVista() {
    const vista = document.getElementById(this.vistaId);
    if (!vista) return;

    vista.innerHTML = `
      <!-- MULTI-ACCOUNT PORTFOLIO VIEW -->
      <div id="dash-portfolio-view" style="display: none;">
        <div class="portfolio-header" style="margin-bottom:20px;">
          <h2 class="portfolio-title" style="font-size:1.4rem;font-weight:800;color:var(--texto);">Mis Cuentas</h2>
          <p class="portfolio-sub" style="font-size:0.85rem;color:var(--texto-3);">Selecciona una cuenta para ver su desglose patrimonial</p>
        </div>
        <div class="portfolio-grid" id="dash-portfolio-grid"></div>
      </div>

      <!-- SINGLE ACCOUNT DETAIL VIEW (FinSet Dashboard Grid) -->
      <div id="dash-detail-view">

        <!-- Navigation back to portfolio when in detail -->
        <div id="dash-detail-nav" class="dash-detail-nav" style="display:none;margin-bottom:18px;"></div>

        <div class="finset-dashboard">

          <div class="dashboard-welcome" id="dashboard-welcome" hidden>
            <div><strong>Tu resumen en 3 pasos</strong><p>Elegí la cuenta y el mes arriba, revisá el disponible proyectado y buscá tus movimientos. Podés volver a esta ayuda cuando quieras.</p></div>
            <button type="button" class="btn btn-ghost" id="dashboard-guide-dismiss">Entendido</button>
          </div>
          <!-- ═══ ROW 1: 4 TOP KPI CARDS ═══ -->
          <div class="finset-kpi-row" id="dash-kpi-grid">

            <!-- Card 1: Resultado del mes -->
            <div class="finset-kpi-card" id="dash-saldo-card">
              <div class="finset-kpi-header">
                <div class="finset-kpi-title-wrap">
                  <div class="finset-kpi-icon icon-navy">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>
                  </div>
                  <span class="finset-kpi-title">Disponible proyectado</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <button class="fhc-visibility-btn" id="btn-toggle-privacy" title="Ocultar/Mostrar saldo" aria-label="Alternar privacidad" aria-pressed="false">
                    <svg id="icon-eye-open" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    <svg id="icon-eye-closed" class="hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  </button>
                  <button class="finset-arrow-btn" id="btn-expand-balance" title="Ver movimientos">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
                  </button>
                </div>
              </div>
              <div class="finset-kpi-value" id="dash-saldo-val">$ 0,00</div>
              <span class="finset-kpi-subtext" id="dash-conversion-val">Disponible después de apartar el ahorro</span>
              <div class="dashboard-projection-controls" id="dash-projection-controls" hidden>
                <p id="dash-projection-pending" class="finset-kpi-subtext"></p>
                <details id="dash-projection-calc">
                  <summary>Ver cálculo</summary>
                  <dl class="dashboard-projection-lines">
                    <div><dt>Ingresos del mes</dt><dd id="dash-calc-ingresos"></dd></div>
                    <div><dt>Gastos del mes</dt><dd id="dash-calc-egresos"></dd></div>
                    <div><dt>Ahorro neto ya apartado</dt><dd id="dash-calc-apartado"></dd></div>
                    <div><dt>Ahorro que falta apartar</dt><dd id="dash-calc-restante"></dd></div>
                    <div><dt>Reintegros aún sin cobrar</dt><dd id="dash-calc-reintegros"></dd></div>
                    <div><dt>Disponible proyectado</dt><dd id="dash-calc-total"></dd></div>
                  </dl>
                  <p class="finset-kpi-subtext" id="dash-calc-fx"></p>
                </details>
                <details id="dash-saving-simulation">
                  <summary>Probar otro ahorro</summary>
                  <label for="dash-sim-target">Ahorro que querés apartar este mes</label>
                  <input class="input" id="dash-sim-target" type="number" min="0" step="0.01" inputmode="decimal" required>
                  <label class="dashboard-projection-refund" id="dash-sim-refund" hidden>
                    <input type="checkbox"> Simular que cobrás el reintegro pendiente
                  </label>
                  <div class="dashboard-projection-lines"><strong>Te quedaría</strong> <output for="dash-sim-target" aria-live="polite"></output></div>
                  <p class="finset-kpi-subtext">Simulación. No guarda cambios ni mueve plata.</p>
                </details>
              </div>
            </div>

            <!-- Card 2: Ingresos Totales -->
            <div class="finset-kpi-card" id="dash-kpi-card-ingresos">
              <div class="finset-kpi-header">
                <div class="finset-kpi-title-wrap">
                  <div class="finset-kpi-icon icon-green">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>
                  </div>
                  <span class="finset-kpi-title">Ingresos Totales</span>
                </div>
                <button class="finset-arrow-btn" id="btn-expand-ingresos" title="Filtrar ingresos">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
                </button>
              </div>
              <div class="finset-kpi-value positivo" id="dash-breakdown-ingresos">$ 0,00</div>
              <div class="finset-kpi-footer">
                <span class="finset-kpi-subtext">Entradas del mes</span>
                <span class="finset-trend-pill trend-up" id="dash-ingresos-trend">
                  <span>Ingresos</span>
                </span>
              </div>
            </div>

            <!-- Card 3: Gastos Totales -->
            <div class="finset-kpi-card" id="dash-kpi-card-gastos">
              <div class="finset-kpi-header">
                <div class="finset-kpi-title-wrap">
                  <div class="finset-kpi-icon icon-red">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/></svg>
                  </div>
                  <span class="finset-kpi-title">Gastos Totales</span>
                </div>
                <button class="finset-arrow-btn" id="btn-expand-gastos" title="Filtrar gastos">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
                </button>
              </div>
              <div class="finset-kpi-value negativo" id="dash-breakdown-egresos">$ 0,00</div>
              <div class="finset-kpi-footer">
                <span class="finset-kpi-subtext">Consumos y débitos</span>
                <span class="finset-trend-pill trend-down" id="dash-gastos-trend">
                  <span>Gastos</span>
                </span>
              </div>
            </div>

          </div>

          <div class="dashboard-context-actions">
            <button type="button" class="btn btn-outline btn-sm" id="dashboard-compare-accounts" hidden>Comparar cuentas</button>
            <button type="button" class="btn btn-ghost btn-sm" id="dashboard-guide-open" aria-controls="dashboard-welcome" aria-expanded="false">? Guía rápida</button>
          </div>
          <section class="finset-card spending-limits" id="dash-spending-limits">
            <div class="planning-heading"><h2 class="finset-card-title">Límites de gastos</h2><button class="btn btn-outline btn-sm spending-limit-edit" type="button">Configurar límites</button></div>
            <p class="planning-note spending-limit-note"></p>
            <div class="spending-limit-list"></div>
          </section>
          <!-- ═══ ROW 2: ANALYTICS & INSIGHTS (Money Flow + Top Categories) ═══ -->
          <div class="finset-grid-2col">

            <!-- Left (60%): Money Flow / Evolución Mensual -->
            <div class="finset-card" id="dash-widget-moneyflow">
              <div class="finset-card-header">
                <div class="finset-card-title-wrap">
                  <h3 class="finset-card-title">Flujo de Fondos</h3>
                  <span class="finset-card-subtitle" id="dash-moneyflow-sub">Evolución histórica últimos 6 meses</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <div class="fintech-pill-switch" id="dash-moneyflow-period">
                    <button class="fintech-pill-btn active" data-period="6M">6M</button>
                    <button class="fintech-pill-btn" data-period="12M">12M</button>
                    <button class="fintech-pill-btn" data-period="YTD">Año actual</button>
                  </div>
                  <div class="fintech-pill-switch" id="dash-moneyflow-switch">
                    <button class="fintech-pill-btn active" data-mode="ingresos_vs_gastos">Ingresos vs Gastos</button>
                    <button class="fintech-pill-btn" data-mode="balance">Balance</button>
                  </div>
                </div>
              </div>
              <div style="position:relative; width:100%; height:230px; margin: 4px 0;">
                <canvas id="dash-moneyflow-canvas"></canvas>
              </div>
              <div class="finset-chart-summary" id="dash-moneyflow-summary"></div>
            </div>

            <!-- Right (40%): Top Categorías (FinSet Side-by-Side) -->
            <div class="finset-card" id="dash-widget-categories">
              <div class="finset-card-header">
                <div class="finset-card-title-wrap">
                  <h3 class="finset-card-title">Top Categorías</h3>
                  <span class="finset-card-subtitle" id="dash-categories-subtitle">Distribución de gastos</span>
                </div>
                <div class="fintech-pill-switch" id="dash-categories-switch">
                  <button class="fintech-pill-btn active" data-metric="gastos">% Gastos</button>
                  <button class="fintech-pill-btn" data-metric="ingresos">% Ingresos</button>
                </div>
              </div>

              <div class="finset-categories-side-wrap">
                <!-- Left: Categories list with % and amount -->
                <div class="fintech-legend-list" id="dash-categories-legend" style="margin-top:0;"></div>

                <!-- Right: Donut Chart with central total -->
                <div class="fintech-donut-wrapper" style="height:180px; margin:0;">
                  <canvas id="dash-categories-donut-canvas"></canvas>
                  <div class="fintech-donut-center" id="dash-categories-donut-center">
                    <span class="fintech-donut-center-label" id="dash-donut-center-label">Total Gastos</span>
                    <span class="fintech-donut-center-val" id="dash-donut-center-val" style="font-size:1.05rem;">$ 0,00</span>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <!-- ═══ ROW 3: OPERATIONS & MODULES (Recent Transactions + Fintech Widgets) ═══ -->
          <div class="finset-grid-2col">

            <!-- Left (60%): Módulo Unificado de Movimientos -->
            <div class="finset-card" id="dash-widget-movimientos">
              <div class="finset-card-header" style="flex-wrap:wrap; gap:12px; align-items:center;">
                <div class="dh-drilldown-left" style="min-width:180px;">
                  <div class="dh-drilldown-badge badge-all" id="dash-mov-badge">
                    <span class="dh-badge-dot"></span>
                    <span class="dh-badge-title" id="dash-mov-title">Todos los Movimientos</span>
                  </div>
                  <div class="dh-drilldown-summary" id="dash-mov-summary">—</div>
                </div>

                <div class="finset-card-actions dh-pills-row" style="margin-left:auto; gap:6px; align-items:center;">
                  <div class="dh-filter-tabs" id="dash-mov-tabs">
                    <button class="dh-tab-btn active" data-filter="ALL" id="dash-mov-tab-all">Todos</button>
                    <button class="dh-tab-btn" data-filter="INGRESO" id="dash-mov-tab-ing">Ingresos</button>
                    <button class="dh-tab-btn" data-filter="EGRESO" id="dash-mov-tab-egr">Gastos</button>
                  </div>

                  <div class="dh-search-box" style="margin:0;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                    <input type="text" id="dash-mov-search" placeholder="Buscar..." class="finset-search-input" style="width:80px;">
                  </div>

                  <select id="dash-mov-cat-filter" class="finset-select-sm" title="Filtrar por categoría">
                    <option value="ALL">Categoría: Todas</option>
                  </select>

                  <select id="dash-mov-medio-filter" class="finset-select-sm" title="Filtrar por tipo de pago">
                    <option value="ALL">Medio: Todos</option>
                  </select>
                </div>
              </div>

              <!-- Lista de movimientos -->
              <div class="dh-drilldown-list dh-side-main" id="dash-mov-list" style="margin-top:12px; max-height:510px; overflow-y:auto; padding-right:4px;">
                <!-- Rendered dynamically -->
              </div>
            </div>

            <!-- Right (40%): Módulos Fintech Rápidos -->
            <div class="finset-card" id="dash-widget-modules">
              <div class="finset-card-header">
                <div class="finset-card-title-wrap">
                  <h3 class="finset-card-title">Módulos Financieros</h3>
                  <span class="finset-card-subtitle">Tarjetas, cuentas y metas activas</span>
                </div>
              </div>

              <div class="finset-modules-stack">

                <!-- 1. Tarjetas de Crédito Bento Widget -->
                <div class="finset-submodule-card" id="dash-card-tarjetas">
                  <div class="fsc-header">
                    <div class="fsc-tag-wrap">
                      <div class="fsc-icon-box icon-blue">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                      </div>
                      <div class="fsc-text-block">
                        <div class="fsc-title">Tarjetas de Crédito</div>
                        <div class="fsc-sub">Consumos y vencimientos</div>
                      </div>
                    </div>
                    <div class="fsc-right-block">
                      <span class="fsc-value" id="dash-tc-total">—</span>
                      <button class="finset-arrow-btn" id="dash-tc-ver-consumos" title="Ver detalle en módulo Tarjetas">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                      </button>
                    </div>
                  </div>

                  <!-- Interactive Plastic Card Carousel -->
                  <div class="bc-preview-wrap" style="padding: 10px 0 6px;">
                    <div class="dash-tc-carousel">
                      <button class="dash-tc-arrow" id="dash-tc-prev" disabled><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
                      <div class="dash-tc-visual" id="dash-tc-visual"></div>
                      <button class="dash-tc-arrow" id="dash-tc-next" disabled><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg></button>
                    </div>
                  </div>
                  <div class="bc-footer" id="dash-tc-subtotal" style="font-family:'Inter',sans-serif;font-size:0.75rem;font-weight:600;color:var(--texto-2);margin-top:4px;">Subtotal: —</div>

                  <!-- Credit card limit tracking (Salud financiera) -->
                  <div class="dash-tc-limit-wrap" id="dash-tc-limit-wrap" style="cursor:pointer;" title="Clic para configurar tu tope de tarjeta de crédito">
                    <div class="dash-tc-limit-header">
                      <span style="color:var(--texto-3);font-size:0.73rem;">Tope TC (<strong id="dash-tc-limit-pct">25%</strong> de ingresos)</span>
                      <span id="dash-tc-limit-status" style="font-weight:700;font-size:0.73rem;color:var(--verde);">En rango</span>
                    </div>
                    <div class="dash-tc-limit-bar-bg">
                      <div class="dash-tc-limit-bar-fill status-ok" id="dash-tc-limit-bar" style="width: 0%;"></div>
                    </div>
                  </div>
                </div>

                <!-- 2. Gastos Compartidos (Cuentas Claras) -->
                <div class="finset-submodule-card" id="dash-card-cc">
                  <div class="fsc-header">
                    <div class="fsc-tag-wrap">
                      <div class="fsc-icon-box icon-purple">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                      </div>
                      <div class="fsc-text-block">
                        <div class="fsc-title">Gastos Compartidos</div>
                        <div class="fsc-sub">Saldo neto a liquidar</div>
                      </div>
                    </div>
                    <div class="fsc-right-block">
                      <span class="fsc-value" id="dash-cc-saldo">—</span>
                      <button class="finset-arrow-btn" id="dash-cc-detail" title="Ver detalle de gastos compartidos">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- 3. Ahorro (Alcancías / Reservas) -->
                <div class="finset-submodule-card" id="dash-card-ahorro">
                  <div class="fsc-header">
                    <div class="fsc-tag-wrap">
                      <div class="fsc-icon-box icon-yellow">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></svg>
                      </div>
                      <div class="fsc-text-block">
                        <div class="fsc-title">Ahorro</div>
                        <div class="fsc-sub">Fondo en alcancías y reservas</div>
                      </div>
                    </div>
                    <div class="fsc-right-block">
                      <span class="fsc-value" id="dash-ahorro-total">—</span>
                      <button class="finset-arrow-btn" id="dash-ahorro-detail" title="Ver alcancías de ahorro">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- 4. Inversiones -->
                <div class="finset-submodule-card" id="dash-card-inversiones">
                  <div class="fsc-header">
                    <div class="fsc-tag-wrap">
                      <div class="fsc-icon-box icon-cyan">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                      </div>
                      <div class="fsc-text-block">
                        <div class="fsc-title">Inversiones</div>
                        <div class="fsc-sub">Cartera viva de activos</div>
                      </div>
                    </div>
                    <div class="fsc-right-block">
                      <span class="fsc-value" id="dash-inversiones-valor">—</span>
                      <button class="finset-arrow-btn" id="dash-inversiones-detail" title="Ver portafolio de inversiones">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                      </button>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>

        </div>
      </div>
    `;
  }

  // --- SECCIÓN 4: LISTENERS ---

  _bindListeners() {
    const guide=document.getElementById('dashboard-welcome');
    const guideOpen=document.getElementById('dashboard-guide-open');
    const guideKey='fluxo_resumen_guide_v1:'+ (App.Auth?.user?.id || 'anonymous');
    const showGuide=show=>{
      if(guide)guide.hidden=!show;
      guideOpen?.setAttribute('aria-expanded',String(show));
    };
    try {showGuide(localStorage.getItem(guideKey)!=='dismissed');}catch {showGuide(false);}
    guideOpen?.addEventListener('click',()=>showGuide(guide.hidden));
    document.getElementById('dashboard-guide-dismiss')?.addEventListener('click',()=>{
      showGuide(false);try{localStorage.setItem(guideKey,'dismissed');}catch{}guideOpen?.focus();
    });
    const compare=document.getElementById('dashboard-compare-accounts');
    if(compare)compare.hidden=App.Store.cuentas.filter(a=>a.activa!==false).length<2;
    compare?.addEventListener('click',openAccountOverview);
    // Privacy Toggle (Eye button)
    let isPrivacyActive = false;
    document.getElementById('btn-toggle-privacy')?.addEventListener('click', (event) => {
      isPrivacyActive = !isPrivacyActive;
      const saldoValEl = document.getElementById('dash-saldo-val');
      const convValEl = document.getElementById('dash-conversion-val');
      const eyeOpen = document.getElementById('icon-eye-open');
      const eyeClosed = document.getElementById('icon-eye-closed');

      eyeOpen?.classList.toggle('hidden', isPrivacyActive);
      eyeClosed?.classList.toggle('hidden', !isPrivacyActive);

      if (isPrivacyActive) {
        saldoValEl?.classList.add('privacy-masked');
        convValEl?.classList.add('privacy-masked');
        document.getElementById('dash-projection-controls')?.setAttribute('hidden','');
        event.currentTarget.setAttribute('aria-pressed','true');
      } else {
        saldoValEl?.classList.remove('privacy-masked');
        convValEl?.classList.remove('privacy-masked');
        document.getElementById('dash-projection-controls')?.removeAttribute('hidden');
        event.currentTarget.setAttribute('aria-pressed','false');
      }
    });

    // KPI Expand Buttons -> Filter Movimientos & Scroll
    const scrollToMov = () => {
      const el = document.getElementById('dash-widget-movimientos');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    document.getElementById('btn-expand-balance')?.addEventListener('click', () => {
      this.#setMovFilter('ALL');
      scrollToMov();
    });
    document.getElementById('btn-expand-ingresos')?.addEventListener('click', () => {
      this.#setMovFilter('INGRESO');
      scrollToMov();
    });
    document.getElementById('btn-expand-gastos')?.addEventListener('click', () => {
      this.#setMovFilter('EGRESO');
      scrollToMov();
    });
    document.getElementById('btn-expand-ahorro')?.addEventListener('click', () => {
      document.querySelector('[data-vista="vista-ahorro"]')?.click();
    });

    // Objetivo de Ahorro modal (Card 4)
    document.getElementById('dash-kpi-card-meta')?.addEventListener('click', () => {
      this.#abrirModalMetaAhorro();
    });
    document.getElementById('btn-edit-meta')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#abrirModalMetaAhorro();
    });

    // Tope TC widget modal
    document.getElementById('dash-tc-limit-wrap')?.addEventListener('click', () => {
      this.#abrirModalTopeTC();
    });

    // Money Flow Period switch (6M / 12M / Año actual)
    document.getElementById('dash-moneyflow-period')?.querySelectorAll('.fintech-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dash-moneyflow-period .fintech-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.#moneyFlowPeriod = btn.dataset.period;
        this.#renderMoneyFlowChart();
      });
    });

    // Money Flow mode switch (Ingresos vs Gastos / Balance)
    document.getElementById('dash-moneyflow-switch')?.querySelectorAll('.fintech-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dash-moneyflow-switch .fintech-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.#evolucionMode = btn.dataset.mode;
        this.#renderMoneyFlowChart();
      });
    });

    // Top Categories switch
    document.getElementById('dash-categories-switch')?.querySelectorAll('.fintech-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dash-categories-switch .fintech-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.#donutMetric = btn.dataset.metric;
        this.#renderTopCategoriesWidget();
      });
    });

    // Movimientos Tabs & Search
    document.getElementById('dash-mov-tab-all')?.addEventListener('click', () => this.#setMovFilter('ALL'));
    document.getElementById('dash-mov-tab-ing')?.addEventListener('click', () => this.#setMovFilter('INGRESO'));
    document.getElementById('dash-mov-tab-egr')?.addEventListener('click', () => this.#setMovFilter('EGRESO'));

    document.getElementById('dash-mov-search')?.addEventListener('input', (e) => {
      this.#movSearch = e.target.value;
      this.#renderMovimientos();
    });

    document.getElementById('dash-mov-cat-filter')?.addEventListener('change', (e) => {
      this.#selectedMovCategoria = e.target.value;
      this.#renderMovimientos();
    });

    document.getElementById('dash-mov-medio-filter')?.addEventListener('change', (e) => {
      this.#selectedMovMedio = e.target.value;
      this.#renderMovimientos();
    });

    // Tarjetas carousel
    document.getElementById('dash-tc-prev')?.addEventListener('click', (e) => { e.stopPropagation(); this.#navigateTc(-1); });
    document.getElementById('dash-tc-next')?.addEventListener('click', (e) => { e.stopPropagation(); this.#navigateTc(1); });
    document.getElementById('dash-tc-ver-consumos')?.addEventListener('click', () => {
      document.querySelector('[data-vista="vista-tarjetas"]')?.click();
    });

    // Gastos compartidos detail
    document.getElementById('dash-cc-detail')?.addEventListener('click', () => {
      document.querySelector('[data-vista="vista-cc"]')?.click();
    });

    // Alcancías (Chanchito) detail
    document.getElementById('dash-ahorro-detail')?.addEventListener('click', () => {
      document.querySelector('[data-vista="vista-ahorro"]')?.click();
    });

    // Inversiones detail
    document.getElementById('dash-inversiones-detail')?.addEventListener('click', () => {
      document.querySelector('[data-vista="vista-inversiones"]')?.click();
    });
  }

  _subscribeEvents() {
    App.Events.on('store:mes-changed', () => {
      this.cargar();
    });
    App.Events.on('store:cuenta-changed', () => {
      this.#cargarDetail();
      App.updateAccountSelectorVisibility();
    });
    App.Events.on('store:official-quote-changed', () => {
      const last = this.#lastRender;
      if (last && App.Store.globalCurrency === 'ARS' && last.cuenta === App.Store.cuenta && last.mes === App.Store.mes)
        this._render(last.data);
    });
    App.Events.on('store:preferencias-changed', () => {
      const last = this.#lastRender;
      if (last && last.cuenta === App.Store.cuenta && last.mes === App.Store.mes)
        this._render(last.data);
    });
    App.Events.on('store:moneda-changed', () => {
      this.cargar();
    });
    App.Events.on('data:changed', () => {
      this.cargar();
    });
    App.Events.on('meta:updated', (meta) => {
      this.#metaAhorro = meta || this.#getMetaAhorro();
      this.#updateMetaKpi();
    });
    App.Events.on('tope_tc:updated', (tope) => {
      this.#topeTC = tope || this.#getTopeTC();
      this.#updateTcLimitKpi();
    });
  }

  // --- SECCIÓN 5: HELPERS PRIVADOS ---

  #calcFechas(mes) {
    const [y, m] = mes.split('-').map(Number);
    const fechaInicio = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const fechaFin = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { fechaInicio, fechaFin };
  }

  #mostrarKpiSkeletons() {
    const controls = document.getElementById('dash-projection-controls');
    if (controls) controls.hidden = true;
    for (const panel of document.querySelectorAll('#dash-projection-controls details')) panel.open = false;
    const previousTag = document.getElementById('dash-conversion-val');
    if (previousTag) previousTag.textContent = '';
    const saldoValEl = document.getElementById('dash-saldo-val');
    const breakdownIngresosEl = document.getElementById('dash-breakdown-ingresos');
    const breakdownEgresosEl = document.getElementById('dash-breakdown-egresos');
    if (saldoValEl) saldoValEl.textContent = '...';
    if (breakdownIngresosEl) breakdownIngresosEl.textContent = '...';
    if (breakdownEgresosEl) breakdownEgresosEl.textContent = '...';
  }

  // --- SECCIÓN 6: TARJETAS DE CRÉDITO ---

  async #loadTarjetas(cuenta, fechaInicio, fechaFin) {
    try {
      if (!window._appTarjetas || window._appTarjetas.length === 0) {
        try {
          const initData = await App.API.call('api_getInitialData');
          if (initData?.tarjetas) window._appTarjetas = initData.tarjetas;
        } catch (e) {}
      }

      const resp = await App.API.swr(
        'api_getConsumosTC',
        [cuenta, fechaInicio, fechaFin],
        App.API.defaultTtl,
        (fresh) => { if (fresh?.success) this.#renderTcCards(fresh); }
      );
      if (resp.data?.success) this.#renderTcCards(resp.data);
    } catch (e) { App.error('Dashboard', '#loadTarjetas', e.message, e); }
  }

  #renderTcCards(data) {
    const allTarjetas = window._appTarjetas || [];
    // Only show tarjetas belonging to the current account
    const tarjetas = allTarjetas.filter(t => t.id_cuenta_principal === App.Store.cuenta);

    // Build set of valid tarjeta IDs for this account
    const validTcIds = new Set(tarjetas.map(t => t.id_tarjeta));

    // Aggregate consumos by tarjeta — ONLY for tarjetas belonging to THIS account
    const consumosByTc = {};
    let totalGlobal = 0;
    let totalGlobalUsd = 0;
    (data.consumos || []).forEach(c => {
      if (!c.id_tarjeta && c.tarjeta_nombre) {
        const found = tarjetas.find(t => t.nombre.toLowerCase() === c.tarjeta_nombre.toLowerCase());
        if (found) c.id_tarjeta = found.id_tarjeta;
      }
      const tid = c.id_tarjeta;
      if (!validTcIds.has(tid)) return; // Skip consumos from other accounts' tarjetas
      if (!consumosByTc[tid]) consumosByTc[tid] = { total: 0, totalUsd: 0, count: 0, items: [] };
      if (c.moneda === 'USD') {
        consumosByTc[tid].totalUsd += Number(c.importe || 0);
        totalGlobalUsd += Number(c.importe || 0);
      } else {
        consumosByTc[tid].total += Number(c.importe || 0);
        totalGlobal += Number(c.importe || 0);
      }
      consumosByTc[tid].count++;
      consumosByTc[tid].items.push(c);
    });
    this._tcConsumos = consumosByTc;

    // Si hay tarjetas con total oficial de resumen para este mes, calcular totales consolidados considerando eso
    let totalConsolArs = 0;
    let totalConsolUsd = 0;
    tarjetas.forEach(t => {
      const isDueInMonth = (t.fecha_vencimiento_actual && t.fecha_vencimiento_actual.substring(0, 7) === App.Store.mes) ||
                           (t.fecha_cierre_actual && t.fecha_cierre_actual.substring(0, 7) === App.Store.mes);
      const cardSub = consumosByTc[t.id_tarjeta];
      const cardArs = (isDueInMonth && Number(t.total_resumen_ars || 0) > 0) ? Number(t.total_resumen_ars) : (cardSub?.total || 0);
      const cardUsd = (isDueInMonth && Number(t.total_resumen_usd || 0) > 0) ? Number(t.total_resumen_usd) : (cardSub?.totalUsd || 0);
      totalConsolArs += cardArs;
      totalConsolUsd += cardUsd;
    });

    if (totalConsolArs > 0 || totalConsolUsd > 0) {
      totalGlobal = totalConsolArs;
      totalGlobalUsd = totalConsolUsd;
    }

    // Consolidated card at index 0
    const consolidadoCard = {
      isConsolidado: true,
      id_tarjeta: '__consolidado__',
      nombre: 'Todas las tarjetas',
      banco: 'CONSOLIDADO',
      red: 'GLOBAL',
      color: 'blue',
      ultimos_4_digitos: 'ALL',
      totalArs: totalGlobal,
      totalUsd: totalGlobalUsd
    };

    if (tarjetas.length > 0) {
      this._tcList = [consolidadoCard, ...tarjetas];
    } else {
      this._tcList = [];
    }
    this._tcIndex = 0;

    // KPI total
    const totalEl = document.getElementById('dash-tc-total');
    if (totalEl) {
      let tText = App.Utils.formatearMoneda(totalGlobal);
      if (totalGlobalUsd > 0) {
        tText += ` (+ USD ${totalGlobalUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
      }
      totalEl.textContent = tText;
    }

    const dolarOficial = App.Store.dolarOficial || 1535;
    this.#tcConsumosSubtotal = totalGlobal + (totalGlobalUsd * dolarOficial);
    this.#updateTcLimitKpi();

    // Enable arrows if > 1 tarjeta (meaning consolidado + at least 1 tarjeta, or 2+ cards)
    const prevBtn = document.getElementById('dash-tc-prev');
    const nextBtn = document.getElementById('dash-tc-next');
    const verBtn  = document.getElementById('dash-tc-ver-consumos');
    if (this._tcList.length > 1) {
      prevBtn && (prevBtn.disabled = false);
      nextBtn && (nextBtn.disabled = false);
    } else {
      prevBtn && (prevBtn.disabled = true);
      nextBtn && (nextBtn.disabled = true);
    }
    if (this._tcList.length > 0) {
      verBtn && (verBtn.disabled = false);
      this.#updateTcVisual();
    }
  }

  #navigateTc(dir) {
    const list = this._tcList || [];
    if (!list.length) return;
    this._tcIndex = (this._tcIndex + dir + list.length) % list.length;
    this.#updateTcVisual();

    // Enable/disable arrows
    const prevBtn = document.getElementById('dash-tc-prev');
    const nextBtn = document.getElementById('dash-tc-next');
    if (list.length <= 1) {
      prevBtn && (prevBtn.disabled = true);
      nextBtn && (nextBtn.disabled = true);
    } else {
      prevBtn && (prevBtn.disabled = false);
      nextBtn && (nextBtn.disabled = false);
    }
  }

  #updateTcVisual() {
    const tc = this._tcList?.[this._tcIndex];
    if (!tc) return;

    const isArs = App.Store.globalCurrency !== 'USD';
    const dolarOficial = App.Store.dolarOficial || 1535;

    const cardChip = `<div class="tc-card-chip"><div class="tc-card-chip-inner"></div></div>`;
    const contactlessWave = `<svg class="tc-card-contactless" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" style="display:block;">
      <path d="M5 8a9 9 0 0 1 0 8" opacity="0.3"/>
      <path d="M8 6a12 12 0 0 1 0 12" opacity="0.5"/>
      <path d="M11 4a15 15 0 0 1 0 16" opacity="0.7"/>
      <path d="M14 2a18 18 0 0 1 0 20"/>
    </svg>`;

    if (tc.isConsolidado) {
      const subtotal = tc.totalArs || 0;
      const subtotalUsd = tc.totalUsd || 0;

      let totalCardDisplay;
      if (isArs) {
        const totalConsolidado = subtotal + (subtotalUsd * dolarOficial);
        totalCardDisplay = App.Utils.formatearMoneda(totalConsolidado);
      } else {
        const totalUsdConsolidado = subtotalUsd + (dolarOficial > 0 ? (subtotal / dolarOficial) : 0);
        totalCardDisplay = `USD ${totalUsdConsolidado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      }

      const cardHtml = `
        <div class="tc-card-pill" style="background:linear-gradient(135deg, #1D195D 0%, #0f0d36 100%); cursor:default; margin: 0 auto; user-select: none;">
          <div class="tc-card-shimmer"></div>

          <div class="tc-card-row tc-card-top">
            <span class="tc-card-issuer-name">CONSOLIDADO</span>
            <span style="font-size:0.7rem;font-weight:700;letter-spacing:0.05em;color:rgba(255,255,255,0.7);background:rgba(255,255,255,0.12);padding:2px 8px;border-radius:10px;">TODAS</span>
          </div>

          <div class="tc-card-row tc-card-middle">
            ${cardChip}
            ${contactlessWave}
          </div>

          <div class="tc-card-row tc-card-bottom">
            <div class="tc-card-bottom-left">
              <span class="tc-card-number">**** ALL</span>
              <span class="tc-card-amount">${totalCardDisplay}</span>
            </div>
            <div class="tc-card-bottom-right">
              <span style="font-family:'Inter', sans-serif; font-weight:800; font-size:0.75rem; letter-spacing:1px; color:#ffffff; opacity:0.85;">GLOBAL</span>
            </div>
          </div>
        </div>
      `;

      const visualEl = document.getElementById('dash-tc-visual');
      if (visualEl) visualEl.innerHTML = cardHtml;

      const subtotalEl = document.getElementById('dash-tc-subtotal');
      if (subtotalEl) {
        let txt = '';
        if (subtotalUsd > 0) {
          txt = `Total: ${App.Utils.formatearMoneda(subtotal)} + USD ${subtotalUsd.toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
          if (isArs) {
            txt += ` (Oficial: $${dolarOficial.toLocaleString('es-AR')})`;
          }
        } else {
          txt = `Total acumulado: ${App.Utils.formatearMoneda(subtotal)}`;
        }
        subtotalEl.textContent = txt;
      }
      return;
    }

    const rawMarca = tc.marca || (tc.nombre || '').split(' ')[0] || 'Visa';
    const cardIssuer = ((tc.marca || tc.nombre || '').split(' ')[0] + ' ' + (tc.banco || 'SANTANDER')).toUpperCase();
    const last4 = tc.ultimos_4_digitos || tc.ultimos_4 || '••••';

    let gradient;
    if (tc.color && tc.color.startsWith('#')) {
      gradient = `linear-gradient(135deg, ${tc.color} 0%, rgba(15, 23, 42, 0.85) 100%)`;
    } else {
      switch(tc.color) {
        case 'red':    gradient = 'linear-gradient(135deg, #c41e3a 0%, #60020f 100%)'; break;
        case 'orange': gradient = 'linear-gradient(135deg, #d35400 0%, #7e2a00 100%)'; break;
        case 'purple': gradient = 'linear-gradient(135deg, #7d26cd 0%, #3a006f 100%)'; break;
        case 'green':  gradient = 'linear-gradient(135deg, #1e7e34 0%, #0b3c15 100%)'; break;
        case 'dark':   gradient = 'linear-gradient(135deg, #343a40 0%, #1a1d20 100%)'; break;
        case 'black':  gradient = 'linear-gradient(135deg, #212529 0%, #000000 100%)'; break;
        case 'silver': gradient = 'linear-gradient(135deg, #a8b2c1 0%, #5a6268 100%)'; break;
        case 'gold':   gradient = 'linear-gradient(135deg, #daa520 0%, #8b6508 100%)'; break;
        case 'blue':
        default:
          gradient = 'linear-gradient(135deg, #1D195D 0%, #0c0a2a 100%)';
          break;
      }
    }

    const getBrandLogoHtml = (brandName) => {
      const name = (brandName || '').toUpperCase();
      if (name.includes('VISA')) {
        return `<span style="font-family:'Inter', sans-serif; font-weight:900; font-style:italic; font-size:1.15rem; letter-spacing:1.5px; color:#ffffff; line-height:1; text-shadow:0 1px 2px rgba(0,0,0,0.3);">VISA</span>`;
      }
      if (name.includes('AMEX') || name.includes('AMERICAN')) {
        return `<div style="font-family:'Inter', sans-serif;font-weight:900;font-style:italic;font-size:0.75rem;letter-spacing:0.5px;color:#0070d2;background:#ffffff;padding:2px 5px;border-radius:2px;line-height:1;display:inline-block;box-shadow: 0 1px 3px rgba(0,0,0,0.2);">AMEX</div>`;
      }
      return `<svg viewBox="0 0 32 20" width="28" height="18" style="display:block;"><circle cx="10" cy="10" r="10" fill="#EB001B"/><circle cx="22" cy="10" r="10" fill="#F79E1B" opacity="0.85"/></svg>`;
    };

    const brandLogoHtml = getBrandLogoHtml(tc.red || rawMarca);

    const cardData = this._tcConsumos?.[tc.id_tarjeta];
    let subtotal = cardData?.total || 0;
    let subtotalUsd = cardData?.totalUsd || 0;

    const isDueInMonth = (tc.fecha_vencimiento_actual && tc.fecha_vencimiento_actual.substring(0, 7) === App.Store.mes) ||
                         (tc.fecha_cierre_actual && tc.fecha_cierre_actual.substring(0, 7) === App.Store.mes);

    if (isDueInMonth && Number(tc.total_resumen_ars || 0) > 0) {
      subtotal = Number(tc.total_resumen_ars);
      subtotalUsd = Number(tc.total_resumen_usd || 0);
    } else if (subtotal === 0 && subtotalUsd === 0 && isDueInMonth) {
      subtotal = Number(tc.total_resumen_ars || 0);
      subtotalUsd = Number(tc.total_resumen_usd || 0);
    }

    let totalCardDisplay;
    if (isArs) {
      const totalConsolidado = subtotal + (subtotalUsd * dolarOficial);
      totalCardDisplay = App.Utils.formatearMoneda(totalConsolidado);
    } else {
      const totalUsdConsolidado = subtotalUsd + (dolarOficial > 0 ? (subtotal / dolarOficial) : 0);
      totalCardDisplay = `USD ${totalUsdConsolidado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    const cardHtml = `
      <div class="tc-card-pill" style="background:${gradient}; cursor:default; margin: 0 auto; user-select: none;">
        <div class="tc-card-shimmer"></div>

        <div class="tc-card-row tc-card-top">
          <span class="tc-card-issuer-name">${App.Utils.escapeHtml(cardIssuer)}</span>
          <div style="width:28px; height:18px;"></div>
        </div>

        <div class="tc-card-row tc-card-middle">
          ${cardChip}
          ${contactlessWave}
        </div>

        <div class="tc-card-row tc-card-bottom">
          <div class="tc-card-bottom-left">
            <span class="tc-card-number">**** ${last4}</span>
            <span class="tc-card-amount">${totalCardDisplay}</span>
          </div>
          <div class="tc-card-bottom-right">
            ${brandLogoHtml}
          </div>
        </div>
      </div>
    `;

    const visualEl = document.getElementById('dash-tc-visual');
    if (visualEl) {
      visualEl.innerHTML = cardHtml;
    }

    // Show per-card subtotal footer with discrimination and due date
    const subtotalEl = document.getElementById('dash-tc-subtotal');
    if (subtotalEl) {
      let txt = '';
      if (subtotalUsd > 0) {
        txt = `${App.Utils.formatearMoneda(subtotal)} + USD ${subtotalUsd.toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
        if (isArs) {
          txt += ` (Oficial: $${dolarOficial.toLocaleString('es-AR')})`;
        }
      } else {
        txt = `Subtotal: ${App.Utils.formatearMoneda(subtotal)}`;
      }
      if (tc.fecha_vencimiento_actual) {
        const vtoFormatted = tc.fecha_vencimiento_actual.split('-').reverse().join('/');
        txt += ` • Vence ${vtoFormatted}`;
      }
      subtotalEl.textContent = txt;
    }
  }



  // --- SECCIÓN 7: GASTOS COMPARTIDOS ---

  async #loadCC(cuenta, fechaInicio, fechaFin) {
    const applyCC = (data) => {
      this._ccData = data;
      const saldo = data.kpis?.saldoNeto ?? 0;
      const el = document.getElementById('dash-cc-saldo');
      if (el) {
        el.textContent = App.Utils.formatearMoneda(saldo);
        el.className = 'fsc-value' + (saldo > 0 ? ' positivo' : saldo < 0 ? ' negativo' : '');
      }
    };
    try {
      const resp = await App.API.swr(
        'api_getConsumosCC', [cuenta, fechaInicio, fechaFin], App.API.defaultTtl,
        (fresh) => { if (fresh?.success) applyCC(fresh); }
      );
      if (resp.data?.success) applyCC(resp.data);
    } catch (e) { App.error('Dashboard', '#loadCC', e.message, e); }
  }



  // --- SECCIÓN 8: AHORRO ---

  #updateAhorroKpi() {
    const el = document.getElementById('dash-ahorro-kpi-val');
    const total = (this.#ahorroTotal || 0) + (this.#inversionesTotal || 0);
    if (el) el.textContent = App.Utils.formatearMoneda(total);
    this.#updateMetaKpi();
  }

  // --- SECCIÓN 8B-1: OBJETIVO DE AHORRO Y TOPE DE TARJETA ---

  #getMetaAhorro() { return readSetting('meta_ahorro') || {titulo:'Objetivo de Ahorro',montoObjetivo:3000000,fechaLimite:null}; }
  async #saveMetaAhorro(meta) {
    await saveSetting('meta_ahorro',meta);
    this.#updateMetaKpi();App.Events.emit('meta:updated',meta);
  }

  #updateMetaKpi() {
    const meta = this.#getMetaAhorro();
    const currency=App.Store.globalCurrency || 'ARS';
    const savings=this._ahorroData?.transferenciasHistoricas || [];
    const acumulado=meta.idSubcuenta?savings.filter(r=>r.id_subcuenta===meta.idSubcuenta && r.moneda===currency).reduce((n,r)=>n+Number(r.importe)*(r.tipo_transfer==='DEPOSITO'?1:-1),0):Number(this._ahorroData?.kpis?.[currency==='USD'?'usdTotal':'arsTotal'] || 0);
    const target = Number(meta.montoObjetivo) > 0 ? Number(meta.montoObjetivo) : 3000000;
    const pctRaw = (acumulado / target) * 100;
    const pctClamped = Math.min(Math.max(Math.round(pctRaw), 0), 100);

    const titleEl = document.getElementById('dash-meta-kpi-title');
    const targetEl = document.getElementById('dash-meta-kpi-target');
    const valEl = document.getElementById('dash-meta-kpi-val');
    const fillEl = document.getElementById('dash-meta-progress-fill');
    const subEl = document.getElementById('dash-meta-kpi-sub');
    const deadlinePill = document.getElementById('dash-meta-deadline-pill');
    const deadlineText = document.getElementById('dash-meta-deadline-text');

    if (titleEl) titleEl.textContent = meta.titulo || 'Objetivo de Ahorro';
    if (targetEl) targetEl.textContent = `Meta: ${this.#formatChartMoney(target)}`;
    if (valEl) valEl.textContent = this.#formatChartMoney(acumulado);
    if (fillEl) fillEl.style.width = `${pctClamped}%`;
    if (subEl) subEl.textContent = `${pctRaw.toFixed(1)}% completado`;

    if (deadlineText) {
      if (meta.fechaLimite) {
        const parts = meta.fechaLimite.split('-');
        if (parts.length === 3) {
          deadlineText.textContent = `Vence ${parts[2]}/${parts[1]}/${parts[0]}`;
        } else {
          deadlineText.textContent = `Vence ${meta.fechaLimite}`;
        }
        const isExpired = new Date(meta.fechaLimite) < new Date(new Date().toDateString());
        if (deadlinePill) {
          deadlinePill.className = `finset-trend-pill ${isExpired ? 'trend-down' : 'trend-neutral'}`;
        }
      } else {
        deadlineText.textContent = 'Sin vencimiento';
        if (deadlinePill) deadlinePill.className = 'finset-trend-pill trend-neutral';
      }
    }
  }

  #abrirModalMetaAhorro() {
    const meta = this.#getMetaAhorro();
    const modal = new App.Modal('modal-dash-meta-ahorro');
    const subcuentas=(window._appSubcuentas||[]).filter(s=>s.id_cuenta_principal===App.Store.cuenta && (!s.moneda || s.moneda===(App.Store.globalCurrency||'ARS')));
    const body = `
      <form id="form-meta-ahorro" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label style="font-size:0.85rem; font-weight:600; color:var(--texto-2);">Título del objetivo patrimonial</label>
          <input class="input" type="text" name="titulo" value="${App.Utils.escapeHtml(meta.titulo || 'Objetivo de Ahorro')}" placeholder="Ej: Ahorro para vacaciones, Fondo de emergencia" required>
        </div>
        <div class="form-group">
          <label style="font-size:0.85rem; font-weight:600; color:var(--texto-2);">Meta acumulada (${App.Store.globalCurrency || 'ARS'})</label>
          <input class="input" type="number" name="montoObjetivo" step="1000" min="1" value="${meta.montoObjetivo || 3000000}" required>
          <span style="font-size:0.75rem; color:var(--texto-3); margin-top:4px;">Progreso sobre ahorros del ámbito y moneda seleccionados. Inversiones no se asignan automáticamente a esta meta.</span>
          <label>Fondos para este objetivo<select class="input" name="idSubcuenta"><option value="">Ahorros del ámbito</option>${subcuentas.map(s=>`<option value="${App.Utils.escapeHtml(s.id_subcuenta)}" ${s.id_subcuenta===meta.idSubcuenta?'selected':''}>${App.Utils.escapeHtml(s.nombre)}</option>`).join('')}</select></label>
        </div>
        <div class="form-group">
          <label style="font-size:0.85rem; font-weight:600; color:var(--texto-2);">Fecha límite acumulada (opcional)</label>
          <input class="input" type="date" name="fechaLimite" value="${meta.fechaLimite || ''}">
          <span style="font-size:0.75rem; color:var(--texto-3); margin-top:4px;">Dejar vacío si no tiene fecha de vencimiento (objetivo definitivo).</span>
        </div>
      </form>
    `;

    modal.open({
      titulo: 'Configurar Objetivos y Metas Financieras',
      body,
      confirmLabel: 'Guardar Metas',
      onConfirm: async (m) => {
        const fd = new FormData(m.getForm());
        const titulo = (fd.get('titulo') || '').trim() || 'Objetivo de Ahorro';
        const montoObjetivo = Number(fd.get('montoObjetivo')) || 3000000;
        const margenLibreMensual = meta.margenLibreMensual || null;
        const fechaLimite = fd.get('fechaLimite') || null;

        await this.#saveMetaAhorro({ titulo, montoObjetivo, margenLibreMensual, fechaLimite, idSubcuenta:fd.get('idSubcuenta')||null });
        App.Toast.success('Objetivos financieros actualizados.');
        m.close();
      }
    });
  }

  #getTopeTC() { return readSetting('tope_tc') || {topePorcentaje:25,topeMonto:null}; }
  async #saveTopeTC(tope) {
    await saveSetting('tope_tc',tope);this.#updateTcLimitKpi();App.Events.emit('tope_tc:updated',tope);
  }

  #updateTcLimitKpi() {
    const tope = this.#getTopeTC();
    const ingresos = Number(this.#kpisData?.ingresos) || 0;
    const tcTotal = Number(this.#tcConsumosSubtotal) || 0;

    const pctEl = document.getElementById('dash-tc-limit-pct');
    const statusEl = document.getElementById('dash-tc-limit-status');
    const barEl = document.getElementById('dash-tc-limit-bar');
    if (!statusEl || !barEl) return;

    const topePct = Number(tope.topePorcentaje) || 25;
    if (pctEl) pctEl.textContent = `${topePct}%`;

    let actualPct = 0;
    let ratio = 0;
    if (ingresos > 0) {
      actualPct = (tcTotal / ingresos) * 100;
      ratio = actualPct / topePct;
    }

    const fillWidth = Math.min(Math.round(ratio * 100), 100);
    barEl.style.width = `${fillWidth}%`;

    barEl.classList.remove('status-ok', 'status-warn', 'status-danger');

    if (ingresos <= 0) {
      statusEl.textContent = `Sin base de ingresos`;
      statusEl.style.color = 'var(--amarillo, #f59e0b)';
      barEl.classList.add('status-warn');
    } else if (ratio <= 0.8) {
      statusEl.textContent = `En rango (${actualPct.toFixed(0)}% de ing.)`;
      statusEl.style.color = 'var(--verde, #10b981)';
      barEl.classList.add('status-ok');
    } else if (ratio <= 1.0) {
      statusEl.textContent = `Cerca del tope (${actualPct.toFixed(0)}% de ing.)`;
      statusEl.style.color = 'var(--amarillo, #f59e0b)';
      barEl.classList.add('status-warn');
    } else {
      statusEl.textContent = `⚠️ Superado (${actualPct.toFixed(0)}% de ing.)`;
      statusEl.style.color = 'var(--rojo, #ef4444)';
      barEl.classList.add('status-danger');
    }
  }

  #abrirModalTopeTC() {
    const tope = this.#getTopeTC();
    const modal = new App.Modal('modal-dash-tope-tc');
    const body = `
      <form id="form-tope-tc" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label style="font-size:0.85rem; font-weight:600; color:var(--texto-2);">Tope de gasto con Tarjetas (% de tus ingresos mensuales)</label>
          <div style="display:flex; align-items:center; gap:8px;">
            <input class="input" type="number" name="topePorcentaje" min="5" max="100" step="1" value="${tope.topePorcentaje || 25}" required style="width:120px;">
            <span style="font-size:0.95rem; font-weight:700; color:var(--texto);">%</span>
          </div>
          <span style="font-size:0.75rem; color:var(--texto-3); margin-top:4px;">Límite personal de seguimiento; no determina por sí solo la capacidad de pago.</span>
        </div>
        <div style="background:var(--card-bg, #f8fafc); border:1px solid var(--borde); border-radius:10px; padding:12px; font-size:0.82rem; color:var(--texto-2);">
          💡 <em>FluxoAI te alertará automáticamente en el chat si tus consumos proyectados con tarjeta se acercan o superan este porcentaje para proteger tu liquidez.</em>
        </div>
      </form>
    `;

    modal.open({
      titulo: 'Configurar Tope de Tarjeta de Crédito',
      body,
      confirmLabel: 'Guardar Tope',
      onConfirm: async (m) => {
        const fd = new FormData(m.getForm());
        const topePorcentaje = Number(fd.get('topePorcentaje')) || 25;
        await this.#saveTopeTC({ topePorcentaje, topeMonto: null });
        App.Toast.success('Tope de tarjeta actualizado.');
        m.close();
      }
    });
  }

  async #loadAhorro(cuenta, fechaInicio, fechaFin) {
    const applyAhorro = (data) => {
      this._ahorroData = data;
      const total = (data.kpis?.arsTotal || 0);
      this.#ahorroTotal = total;
      const el = document.getElementById('dash-ahorro-total');
      if (el) el.textContent = App.Utils.formatearMoneda(total);
      this.#updateAhorroKpi();
    };
    try {
      const resp = await App.API.swr(
        'api_getAhorros', [cuenta, fechaInicio, fechaFin], App.API.defaultTtl,
        (fresh) => { if (fresh?.success) applyAhorro(fresh); }
      );
      if (resp.data?.success) applyAhorro(resp.data);
    } catch (e) { App.error('Dashboard', '#loadAhorro', e.message, e); }
  }

  // --- SECCIÓN 8B: INVERSIONES ---

  async #loadInversiones(cuenta) {
    const applyInversiones = (data) => {
      this._inversionesData = data;
      const valorActual = (data.kpis?.valorActual || 0);
      this.#inversionesTotal = valorActual;
      const el = document.getElementById('dash-inversiones-valor');
      if (el) el.textContent = App.Utils.formatearMoneda(valorActual);
      this.#updateAhorroKpi();
    };
    try {
      const resp = await App.API.swr(
        'api_getPortfolio', [cuenta], App.API.defaultTtl,
        (fresh) => { if (fresh?.success) applyInversiones(fresh); }
      );
      if (resp.data?.success) applyInversiones(resp.data);
    } catch (e) { App.error('Dashboard', '#loadInversiones', e.message, e); }
  }

  // --- SECCIÓN 8B-2: FINSET WIDGETS RENDERING ---

  #formatChartMoney(value) { return App.Utils.formatearMonedaNativa(value, App.Store.globalCurrency || 'ARS'); }

  #renderMoneyFlowChart() {
    const canvas = document.getElementById('dash-moneyflow-canvas');
    if (!canvas) return;
    let allHist = this.#evolucionMensual || [];
    if (this.#cross.active) allHist = filteredEvolution(this.#cross.apply(this.#historyMovs, movementDimensions, ['mes']), allHist);
    if (!allHist.length) return;

    const currentMes = App.Store.mes || new Date().toISOString().substring(0, 7);
    const currentYear = currentMes.substring(0, 4);

    // Filter data based on selected period
    let filtered = [];
    const currIdx = allHist.findIndex(h => h.mes === currentMes);

    if (this.#moneyFlowPeriod === 'NEXT12') {
      filtered = allHist.filter(h=>h.mes>=currentMes).slice(0,12);
    } else if (this.#moneyFlowPeriod === 'YTD') {
      filtered = allHist.filter(h => h.mes.startsWith(currentYear));
      if (!filtered.length) filtered = allHist.slice(-6);
    } else if (this.#moneyFlowPeriod === '12M') {
      const endIdx = currIdx !== -1 ? currIdx + 1 : allHist.length;
      filtered = allHist.slice(Math.max(0, endIdx - 12), endIdx);
    } else { // '6M' default
      const endIdx = currIdx !== -1 ? currIdx + 1 : allHist.length;
      filtered = allHist.slice(Math.max(0, endIdx - 6), endIdx);
    }

    // Update subtitle
    const subEl = document.getElementById('dash-moneyflow-sub');
    if (subEl) {
      if (this.#moneyFlowPeriod === 'NEXT12') {
        subEl.textContent='Próximos 12 meses · solo compromisos y recurrencias registrados';
      } else if (this.#moneyFlowPeriod === '6M') {
        subEl.textContent = 'Evolución histórica últimos 6 meses';
      } else if (this.#moneyFlowPeriod === '12M') {
        subEl.textContent = 'Evolución histórica último año (12 meses)';
      } else {
        subEl.textContent = `Todo el año en curso (${currentYear}) con proyecciones`;
      }
    }

    this.#moneyFlowChartInstance?.destroy();
    const ctx = canvas.getContext('2d');
    const isIngVsGas = this.#evolucionMode === 'ingresos_vs_gastos';
    const labels = filtered.map(e => {
      const lbl = App.Utils.formatearMes(e.mes);
      return e.esProyectado ? `${lbl}*` : lbl;
    });

    let datasets = [];
    if (isIngVsGas) {
      datasets = [
        {
          label: 'Ingresos',
          data: filtered.map(e => Math.round(e.ingresos || 0)),
          backgroundColor: filtered.map(e => e.esProyectado ? 'rgba(16, 185, 129, 0.4)' : '#10B981'),
          borderColor: filtered.map(e => e.esProyectado ? '#10B981' : 'transparent'),
          borderWidth: filtered.map(e => e.esProyectado ? 1.5 : 0),
          borderRadius: 6,
          barPercentage: 0.65,
          categoryPercentage: 0.8
        },
        {
          label: 'Gastos',
          data: filtered.map(e => Math.round(e.egresos || 0)),
          backgroundColor: filtered.map(e => e.esProyectado ? 'rgba(29, 25, 93, 0.4)' : '#1D195D'),
          borderColor: filtered.map(e => e.esProyectado ? '#1D195D' : 'transparent'),
          borderWidth: filtered.map(e => e.esProyectado ? 1.5 : 0),
          borderRadius: 6,
          barPercentage: 0.65,
          categoryPercentage: 0.8
        }
      ];
    } else {
      datasets = [
        {
          label: 'Balance Neto',
          data: filtered.map(e => Math.round(e.balance || 0)),
          backgroundColor: filtered.map(e => {
            const isPos = (e.balance || 0) >= 0;
            if (e.esProyectado) return isPos ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)';
            return isPos ? '#10B981' : '#EF4444';
          }),
          borderColor: filtered.map(e => {
            if (!e.esProyectado) return 'transparent';
            return (e.balance || 0) >= 0 ? '#10B981' : '#EF4444';
          }),
          borderWidth: filtered.map(e => e.esProyectado ? 1.5 : 0),
          borderRadius: 6,
          barPercentage: 0.65,
          categoryPercentage: 0.85
        }
      ];
    }

    this.#moneyFlowChartInstance = new Chart(ctx, {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: isIngVsGas,
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 8,
              boxHeight: 8,
              usePointStyle: true,
              pointStyle: 'circle',
              font: chartFont,
              color: '#4B5563'
            }
          },
          tooltip: {
            callbacks: {
              label: (context) => {
                const item = filtered[context.dataIndex];
                const proyTag = item?.esProyectado ? ' (Proyectado)' : '';
                return ` ${context.dataset.label || ''}${proyTag}: ${this.#formatChartMoney(context.parsed.y)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: chartFont, color: '#9CA3AF' }
          },
          y: {
            grid: { color: 'rgba(0,0,0,0.04)' },
            ticks: {
              font: chartFont,
              color: '#9CA3AF',
              callback: (v) => '$ ' + (Math.abs(v) >= 1000000 ? (v / 1000000).toFixed(1) + 'M' : (v / 1000).toFixed(0) + 'k')
            }
          }
        }
      }
    });
    this.#cross.chart(this.#moneyFlowChartInstance, {dimension:'mes', values:filtered.map(m=>m.mes), types:isIngVsGas ? ['INGRESO','EGRESO'] : null});

    // Update summary text
    const summaryEl = document.getElementById('dash-moneyflow-summary');
    if (summaryEl) {
      const pastMonths = filtered.filter(e => !e.esProyectado);
      const poolForAvg = pastMonths.length ? pastMonths : filtered;
      const avgIng = poolForAvg.reduce((a, b) => a + (b.ingresos || 0), 0) / poolForAvg.length;
      const avgGas = poolForAvg.reduce((a, b) => a + (b.egresos || 0), 0) / poolForAvg.length;
      let summaryHtml = `
        <span>Promedio mensual: Ingresos <strong>${this.#formatChartMoney(avgIng)}</strong> • Gastos <strong>${this.#formatChartMoney(avgGas)}</strong></span>
      `;
      if (filtered.some(e => e.esProyectado)) {
        summaryHtml += `<span style="color:var(--texto-3); font-size:0.7rem; margin-left:auto;">* Meses proyectados</span>`;
      }
      summaryEl.innerHTML = summaryHtml;
    }
  }

  #renderTopCategoriesWidget() {
    const isIngresos = this.#donutMetric === 'ingresos';
    const targetType = isIngresos ? 'INGRESO' : 'EGRESO';
    const canvas = document.getElementById('dash-categories-donut-canvas');
    const legendEl = document.getElementById('dash-categories-legend');
    const subEl = document.getElementById('dash-categories-subtitle');
    const centerValEl = document.getElementById('dash-donut-center-val');
    const centerLblEl = document.getElementById('dash-donut-center-label');

    if (subEl) subEl.textContent = isIngresos ? 'Distribución de ingresos' : 'Distribución de gastos';
    if (centerLblEl) centerLblEl.textContent = isIngresos ? 'Total Ingresos' : 'Total Gastos';
    const isTaxConsumo = (m) => {
      const d = (m.descripcion || '').toLowerCase();
      return d.includes('impuesto de sellos') ||
             d.includes('imp.sellos') ||
             d.includes('iva rg') ||
             d.includes('iibb') ||
             d.includes('db.rg') ||
             d.includes('percep-sant');
    };
    const isPagoTC = (m) => (
      m.is_pago_tc ||
      m.id_categoria === 'CAT_PAGO_TC' ||
      (typeof m.descripcion === 'string' && m.descripcion.toLowerCase().startsWith('pago resumen:')) ||
      (typeof m.categoria_nombre === 'string' && m.categoria_nombre.toLowerCase().includes('pago de tarjeta'))
    );

    let pool = this.#cross.apply(this.#cross.has('mes') ? this.#historyMovs : this.#movData, movementDimensions, ['categoria']).filter(m => financialKind(m) === (isIngresos?'INCOME':'EXPENSE'));
    if (targetType === 'EGRESO') {
      pool = pool.filter(m => financialKind(m) === 'EXPENSE');
    }
    const totalMetric = pool.reduce((acc, m) => acc + Math.abs(Number(m.importe || 0)), 0);

    if (centerValEl) {
      centerValEl.textContent = this.#formatChartMoney(this.#cross.apply(pool, movementDimensions).reduce((sum,m)=>sum+Math.abs(Number(m.importe||0)),0));
      if(this.#cross.active && centerLblEl) centerLblEl.textContent='Total filtrado';
      centerValEl.className = 'fintech-donut-center-val';
    }

    if (!pool.length || totalMetric <= 0) {
      this.#categoriesDonutInstance?.destroy();
      if (legendEl) {
        legendEl.innerHTML = `<div style="text-align:center;padding:24px;color:var(--texto-3);font-size:0.85rem;">No hay registros en este período</div>`;
      }
      return;
    }

    const catMap = {};
    pool.forEach(m => {
      const cat = m.categoria_nombre || (isIngresos ? 'Ingreso' : 'General');
      const imp = Math.abs(Number(m.importe || 0));
      if (!catMap[cat]) catMap[cat] = { total: 0, count: 0 };
      catMap[cat].total += imp;
      catMap[cat].count += 1;
    });

    const sortedCats = Object.entries(catMap)
      .map(([name, d]) => ({
        name,
        total: d.total,
        count: d.count,
        pct: (d.total / totalMetric) * 100
      }))
      .sort((a, b) => b.total - a.total);

    const palette = [
      '#1D195D', '#2563EB', '#0EA5E9', '#10B981', '#8B5CF6',
      '#F59E0B', '#EF4444', '#4F46E5', '#64748B'
    ];

    if (legendEl) {
      const top5 = sortedCats;
      legendEl.innerHTML = top5.map((cat, idx) => {
        const color = palette[idx % palette.length];
        return `
          <div class="fintech-legend-item">
            <div class="fintech-legend-left" title="${App.Utils.escapeHtml(cat.name)}">
              <span class="fintech-legend-dot" style="background:${color};"></span>
              <span style="color:var(--texto);">${App.Utils.escapeHtml(cat.name)}</span>
            </div>
            <div class="fintech-legend-right">
              <span style="font-size:0.75rem;color:var(--texto-3);min-width:38px;text-align:right;">${cat.pct.toFixed(1)}%</span>
              <span style="font-size:0.82rem;font-weight:600;color:var(--texto);">${this.#formatChartMoney(cat.total)}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    if (canvas) {
      this.#categoriesDonutInstance?.destroy();
      const ctx = canvas.getContext('2d');
      this.#categoriesDonutInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: sortedCats.map(c => c.name),
          datasets: [{
            data: sortedCats.map(c => Math.round(c.total)),
            backgroundColor: sortedCats.map((_, i) => palette[i % palette.length]),
            borderColor: '#ffffff',
            borderWidth: 2,
            hoverOffset: 5
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '74%',
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (context) => {
                  const val = context.parsed || 0;
                  const pct = ((val / totalMetric) * 100).toFixed(1);
                  return ` ${context.label}: ${this.#formatChartMoney(val)} (${pct}%)`;
                }
              }
            }
          }
        }
      });
      this.#cross.chart(this.#categoriesDonutInstance, {dimension:'categoria', values:sortedCats.map(c=>c.name)});
      this.#cross.legend(legendEl, sortedCats.map(c=>c.name), 'categoria');
    }
  }

  // --- SECCIÓN 8C: MÓDULO UNIFICADO DE MOVIMIENTOS ---

  #setMovFilter(tipo) {
    this.#movFilter = tipo || 'ALL';
    this.#renderMovimientos();
  }

  #renderMovimientos() {
    const listEl = document.getElementById('dash-mov-list');
    const titleEl = document.getElementById('dash-mov-title');
    const badgeEl = document.getElementById('dash-mov-badge');
    const summaryEl = document.getElementById('dash-mov-summary');
    const catFilterSelect = document.getElementById('dash-mov-cat-filter');
    if (!listEl) return;

    const isTaxConsumo = (m) => {
      const d = (m.descripcion || '').toLowerCase();
      return d.includes('impuesto de sellos') ||
             d.includes('imp.sellos') ||
             d.includes('iva rg') ||
             d.includes('iibb') ||
             d.includes('db.rg') ||
             d.includes('percep-sant');
    };
    const isPagoTC = (m) => (
      m.is_pago_tc ||
      m.id_categoria === 'CAT_PAGO_TC' ||
      (typeof m.descripcion === 'string' && m.descripcion.toLowerCase().startsWith('pago resumen:')) ||
      (typeof m.categoria_nombre === 'string' && m.categoria_nombre.toLowerCase().includes('pago de tarjeta'))
    );

    const cleanData = this.#cross.apply(this.#cross.has('mes') ? this.#historyMovs : this.#movData, movementDimensions).filter(m => !isTaxConsumo(m));

    // 1. Populate category and payment method filter options from current data
    if (catFilterSelect) {
      const currentVal = this.#selectedMovCategoria || 'ALL';
      const availableCats = new Set();
      cleanData.forEach(m => {
        if (m.tipo_mov === 'EGRESO') {
          if (isPagoTC(m)) {
            availableCats.add('Pago de Tarjeta de Crédito');
          } else {
            availableCats.add(m.categoria_nombre || 'General');
          }
        } else if (m.tipo_mov === 'INGRESO') {
          availableCats.add(m.categoria_nombre || 'Ingreso');
        }
      });
      const sortedOpts = Array.from(availableCats).sort();
      catFilterSelect.innerHTML = `<option value="ALL">Categoría: Todas</option>` +
        sortedOpts.map(cat => `<option value="${App.Utils.escapeHtml(cat)}" ${cat === currentVal ? 'selected' : ''}>${App.Utils.escapeHtml(cat)}</option>`).join('');
      catFilterSelect.value = currentVal;
    }

    const medioFilterSelect = document.getElementById('dash-mov-medio-filter');
    if (medioFilterSelect) {
      const currentMedio = this.#selectedMovMedio || 'ALL';
      const availableMedios = new Set();
      cleanData.forEach(m => {
        const rawM = (m.medio_pago || '').trim().toLowerCase();
        if (rawM) {
          if (rawM === 'transferencia') availableMedios.add('Transferencia');
          else if (rawM.includes('tarjeta') || rawM.includes('credito') || rawM.includes('crédito')) availableMedios.add('Tarjeta de Crédito');
          else if (rawM.includes('debito') || rawM.includes('débito')) availableMedios.add('Tarjeta de Débito');
          else if (rawM === 'efectivo') availableMedios.add('Efectivo');
          else availableMedios.add(rawM.charAt(0).toUpperCase() + rawM.slice(1));
        }
      });
      const sortedMedios = Array.from(availableMedios).sort();
      medioFilterSelect.innerHTML = `<option value="ALL">Medio: Todos</option>` +
        sortedMedios.map(med => `<option value="${App.Utils.escapeHtml(med)}" ${med === currentMedio ? 'selected' : ''}>${App.Utils.escapeHtml(med)}</option>`).join('');
      medioFilterSelect.value = currentMedio;
    }

    // 2. Filter by type (ALL, INGRESO, EGRESO)
    // Filosofía Copilot/Monarch: En 'Gastos' se muestran egresos operativos (sin duplicar pago de resumen).
    // En 'Todos' se ve el flujo completo de dinero incluyendo la liquidación de la tarjeta.
    let filtered = cleanData;
    if (this.#movFilter === 'INGRESO') {
      filtered = filtered.filter(m => financialKind(m) === 'INCOME');
    } else if (this.#movFilter === 'EGRESO') {
      filtered = filtered.filter(m => financialKind(m) === 'EXPENSE');
    }

    // 3. Filter by category selection
    if (this.#selectedMovCategoria && this.#selectedMovCategoria !== 'ALL') {
      filtered = filtered.filter(m => {
        const cat = isPagoTC(m) ? 'Pago de Tarjeta de Crédito' : (m.categoria_nombre || (m.tipo_mov === 'INGRESO' ? 'Ingreso' : 'General'));
        return cat === this.#selectedMovCategoria;
      });
    }

    // 3b. Filter by medio de pago selection
    if (this.#selectedMovMedio && this.#selectedMovMedio !== 'ALL') {
      filtered = filtered.filter(m => {
        const rawM = (m.medio_pago || '').trim().toLowerCase();
        let normalized = rawM ? rawM.charAt(0).toUpperCase() + rawM.slice(1) : '';
        if (rawM === 'transferencia') normalized = 'Transferencia';
        else if (rawM.includes('tarjeta') || rawM.includes('credito') || rawM.includes('crédito')) normalized = 'Tarjeta de Crédito';
        else if (rawM.includes('debito') || rawM.includes('débito')) normalized = 'Tarjeta de Débito';
        else if (rawM === 'efectivo') normalized = 'Efectivo';
        return normalized === this.#selectedMovMedio;
      });
    }

    // 4. Filter by live search text
    if (this.#movSearch.trim()) {
      const q = this.#movSearch.toLowerCase().trim();
      filtered = filtered.filter(m => {
        const desc = (m.descripcion || '').toLowerCase();
        const cat = (m.categoria_nombre || '').toLowerCase();
        const medio = (m.medio_pago || '').toLowerCase();
        return desc.includes(q) || cat.includes(q) || medio.includes(q);
      });
    }

    // 5. Consolidate Reintegros TC
    const isRefund = (m) => (
      m.id_categoria === 'CAT_REINTEGRO_TC' ||
      (typeof m.descripcion === 'string' && m.descripcion.toLowerCase().startsWith('reintegro tc')) ||
      (typeof m.categoria_nombre === 'string' && m.categoria_nombre.toLowerCase().includes('reintegro tc'))
    );
    const refundItems = filtered.filter(isRefund);
    let displayMovements = filtered.filter(m => !isRefund(m));
    let consolidadoRefund = null;

    if (refundItems.length > 0) {
      const sumRefunds = refundItems.reduce((acc, m) => acc + Math.abs(Number(m.importe || 0)), 0);
      consolidadoRefund = {
        id_movimiento: 'consolidado_reintegros_tc',
        id: 'consolidado_reintegros_tc',
        descripcion: 'Reintegros TC (Ajuste de consumos TC)',
        categoria_nombre: 'Reintegro TC',
        id_categoria: 'CAT_REINTEGRO_TC',
        tipo_mov: 'INGRESO',
        importe: sumRefunds,
        fecha: refundItems[0]?.fecha || new Date().toISOString(),
        medio_pago: 'transferencia',
        items_agrupados: refundItems,
        es_consolidado: true
      };
      displayMovements.push(consolidadoRefund);
    }

    // Calculate sum of filtered
    const totalFiltered = displayMovements.reduce((acc, m) => acc + Math.abs(Number(m.importe || 0)), 0);

    // Update Header Badge and Title
    if (badgeEl) {
      badgeEl.className = 'dh-drilldown-badge badge-' + this.#movFilter.toLowerCase();
    }
    if (titleEl) {
      if (this.#movFilter === 'INGRESO') titleEl.textContent = 'Movimientos: Ingresos';
      else if (this.#movFilter === 'EGRESO') titleEl.textContent = 'Movimientos: Gastos';
      else titleEl.textContent = 'Todos los Movimientos';
    }
    if (summaryEl) {
      const countLabel = displayMovements.length === 1 ? '1 movimiento' : `${displayMovements.length} movimientos`;
      summaryEl.textContent = `${countLabel} • Total: ${this.#formatChartMoney(totalFiltered)}`;
    }

    // Update active tab buttons
    ['all', 'ing', 'egr'].forEach(k => {
      const btn = document.getElementById(`dash-mov-tab-${k}`);
      if (btn) {
        const isAct = (k === 'all' && this.#movFilter === 'ALL') ||
                      (k === 'ing' && this.#movFilter === 'INGRESO') ||
                      (k === 'egr' && this.#movFilter === 'EGRESO');
        btn.classList.toggle('active', isAct);
      }
    });

    if (displayMovements.length === 0) {
      listEl.innerHTML = `
        <div class="dh-empty-state" style="padding:32px 16px;">
          <div class="dh-empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          </div>
          <span>No se encontraron movimientos para esta selección</span>
        </div>
      `;
      return;
    }

    const getCategoryIconSvg = (catName, tipo) => {
      const cat = (catName || '').toLowerCase();
      // Sueldos / Salarios / Honorarios / Trabajo
      if (cat.includes('sueldo') || cat.includes('salario') || cat.includes('honorario') || cat.includes('nomina') || cat.includes('nómina') || cat.includes('laboral') || cat.includes('trabajo') || cat.includes('empleo')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`;
      }
      // Inversiones / Rendimientos / Dividendos
      if (cat.includes('invers') || cat.includes('rendim') || cat.includes('dividend') || cat.includes('plazo fijo') || cat.includes('interes') || cat.includes('interés')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
      }
      // Reintegros / Devoluciones / Reembolsos
      if (cat.includes('reintegro') || cat.includes('devoluc') || cat.includes('reembolso')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`;
      }
      // Ventas / Comercio
      if (cat.includes('venta') || cat.includes('comercio')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`;
      }
      // Alimentos / Supermercado
      if (cat.includes('super') || cat.includes('alimen') || cat.includes('comida')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`;
      }
      // Servicios / Luz / Gas / Internet
      if (cat.includes('serv') || cat.includes('luz') || cat.includes('gas') || cat.includes('internet')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
      }
      // Auto / Combustible / Transporte
      if (cat.includes('auto') || cat.includes('combust') || cat.includes('nafta') || cat.includes('viaje') || cat.includes('transporte')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`;
      }
      // Salud / Farmacia
      if (cat.includes('salud') || cat.includes('farmacia')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`;
      }
      // Vivienda / Alquiler / Hogar
      if (cat.includes('vivienda') || cat.includes('alquiler') || cat.includes('hogar')) {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
      }
      // Default (billetera/carpeta neutral, exactamente igual que el criterio utilizado para Gastos)
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12V8H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>`;
    };

    const formatMedioPago = (mStr) => {
      if (!mStr) return '';
      const s = String(mStr).trim().toLowerCase();
      if (s === 'transferencia') return 'Transferencia';
      if (s.includes('tarjeta') || s.includes('credito') || s.includes('crédito')) return 'Tarjeta de Crédito';
      if (s.includes('debito') || s.includes('débito')) return 'Tarjeta de Débito';
      if (s === 'efectivo') return 'Efectivo';
      return s.charAt(0).toUpperCase() + s.slice(1);
    };

    const renderMovementRow = (r, opts = {}) => {
      const esIngreso = r.tipo_mov === 'INGRESO';
      const iconClass = esIngreso ? 'icon-green' : 'icon-subtle';
      const sign = esIngreso ? '+' : '-';
      const valClass = esIngreso ? 'positivo' : 'negativo';
      const isPago = isPagoTC(r);
      const catName = isPago ? 'Pago Tarjeta de Crédito' : (r.categoria_nombre || (esIngreso ? 'Ingreso' : 'General'));
      const desc = operationInfo(r).description || catName;
      const fechaStr = App.Utils.formatearFecha(r.fecha?.value || r.fecha);
      const medioFmt = formatMedioPago(r.medio_pago);
      const medio = medioFmt ? `<span class="dh-pill-medio">${App.Utils.escapeHtml(medioFmt)}</span>` : '';
      const isConsolidado = !!r.es_consolidado;
      const badgeConsolidado = isConsolidado ? `<span class="badge badge-tc" style="font-size:0.68rem; margin-left:4px;">${r.items_agrupados?.length || 0} reintegros</span>` : '';
      const badgePagoTC = isPago ? `<span class="badge" style="background:rgba(37,99,235,0.12); color:#2563eb; font-size:0.68rem; font-weight:600; padding:2px 7px; border-radius:6px; margin-left:4px;">💳 Flujo de Pago TC</span>` : '';

      const badgeCuota = operationBadge(r);
      const iconMarkup = (opts.hideCatIcon && !isPago)
        ? `<div class="dh-item-dot" style="width:6px; height:6px; border-radius:50%; background:var(--texto-3); opacity:0.6; margin-right:10px; margin-left:4px; flex-shrink:0;"></div>`
        : `<div class="dh-item-icon ${iconClass}">
            ${isPago ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>` : getCategoryIconSvg(catName, r.tipo_mov)}
          </div>`;

      const showCatBadge = !opts.hideCatBadge;
      const catColMarkup = showCatBadge
        ? `<div class="dh-col-cat">
            <span class="dh-cat-pill">${App.Utils.escapeHtml(catName)}</span>
          </div>`
        : '';

      return `
        <div class="dh-drill-row ${!showCatBadge ? 'no-cat' : ''} ${isConsolidado ? 'is-consolidated' : ''} ${isPago ? 'is-pago-tc' : ''}" data-id="${r.id_movimiento || r.id}">
          <div class="dh-col-main">
            ${iconMarkup}
            <div class="dh-col-desc-wrap">
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                <span class="dh-row-desc">${App.Utils.escapeHtml(desc)}</span>
                ${badgeConsolidado}
                ${badgePagoTC}
                ${badgeCuota}
              </div>
              <span class="dh-row-date">${fechaStr}${r.cardFx ? ` · ${App.Utils.formatearMonedaNativa(r.cardFx.original.importe, 'USD')} al oficial venta` : ''}</span>
            </div>
          </div>
          ${catColMarkup}
          <div class="dh-col-medio">
            ${medio}
            ${paymentStatus(r)}
          </div>
          <div class="dh-col-amount ${valClass}">
            ${sign} ${this.#formatChartMoney(r.importe)}
          </div>
        </div>
      `;
    };

    // Separate into Ingresos and Egresos
    const ingresos = displayMovements.filter(m => financialKind(m) === 'INCOME');
    const egresos = displayMovements.filter(m => financialKind(m) === 'EXPENSE');
    const transfers = displayMovements.filter(m => !['INCOME','EXPENSE'].includes(financialKind(m)));

    // Group Egresos by category
    const catGroups = {};
    egresos.forEach(m => {
      const isPago = isPagoTC(m);
      const catName = isPago ? 'Pago de Tarjeta de Crédito' : (m.categoria_nombre || 'General');
      if (!catGroups[catName]) {
        const catDef = (window._appCategorias || []).find(c => c.id_categoria === m.id_categoria || (c.nombre && c.nombre.toLowerCase() === catName.toLowerCase()));
        catGroups[catName] = {
          name: catName,
          jerarquia: isPago ? '99 - Flujo de Tarjetas' : (catDef?.jerarquia || ''),
          items: [],
          subtotal: 0
        };
      }
      catGroups[catName].items.push(m);
      catGroups[catName].subtotal += Math.abs(Number(m.importe || 0));
    });

    // Sort Egresos categories by jerarquia (e.g. '0 - Gastos vivienda'), then alphabetically
    const sortedCatGroups = Object.values(catGroups).sort((a, b) => {
      const jA = (a.jerarquia || '').trim();
      const jB = (b.jerarquia || '').trim();
      if (jA && jB) {
        return jA.localeCompare(jB, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (jA && !jB) return -1;
      if (!jA && jB) return 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    // Group Ingresos by category
    const incomeCatGroups = {};
    ingresos.forEach(m => {
      const catName = m.categoria_nombre || 'Ingresos Varios';
      if (!incomeCatGroups[catName]) {
        const catDef = (window._appCategorias || []).find(c => c.id_categoria === m.id_categoria || (c.nombre && c.nombre.toLowerCase() === catName.toLowerCase()));
        incomeCatGroups[catName] = {
          name: catName,
          jerarquia: catDef?.jerarquia || '',
          items: [],
          subtotal: 0
        };
      }
      incomeCatGroups[catName].items.push(m);
      incomeCatGroups[catName].subtotal += Math.abs(Number(m.importe || 0));
    });

    // Sort Ingresos categories by jerarquia, then alphabetically
    const sortedIncomeCatGroups = Object.values(incomeCatGroups).sort((a, b) => {
      const jA = (a.jerarquia || '').trim();
      const jB = (b.jerarquia || '').trim();
      if (jA && jB) {
        return jA.localeCompare(jB, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (jA && !jB) return -1;
      if (!jA && jB) return 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    let accordionsHtml = '';

    // If Ingresos present and allowed by filter, render Ingresos master accordion containing category accordions
    if (ingresos.length > 0 && this.#movFilter !== 'EGRESO') {
      const subtotalIngresos = ingresos.reduce((acc, m) => acc + Math.abs(Number(m.importe || 0)), 0);

      let incomeCategoriesHtml = '';
      sortedIncomeCatGroups.forEach(group => {
        incomeCategoriesHtml += `
          <div class="finset-cat-accordion is-open" data-cat-group="${App.Utils.escapeHtml(group.name)}">
            <div class="fca-header" role="button" tabindex="0" title="Clic para expandir / colapsar">
              <div class="fca-header-left">
                <span class="fca-chevron">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                </span>
                <span class="fca-icon icon-subtle">
                  ${getCategoryIconSvg(group.name, 'INGRESO')}
                </span>
                <span class="fca-title">${App.Utils.escapeHtml(group.name)}</span>
                ${group.jerarquia ? `<span class="fca-badge-jerarquia" title="Jerarquía">${App.Utils.escapeHtml(group.jerarquia)}</span>` : ''}
                <span class="fca-count">${group.items.length} ${group.items.length === 1 ? 'ingreso' : 'ingresos'}</span>
              </div>
              <div class="fca-header-right">
                <span class="fca-subtotal positivo">+ ${this.#formatChartMoney(group.subtotal)}</span>
              </div>
            </div>
            <div class="fca-body">
              ${group.items.map(m => renderMovementRow(m, { hideCatIcon: true, hideCatBadge: true })).join('')}
            </div>
          </div>
        `;
      });

      accordionsHtml += `
        <div class="finset-cat-accordion is-open is-income" data-cat-group="Ingresos">
          <div class="fca-header" role="button" tabindex="0" title="Clic para expandir / colapsar">
            <div class="fca-header-left">
              <span class="fca-chevron">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              </span>
              <span class="fca-icon icon-green">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              </span>
              <span class="fca-title">Ingresos</span>
              <span class="fca-count">${ingresos.length} ${ingresos.length === 1 ? 'ingreso' : 'ingresos'}</span>
            </div>
            <div class="fca-header-right">
              <span class="fca-subtotal positivo">+ ${this.#formatChartMoney(subtotalIngresos)}</span>
            </div>
          </div>
          <div class="fca-body fca-body-nested">
            ${incomeCategoriesHtml}
          </div>
        </div>
      `;
    }

    // If Egresos present and allowed by filter, render Gastos master accordion containing category accordions
    if (egresos.length > 0 && this.#movFilter !== 'INGRESO') {
      const subtotalEgresos = egresos.reduce((acc, m) => acc + Math.abs(Number(m.importe || 0)), 0);

      let expenseCategoriesHtml = '';
      sortedCatGroups.forEach(group => {
        expenseCategoriesHtml += `
          <div class="finset-cat-accordion is-open" data-cat-group="${App.Utils.escapeHtml(group.name)}">
            <div class="fca-header" role="button" tabindex="0" title="Clic para expandir / colapsar">
              <div class="fca-header-left">
                <span class="fca-chevron">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                </span>
                <span class="fca-icon icon-subtle">
                  ${getCategoryIconSvg(group.name, 'EGRESO')}
                </span>
                <span class="fca-title">${App.Utils.escapeHtml(group.name)}</span>
                ${group.jerarquia ? `<span class="fca-badge-jerarquia" title="Jerarquía">${App.Utils.escapeHtml(group.jerarquia)}</span>` : ''}
                <span class="fca-count">${group.items.length} ${group.items.length === 1 ? 'gasto' : 'gastos'}</span>
              </div>
              <div class="fca-header-right">
                <span class="fca-subtotal negativo">- ${this.#formatChartMoney(group.subtotal)}</span>
              </div>
            </div>
            <div class="fca-body">
              ${group.items.map(m => renderMovementRow(m, { hideCatIcon: true, hideCatBadge: true })).join('')}
            </div>
          </div>
        `;
      });

      accordionsHtml += `
        <div class="finset-cat-accordion is-open is-expense" data-cat-group="Gastos">
          <div class="fca-header" role="button" tabindex="0" title="Clic para expandir / colapsar">
            <div class="fca-header-left">
              <span class="fca-chevron">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              </span>
              <span class="fca-icon icon-red">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/></svg>
              </span>
              <span class="fca-title">Gastos</span>
              <span class="fca-count">${egresos.length} ${egresos.length === 1 ? 'gasto' : 'gastos'}</span>
            </div>
            <div class="fca-header-right">
              <span class="fca-subtotal negativo">- ${this.#formatChartMoney(subtotalEgresos)}</span>
            </div>
          </div>
          <div class="fca-body fca-body-nested">
            ${expenseCategoriesHtml}
          </div>
        </div>
      `;
    }

    if (transfers.length && this.#movFilter === 'ALL') {
      accordionsHtml += `<details class="planning-transfers"><summary>Ahorro, inversión y pagos internos · ${transfers.length} registros</summary><p class="planning-note">No suman consumo ni ingresos ganados.</p>${transfers.map(r=>renderMovementRow(r)).join('')}</details>`;
    }
    if (!accordionsHtml) {
      listEl.innerHTML = `
        <div class="dh-empty-state" style="padding:32px 16px;">
          <div class="dh-empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          </div>
          <span>No se encontraron movimientos para esta selección</span>
        </div>
      `;
      return;
    }

    listEl.innerHTML = `<div class="dh-accordions-wrap" style="max-height:480px; overflow-y:auto; padding-right:4px;">${accordionsHtml}</div>`;

    // Accordion toggle click listener
    listEl.querySelectorAll('.fca-header').forEach(headerEl => {
      headerEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const acc = headerEl.closest('.finset-cat-accordion');
        if (acc) acc.classList.toggle('is-open');
      });
    });

    // Row click listeners
    listEl.querySelectorAll('.dh-drill-row').forEach(rowEl => {
      rowEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = rowEl.dataset.id;
        const payment = e.target.closest('[data-toggle-pago]');
        if (payment) {
          const movement = displayMovements.find(m => (m.id_movimiento || m.id) == id);
          if (movement) togglePayment(payment, movement);
          return;
        }
        if (id === 'consolidado_reintegros_tc' && consolidadoRefund) {
          this.#abrirModalDetalleMov(consolidadoRefund);
          return;
        }
        const row = displayMovements.find(m => (m.id_movimiento || m.id) == id);
        if (row) this.#abrirModalDetalleMov(row);
      });
    });
  }

  abrirModalDetalleMovById(id) {
    const row = [...this.#movData, ...this.#historyMovs].find(m => (m.id_movimiento || m.id) == id);
    if (row) {
      this.#abrirModalDetalleMov(row);
      return true;
    }
    return false;
  }

  #abrirModalDetalleMov(row) {
    const estimate = row.cardFx ? row.importe : null;
    if (row.cardFx) row = row.cardFx.original;
    // Caso especial: Reintegros TC consolidados
    if (row.es_consolidado || (row.items_agrupados && row.items_agrupados.length > 0)) {
      const detailModal = new App.Modal('modal-dash-mov-detail');
      detailModal.open({
        titulo: 'Reintegros TC (Ajuste de consumos TC)',
        icono: 'trending_up',
        size: 'md',
        body: `
          <div class="detail-grid" style="margin-bottom:16px;">
            <div class="detail-item">
              <span class="detail-label">Total Reintegros</span>
              <span class="detail-value detail-amount positivo">+ ${App.Utils.formatearMoneda(row.importe)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Tipo</span>
              <span class="detail-value"><span class="tipo-mov tipo-ingreso">INGRESO</span></span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Cantidad</span>
              <span class="detail-value">${row.items_agrupados.length} operaciones</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Categoría</span>
              <span class="detail-value">Reintegro TC</span>
            </div>
          </div>

          <div style="border:1px solid var(--borde); border-radius:var(--r); overflow:hidden;">
            <div style="padding:10px 14px; background:var(--bg-subtle, #f8fafc); font-weight:600; font-size:0.82rem; border-bottom:1px solid var(--borde); display:flex; justify-content:space-between;">
              <span>Detalle de Reintegros Individuales</span>
              <span style="color:var(--texto-3);">${row.items_agrupados.length} items</span>
            </div>
            <div style="max-height:220px; overflow-y:auto;">
              ${row.items_agrupados.map(item => `
                <div style="display:flex; align-items:center; justify-content:space-between; padding:9px 14px; border-bottom:1px solid var(--borde-subtle, rgba(0,0,0,0.04)); font-size:0.82rem;">
                  <div style="display:flex; flex-direction:column; gap:2px;">
                    <span style="font-weight:600; color:var(--texto);">${App.Utils.escapeHtml(item.descripcion)}</span>
                    <span style="font-size:0.74rem; color:var(--texto-3);">${App.Utils.formatearFecha(item.fecha?.value || item.fecha)} • ${App.Utils.escapeHtml(item.medio_pago || 'Transferencia')}</span>
                  </div>
                  <span style="font-weight:700; color:var(--verde); white-space:nowrap; margin-left:12px;">+ ${App.Utils.formatearMoneda(item.importe)}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div style="margin-top:14px; padding:10px 12px; background:rgba(99,102,241,0.08); border-radius:var(--r); font-size:0.80rem; color:var(--texto-2); display:flex; align-items:center; gap:8px;">
            ${App.Icons.get('info', 'icon-sm')}
            <span>Estos reintegros compensan automáticamente en tu cuenta principal los consumos con tarjeta imputados a otras cuentas.</span>
          </div>
        `,
        confirmLabel: '',
        cancelLabel: 'Cerrar'
      });
      const cb = detailModal.el.querySelector('.modal-confirm');
      if (cb) cb.style.display = 'none';
      return;
    }

    const esIngreso = row.tipo_mov === 'INGRESO';
    const colorClass = esIngreso ? 'positivo' : 'negativo';
    const medioPago = row.medio_pago || '—';

    const badges = [];
    const isPagoTarjeta = (
      row.is_pago_tc ||
      row.id_categoria === 'CAT_PAGO_TC' ||
      (typeof row.descripcion === 'string' && row.descripcion.toLowerCase().startsWith('pago resumen:')) ||
      (typeof row.categoria_nombre === 'string' && row.categoria_nombre.toLowerCase().includes('pago de tarjeta'))
    );
    if (isPagoTarjeta) badges.push('<span class="badge" style="background:rgba(37,99,235,0.12); color:#2563eb; font-weight:600;">💳 Flujo de Pago TC</span>');
    badges.push(operationBadge(row));
    if (row.split_group_id) badges.push('<span class="badge badge-split">Split</span>');
    if (row.id_consumo_tarjeta_origen) badges.push('<span class="badge badge-tc">Tarjeta</span>');
    if (row.id_transfer_ahorro) badges.push('<span class="badge badge-ahorro">Ahorro</span>');
    if (row.id_transfer_inversion) badges.push('<span class="badge badge-ahorro">Inversión</span>');

    const isAutoGenerated = !!row.id_consumo_tarjeta_origen || !!row.id_transfer_ahorro || !!row.id_transfer_inversion || isPagoTarjeta;

    const detailModal = new App.Modal('modal-dash-mov-detail');
    detailModal.open({
      titulo: operationInfo(row).description,
      icono: esIngreso ? 'trending_up' : 'trending_down',
      size: 'md',
      body: `
        <div class="detail-grid">
          <div class="detail-item">
            <span class="detail-label">Importe</span>
            <span class="detail-value detail-amount ${colorClass}">${App.Utils.formatearMonedaNativa(row.importe, row.moneda || 'ARS')}</span>
            ${estimate == null ? '' : `<span class="detail-label">Equivalente estimado: ${App.Utils.formatearMonedaNativa(estimate, 'ARS')}</span>`}
          </div>
          <div class="detail-item">
            <span class="detail-label">Tipo</span>
            <span class="detail-value"><span class="tipo-mov tipo-${row.tipo_mov?.toLowerCase()}">${App.Utils.escapeHtml(row.tipo_mov)}</span></span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Fecha</span>
            <span class="detail-value">${App.Utils.formatearFecha(row.fecha?.value || row.fecha)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Categoría</span>
            <span class="detail-value">${App.Utils.escapeHtml(isPagoTarjeta ? 'Pago Tarjeta de Crédito' : (row.categoria_nombre || 'General'))}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Método de Pago</span>
            <span class="detail-value">${App.Utils.escapeHtml(medioPago)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Etiquetas</span>
            <span class="detail-value">${badges.length > 0 ? badges.join(' ') : '<span style="color:var(--texto-3)">Ninguna</span>'}</span>
          </div>
        </div>
        ${isPagoTarjeta ? `
        <div style="margin-top:16px;padding:12px;background:rgba(37,99,235,0.08);border-radius:var(--r);font-size:0.82rem;color:var(--texto-2);display:flex;align-items:center;gap:8px;">
          ${App.Icons.get('info', 'icon-sm')}
          <span><strong>Liquidación de Tarjeta:</strong> Este movimiento registra el débito del resumen para cancelar la tarjeta. Siguiendo las mejores prácticas financieras (Monarch / Copilot), no duplica tus gastos ya que las compras individuales se encuentran desglosadas en sus categorías correspondientes.</span>
        </div>` : (!isAutoGenerated ? `
        <div class="detail-actions">
          <button class="btn btn-ghost" id="dash-mov-edit">${App.Icons.get('edit', 'icon-sm')} Editar</button>
          <button class="btn btn-danger" id="dash-mov-delete">${App.Icons.get('delete', 'icon-sm')} Eliminar</button>
        </div>` : `
        <div style="margin-top:16px;padding:12px;background:var(--primary-tint);border-radius:var(--r);font-size:0.82rem;color:var(--texto-2)">
          ${App.Icons.get('info', 'icon-sm')} Este movimiento fue generado automáticamente. Editálo desde su módulo de origen.
        </div>`)}
      `,
      confirmLabel: '',
      cancelLabel: 'Cerrar'
    });
    const cb = detailModal.el.querySelector('.modal-confirm');
    if (cb) cb.style.display = 'none';

    document.getElementById('dash-mov-edit')?.addEventListener('click', () => {
      detailModal.close();
      this.#abrirModalEdicionMov(row);
    });
    document.getElementById('dash-mov-delete')?.addEventListener('click', () => {
      detailModal.close();
      this.#eliminarMov(row);
    });
  }

  #abrirModalEdicionMov(row) {
    if (App.Modules?.movimientos) {
      App.Modules.movimientos.abrirEdicion(row);
      return;
    }
    const modal = new App.Modal('modal-dash-mov-edit');
    const tipo = row.tipo_mov;
    const esIngreso = tipo === 'INGRESO';

    const categorias = window._appCategorias || [];
    const categoriasFiltradas = categorias.filter(c => c.tipo_mov === tipo && c.activa);
    const optsCateg = categoriasFiltradas.map(c => `<option value="${c.id_categoria}" ${row.id_categoria === c.id_categoria ? 'selected' : ''}>${App.Utils.escapeHtml(c.nombre)}</option>`).join('');

    const rawFecha = (row.fecha?.value || row.fecha || '').substring(0, 10);
    const cuentas = (App.Store?.cuentas && App.Store.cuentas.length) ? App.Store.cuentas : [];
    const activeAccId = row.id_cuenta_principal || App.Store?.cuenta;
    const optsCuentas = cuentas.map(c => `<option value="${c.id_cuenta_principal}" ${activeAccId === c.id_cuenta_principal ? 'selected' : ''}>${App.Utils.escapeHtml(c.nombre)}</option>`).join('');

    const body = `
      <form id="form-dash-mov-edit" class="form-grid">
        <input type="hidden" name="id_movimiento" value="${row.id_movimiento}">
        <div class="form-group">
          <label>Monto</label>
          <input class="input" type="number" name="importe" step="0.01" value="${row.importe}" required>
        </div>
        <div class="form-group">
          <label>Fecha</label>
          <input class="input" type="date" name="fecha" value="${rawFecha}" required>
        </div>
        <div class="form-group">
          <label>Categoría</label>
          <select class="input" name="id_categoria" required>${optsCateg}</select>
        </div>
        <div class="form-group">
          <label>Cuenta</label>
          <select class="input" name="id_cuenta">${optsCuentas}</select>
        </div>
        <div class="form-group">
          <label>Medio de Pago</label>
          <select class="input" name="medio_pago">
            <option value="transferencia" ${row.medio_pago === 'transferencia' ? 'selected' : ''}>Transferencia</option>
            <option value="efectivo" ${row.medio_pago === 'efectivo' ? 'selected' : ''}>Efectivo</option>
            <option value="debito" ${row.medio_pago === 'debito' ? 'selected' : ''}>Débito</option>
            ${!esIngreso ? `<option value="credito" ${row.medio_pago === 'credito' ? 'selected' : ''}>Tarjeta Crédito</option>` : ''}
          </select>
        </div>
        <div class="form-group full-width">
          <label>Descripción</label>
          <input class="input" type="text" name="descripcion" value="${App.Utils.escapeHtml(row.descripcion)}" required>
        </div>
      </form>
    `;

    modal.open({
      titulo: 'Editar Movimiento',
      body: body,
      confirmLabel: 'Actualizar',
      onConfirm: async (m) => {
        const fd = new FormData(m.getForm());
        const payload = {
          idCuenta: fd.get('id_cuenta') || row.id_cuenta_principal || App.Store.cuenta,
          tipo: tipo,
          fecha: fd.get('fecha'),
          idCategoria: fd.get('id_categoria'),
          descripcion: fd.get('descripcion'),
          importe: Number(fd.get('importe')),
          medioPago: fd.get('medio_pago')
        };

        const isCuotaDesc = (row.descripcion || '').match(/\(Cuota\s+(\d+)\/(\d+)\)/i) || (row.descripcion || '').match(/\((\d+)\/(\d+)\)/);
        const esSerio = !!row.recur_group_id || !!row.split_group_id || (row.cuota_total && Number(row.cuota_total) > 1) || !!isCuotaDesc;
        const isSplitGroup = !row.recur_group_id && !!row.split_group_id;

        const doUpdate = async (scope) => {
          m.setLoading(true);
          try {
            const req = {
              data: payload,
              original: {
                movimientoId: row.id_movimiento,
                recurGroupId: row.recur_group_id || null,
                splitGroupId: row.split_group_id || null,
                fecha: rawFecha
              },
              scope: scope
            };
            await App.API.call('api_updateMovimiento', req);
            App.Toast.success('Movimiento actualizado.');
            m.close();
            App.API.invalidateAll();
            App.Events.emit('data:changed');
            await this.cargar();
          } catch (err) {
            m.setLoading(false);
            App.Toast.error(err.message);
          }
        };

        if (esSerio) {
          const scopeModal = new App.Modal('modal-dash-scope');
          scopeModal.open({
            titulo: isSplitGroup ? 'Editar distribución (Split)' : 'Editar serie',
            body: `
              <p>${isSplitGroup ? 'Este movimiento forma parte de una distribución entre cuentas (Split). ¿Qué deseas actualizar?' : 'Este movimiento pertenece a una serie. ¿Qué deseas actualizar?'}</p>
              <div style="display:flex;flex-direction:column;gap:var(--space-3);margin-top:var(--space-4)">
                <button type="button" class="btn btn-ghost" id="dash-edit-single">Solo este movimiento</button>
                <button type="button" class="btn btn-primary" id="dash-edit-series">${isSplitGroup ? 'Toda la distribución (Split)' : 'Este y los futuros (Serie)'}</button>
              </div>`,
            confirmLabel: '',
            cancelLabel: 'Cancelar',
            onCancel: () => {
              m.setLoading(false);
            }
          });
          document.getElementById('dash-edit-single')?.addEventListener('click', () => {
            scopeModal.close();
            doUpdate('SINGLE');
          });
          document.getElementById('dash-edit-series')?.addEventListener('click', () => {
            scopeModal.close();
            doUpdate(isSplitGroup ? 'GROUP' : 'SERIES');
          });
        } else {
          await doUpdate('SINGLE');
        }
      }
    });
  }

  async #eliminarMov(row) {
    const isCuotaDesc = (row.descripcion || '').match(/\(Cuota\s+(\d+)\/(\d+)\)/i) || (row.descripcion || '').match(/\((\d+)\/(\d+)\)/);
    const esSerio = !!row.recur_group_id || !!row.split_group_id || (row.cuota_total && Number(row.cuota_total) > 1) || !!isCuotaDesc;
    const isSplitGroup = !row.recur_group_id && !!row.split_group_id;

    const doDelete = async (scope) => {
      try {
        const req = {
          id: row.id_movimiento,
          recurGroupId: row.recur_group_id || null,
          splitGroupId: row.split_group_id || null,
          fecha: row.fecha?.value || row.fecha,
          scope
        };
        await App.API.call('api_deleteMovimiento', req);
        App.Toast.success('Movimiento eliminado.');
        App.API.invalidateAll();
        App.Events.emit('data:changed');
        await this.cargar();
      } catch (err) {
        App.Toast.error(err.message);
      }
    };

    if (!esSerio) {
      const confirmModal = new App.Modal('modal-dash-del-single');
      confirmModal.open({
        titulo      : 'Confirmar eliminación',
        body        : `<p>¿Eliminar el movimiento <strong>${App.Utils.escapeHtml(row.descripcion)}</strong>?</p>`,
        confirmLabel: 'Eliminar',
        danger      : true,
        onConfirm   : async () => {
          confirmModal.close();
          await doDelete('SINGLE');
        }
      });
    } else {
      const scopeModal = new App.Modal('modal-dash-del-scope');
      scopeModal.open({
        titulo: isSplitGroup ? 'Eliminar distribución (Split)' : 'Eliminar serie',
        body: `
          <p>${isSplitGroup ? 'Este movimiento forma parte de una distribución entre cuentas (Split). ¿Qué deseas eliminar?' : 'Este movimiento pertenece a una serie. ¿Qué deseas eliminar?'}</p>
          <div style="display:flex;flex-direction:column;gap:var(--space-3);margin-top:var(--space-4)">
            <button type="button" class="btn btn-ghost" id="dash-del-single">Solo este movimiento</button>
            <button type="button" class="btn btn-danger" id="dash-del-series">${isSplitGroup ? 'Toda la distribución (Split)' : 'Toda la serie'}</button>
          </div>`,
        confirmLabel: '',
        cancelLabel : 'Cancelar',
        onConfirm   : null
      });
      document.getElementById('dash-del-single')?.addEventListener('click', () => {
        scopeModal.close();
        doDelete('SINGLE');
      });
      document.getElementById('dash-del-series')?.addEventListener('click', () => {
        scopeModal.close();
        doDelete(isSplitGroup ? 'GROUP' : 'SERIES');
      });
    }
  }


}

// Registrar

App.log('module-dashboard', 'init', 'DashboardModule registrado');
