(()=>{const side=document.querySelector('.app>.sidebar');if(!side)return;
const nav=side.querySelector('.nav');if(!nav)return;
nav.id='pincMobileNav';
const bar=document.createElement('div');bar.className='pinc-mobile-bar';bar.style.display='none';
bar.innerHTML='<button type="button" aria-label="Voltar à página inicial" id="pincMobileHome">Início</button><strong id="pincMobileSection">Agenda</strong><button type="button" aria-controls="pincMobileNav" aria-expanded="false" id="pincMobileMenu">Menu ☰</button>';
side.prepend(bar);
const menu=bar.querySelector('#pincMobileMenu');
function close(){side.classList.remove('mobile-open');menu.setAttribute('aria-expanded','false')}
menu.addEventListener('click',()=>{const open=side.classList.toggle('mobile-open');menu.setAttribute('aria-expanded',String(open))});
bar.querySelector('#pincMobileHome').addEventListener('click',()=>parent.PINC_NAV('home'));
nav.addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(!b)return;bar.querySelector('#pincMobileSection').textContent=b.querySelector('b')?.textContent||b.textContent;close()});
const selector='#registros .registry-day-table table,#acolhimento .welcome-list table,#stars-cadastro .table-wrap table,#calendario .pinc-cal-table';
function labelTables(){document.querySelectorAll(selector).forEach(t=>{t.classList.add('pinc-mobile-card-table');const labels=[...t.querySelectorAll('thead th')].map(th=>th.innerText.trim().replace(/\s+/g,' '));t.querySelectorAll('tbody tr').forEach(row=>{[...row.cells].forEach((td,i)=>{if(td.colSpan===1&&td.dataset.mobileLabel!==labels[i])td.dataset.mobileLabel=labels[i]||''})})})}
let queued=false;const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;labelTables()})});
observer.observe(document.querySelector('.content'),{childList:true,subtree:true});labelTables();
})();