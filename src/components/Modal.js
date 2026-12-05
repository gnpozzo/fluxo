import DOMPurify from 'dompurify';
'use strict';
/* ============================================================
   component-modal.html — v5.0.0
   Modal genérico reutilizable. Cada módulo instancia el suyo.
   Soporta: header, body, footer, tamaños, confirmación peligrosa.
   Se registra en window.App.Modal (clase exportada)
   ============================================================ */

// --- SECCIÓN 0: CLASE Modal ---

export class Modal {

  #id;
  #previousFocus=null;
  #el       = null;
  #overlay  = null;
  #onConfirm = null;
  #confirming = false;
  #onCancel  = null;

  /**
   * @param {string} id  ID único del modal (ej: 'modal-movimientos')
   */
  constructor(id) {
    this.#id = id;
    this.#build();
    App.log('Modal', 'constructor', `Modal "${id}" creado`);
  }

  // --- SECCIÓN 1: API PÚBLICA ---

  /**
   * Abre el modal con configuración opcional.
   * @param {Object} opts
   * @param {string}   opts.titulo
   * @param {string}   opts.body          HTML del cuerpo
   * @param {string}   [opts.confirmLabel='Guardar']
   * @param {string}   [opts.cancelLabel='Cancelar']
   * @param {boolean}  [opts.danger=false]  botón confirmar en rojo
   * @param {string}   [opts.size='md']    'sm'|'md'|'lg'|'xl'
   * @param {Function} [opts.onConfirm]
   * @param {Function} [opts.onCancel]
   */
  open({
    titulo       = '',
    icono        = null,
    body         = '',
    confirmLabel = 'Guardar',
    cancelLabel  = 'Cancelar',
    danger       = false,
    size         = 'md',
    onConfirm    = null,
    onCancel     = null
  } = {}) {
    this.#previousFocus=document.activeElement;
    // The previous action's acknowledgement must not cover a new form's buttons.
    App.Toast?.dismissSuccess?.();
    this.#onConfirm = onConfirm;
    this.#onCancel  = onCancel;

    let titleHtml = titulo;
    if (icono && App.Icons.has(icono)) {
      titleHtml = `<span style="margin-right:8px; display:inline-flex; align-items:center; color:var(--primary);">${App.Icons.get(icono)}</span>` + titulo;
    }
    
    this.#el.querySelector('.modal-title').innerHTML = DOMPurify.sanitize(titleHtml);
    this.#el.querySelector('.modal-body').innerHTML  = DOMPurify.sanitize(body);

    const btnConfirm = this.#el.querySelector('.modal-confirm');
    if (btnConfirm) {
      btnConfirm.textContent = confirmLabel;
      btnConfirm.style.display = confirmLabel ? '' : 'none';
      btnConfirm.classList.toggle('btn-danger', danger);
      btnConfirm.classList.toggle('btn-primary', !danger);
      btnConfirm.disabled = false;
    }

    const btnCancel = this.#el.querySelector('.modal-cancel');
    if (btnCancel) {
      btnCancel.textContent = cancelLabel;
      btnCancel.style.display = cancelLabel ? '' : 'none';
    }

    // Tamaño
    const dialog = this.#overlay.querySelector('.modal-dialog');
    dialog.className = `modal-dialog modal-${size}`;

    // Mostrar
    this.#overlay.classList.add('modal-open');
    document.body.classList.add('modal-active');

    // Focus trap: primer input o botón confirmar
    setTimeout(() => {
      const firstInput = this.#el.querySelector('input, select, textarea');
      const targetFocus = firstInput || btnConfirm;
      if (targetFocus) targetFocus.focus();
    }, 50);

    App.log('Modal', 'open', `"${this.#id}" abierto`);
    return this;
  }

