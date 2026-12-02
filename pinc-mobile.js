(()=>{const side=document.querySelector('.app>.sidebar');if(!side)return;
const nav=side.querySelector('.nav');if(!nav)return;
nav.id='pincMobileNav';
const bar=document.createElement('div');bar.className='pinc-mobile-bar';bar.style.display='none';
bar.innerHTML='<button type="button" aria-label="Abrir navegação" aria-controls="pincMobileNav" aria-expanded="false" id="pincMobileMenu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><strong id="pincMobileSection">Agenda</strong><button type="button" aria-label="Voltar à página inicial" id="pincMobileHome"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/></svg></button>';
side.prepend(bar);
const drawer=document.createElement('div');drawer.className='pinc-mobile-drawer';
const heading=document.createElement('div');heading.className='pinc-drawer-heading';heading.innerHTML='<strong>PINC</strong><button type="button" aria-label="Fechar navegação" class="pinc-drawer-close">×</button>';
drawer.append(heading);side.append(drawer);const overlay=document.createElement('button');overlay.type='button';overlay.className='pinc-drawer-overlay';overlay.setAttribute('aria-label','Fechar navegação');overlay.hidden=true;side.append(overlay);
const menu=bar.querySelector('#pincMobileMenu'),mq=matchMedia('(max-width:900px)');
function close(restore=false){side.classList.remove('mobile-open');menu.setAttribute('aria-expanded','false');overlay.hidden=true;if(mq.matches)drawer.inert=true;if(restore&&mq.matches)menu.focus()}
function adapt(){close();if(mq.matches){drawer.append(nav);drawer.inert=true}else{side.insertBefore(nav,side.querySelector('.side-bottom'));drawer.inert=false}}
mq.addEventListener('change',adapt);adapt();
menu.addEventListener('click',()=>{if(side.classList.contains('mobile-open'))return close(true);side.classList.add('mobile-open');menu.setAttribute('aria-expanded','true');overlay.hidden=false;drawer.inert=false;heading.querySelector('button').focus()});
overlay.addEventListener('click',()=>close(true));heading.querySelector('button').addEventListener('click',()=>close(true));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&side.classList.contains('mobile-open'))close(true)});
bar.querySelector('#pincMobileHome').addEventListener('click',()=>parent.PINC_NAV('home'));
nav.addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(!b)return;bar.querySelector('#pincMobileSection').textContent=b.querySelector('b')?.textContent||b.textContent;close()});
const selector='#registros .registry-day-table table,#acolhimento .welcome-list table,#stars-cadastro .table-wrap table,#calendario .pinc-cal-table';
function labelTables(){document.querySelectorAll(selector).forEach(t=>{t.classList.add('pinc-mobile-card-table');const labels=[...t.querySelectorAll('thead th')].map(th=>th.innerText.trim().replace(/\s+/g,' '));t.querySelectorAll('tbody tr').forEach(row=>{[...row.cells].forEach((td,i)=>{if(td.colSpan===1&&td.dataset.mobileLabel!==labels[i])td.dataset.mobileLabel=labels[i]||''})})})}
let queued=false;const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;labelTables()})});
observer.observe(document.querySelector('.content'),{childList:true,subtree:true});labelTables();
})();