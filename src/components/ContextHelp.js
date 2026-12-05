import { resolveHelp } from '../core/HelpCatalog.js';

const selectors='.finset-kpi-title,.finset-card-title,.fintech-card-title,.kpi-label,.portfolio-kpi-label,.fsc-title,.planning-heading h2,.planning-metrics span,.planning-table th,.planning-pending h3,.planning-fields label,.planning-controls label,.modal-open .form-group>label,.modal-open .planning-form h3,.modal-open label,.adm-section h2,#vista-admin h2,.gemini-panel-header-title>span:first-of-type';

export function installContextHelp() {
  const popup=document.createElement('div');popup.id='fluxo-context-help';popup.className='context-help-popup';popup.setAttribute('role','tooltip');popup.hidden=true;
  const heading=document.createElement('strong'),description=document.createElement('p');popup.append(heading,description);document.body.append(popup);
  let active=null,pinned=false,closeTimer,scheduled=false;
  const scopeOf=element=>element.closest('[id^="vista-"]')?.id.replace('vista-','') || '';
  const labelOf=element=>[...element.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE || (n.nodeType===Node.ELEMENT_NODE && !n.matches('input,select,textarea,button,.required-mark'))).map(n=>n.textContent).join(' ').trim();
  function close() {
    clearTimeout(closeTimer);
    if(active){active.removeAttribute('aria-describedby');active.setAttribute('aria-expanded','false');}
    active=null;pinned=false;popup.hidden=true;
  }
  function position() {
    if(!active?.isConnected){close();return;}
    const rect=active.getBoundingClientRect(),width=popup.offsetWidth,height=popup.offsetHeight;
    popup.style.left=Math.max(12,Math.min(rect.left,window.innerWidth-width-12))+'px';
    const top=rect.bottom+8+height<=window.innerHeight-12?rect.bottom+8:rect.top-height-8;
    popup.style.top=Math.max(12,Math.min(top,window.innerHeight-height-12))+'px';
  }
  function open(button,pin=false) {
    clearTimeout(closeTimer);
    if(active && active!==button)close();
    const topic=resolveHelp(button.dataset.helpScope,button.dataset.helpLabel);if(!topic)return;
    active=button;pinned=pin;heading.textContent=topic.title;description.textContent=topic.text;popup.hidden=false;
    button.setAttribute('aria-describedby',popup.id);button.setAttribute('aria-expanded','true');position();
  }
  function scan() {
    scheduled=false;
    if(active && !active.isConnected)close();
    for(const target of document.querySelectorAll(selectors)) {
      if(target.closest('.context-help-popup,.ux-filter-storage'))continue;
      const label=labelOf(target),scope=scopeOf(target),topic=resolveHelp(scope,label);
      let button=target.querySelector(':scope > .context-help-trigger');
      if(!topic){button?.remove();continue;}
      if(!button){
        button=document.createElement('button');button.type='button';button.className='context-help-trigger';
        const icon=document.createElement('span');icon.textContent='!';icon.setAttribute('aria-hidden','true');button.append(icon);target.append(button);
      }
      button.dataset.helpScope=scope;button.dataset.helpLabel=label;button.setAttribute('aria-label','Ayuda: '+topic.title);
      if(!button.hasAttribute('aria-expanded'))button.setAttribute('aria-expanded','false');
    }
  }
  const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(scan);}};
  new MutationObserver(records=>{
    if(records.some(r=>!r.target.closest?.('.context-help-trigger,.context-help-popup') && [...r.addedNodes,...r.removedNodes].some(n=>!n.matches?.('.context-help-trigger'))))schedule();
  }).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click',event=>{
    const button=event.target.closest('.context-help-trigger');
    if(button){event.preventDefault();event.stopPropagation();if(active===button && pinned)close();else open(button,true);return;}
    if(!popup.contains(event.target))close();
  },true);
  document.addEventListener('pointerdown',event=>{if(event.target.closest('.context-help-trigger'))event.stopPropagation();},true);
  document.addEventListener('pointerover',event=>{const button=event.target.closest('.context-help-trigger');if(button && event.pointerType==='mouse' && !(active===button && pinned))open(button);if(popup.contains(event.target))clearTimeout(closeTimer);});
  document.addEventListener('pointerout',event=>{
    if(pinned || (!event.target.closest('.context-help-trigger') && !popup.contains(event.target)))return;
    if(active?.contains(event.relatedTarget) || popup.contains(event.relatedTarget))return;
    closeTimer=setTimeout(close,150);
  });
  document.addEventListener('focusin',event=>{const button=event.target.closest('.context-help-trigger');if(button)open(button);else if(active)close();});
  document.addEventListener('focusout',event=>{if(active?.contains(event.target) && !active.contains(event.relatedTarget))close();});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && active){event.preventDefault();event.stopPropagation();close();}
    else if(event.target.closest('.context-help-trigger') && (event.key==='Enter' || event.key===' '))event.stopPropagation();
  },true);
  document.addEventListener('scroll',event=>{if(!popup.contains(event.target))close();},true);
  window.addEventListener('resize',close);
  scan();
}