  /**
   * Cierra el modal sin ejecutar onConfirm.
   */
  close() {
    this.#overlay.classList.remove('modal-open');
    if (!document.querySelector('.modal-overlay.modal-open')) {
      document.body.classList.remove('modal-active');
    }
    this.setLoading(false);
    if(this.#previousFocus?.isConnected) this.#previousFocus.focus();
    this.#onConfirm = null;
    this.#onCancel  = null;
    App.log('Modal', 'close', `"${this.#id}" cerrado`);
    return this;
  }

  /**
   * Activa/desactiva el spinner de carga en el botón confirmar.
   * @param {boolean} loading
   */
  setLoading(loading) {
    const btn = this.#el.querySelector('.modal-confirm');
    if (!btn) return;
    if(loading && !btn.disabled) btn.dataset.originalLabel=btn.textContent;
    btn.disabled=loading;
    if(loading) btn.innerHTML='<span class="spinner spinner-sm"></span> Procesando...';
    else if(btn.dataset.originalLabel) {btn.textContent=btn.dataset.originalLabel;delete btn.dataset.originalLabel;}

  }

  /**
   * Obtiene el formulario dentro del modal (si existe).
   * @returns {HTMLFormElement|null}
   */
  getForm() {
    return this.#el.querySelector('form');
  }

  /**
   * Retorna el elemento DOM del modal.
   * @returns {HTMLElement}
   */
  get el() { return this.#el; }

  // --- SECCIÓN 2: PRIVADOS ---

  /** Construye el HTML del modal e inserta en body */
  #build() {
    if (document.getElementById(this.#id)) {
      this.#overlay = document.getElementById(this.#id);
      this.#el      = this.#overlay.querySelector('.modal-content');
      return;
    }

    this.#overlay = document.createElement('div');
    this.#overlay.id        = this.#id;
    this.#overlay.className = 'modal-overlay';
    this.#overlay.setAttribute('role', 'dialog');
    this.#overlay.setAttribute('aria-modal', 'true');
    this.#overlay.setAttribute('aria-labelledby', `${this.#id}-title`);

    this.#overlay.innerHTML = `
      <div class="modal-dialog modal-md">
        <div class="modal-content">
          <header class="modal-header">
            <h2 class="modal-title" id="${this.#id}-title"></h2>
            <button class="modal-x btn-icon" aria-label="Cerrar">
              ${App.Icons.get('close', 'icon-md')}
            </button>
          </header>
          <div class="modal-body"></div>
          <footer class="modal-footer">
            <button class="modal-cancel  btn btn-ghost">Cancelar</button>
            <button class="modal-confirm btn btn-primary">Guardar</button>
          </footer>
        </div>
      </div>
    `;

    document.body.appendChild(this.#overlay);
    this.#el = this.#overlay.querySelector('.modal-content');

    // Listeners
    this.#overlay.querySelector('.modal-x').addEventListener('click',     () => this.#handleCancel());
    this.#overlay.querySelector('.modal-cancel').addEventListener('click', () => this.#handleCancel());
    this.#overlay.querySelector('.modal-confirm').addEventListener('click',() => this.#handleConfirm());

    // Click fuera cierra solo si tanto mousedown como mouseup ocurrieron en el overlay.
    // Esto evita que el modal se cierre accidentalmente al arrastrar el mouse para seleccionar texto dentro de un input o campo.
    let isMouseDownOnOverlay = false;

    this.#overlay.addEventListener('mousedown', (e) => {
      isMouseDownOnOverlay = (e.target === this.#overlay);
    });

    this.#overlay.addEventListener('mouseup', (e) => {
      if (isMouseDownOnOverlay && e.target === this.#overlay) {
        this.#handleCancel();
      }
      isMouseDownOnOverlay = false;
    });

    this.#overlay.addEventListener('keydown',e=>{
      if(e.key!=='Tab' || !this.#overlay.classList.contains('modal-open')) return;
      const controls=[...this.#el.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')].filter(el=>el.getClientRects().length);
      const first=controls[0],last=controls.at(-1);
      if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();}
    });
    // ESC cierra
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.#overlay.classList.contains('modal-open')) {
        this.#handleCancel();
      }
    });
  }

  async #handleConfirm() {
    if (this.#confirming) return;
    const form=this.getForm();
    if(form && !form.reportValidity()) return;
    this.#confirming=true;
    this.setLoading(true);
    try {
      if (typeof this.#onConfirm === 'function') await this.#onConfirm(this);
      else this.close();
    } catch(error) {
      App.Toast.error(error.message || 'No se pudo guardar.');
    } finally {
      this.#confirming=false;
      this.setLoading(false);
    }
  }

  #handleCancel() {
    if (typeof this.#onCancel === 'function') this.#onCancel(this);
    this.close();
  }
}

// Exportar clase al namespace para que los módulos la instancien
App.Modal = Modal;
App.log('component-modal', 'init', 'App.Modal (clase) registrada');
