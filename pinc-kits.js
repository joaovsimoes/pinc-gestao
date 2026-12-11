(()=> {
'use strict';
const root=document.getElementById('kits');if(!root)return;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const locKey=v=>({anapolis:'anapolis',anp:'anapolis',goiania:'goiania',gyn:'goiania'}[key(v)]||key(v).replace(/[^a-z0-9]+/g,'-'));
const today=()=>new Date().toLocaleDateString('sv-SE');
const dateLabel=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'): '—';
const number=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0&&Number(v)<=1000000?Number(v):null;
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
const validPhoto=v=>typeof v==='string'&&v.length<=100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
const statusNames={reserved:'Reservado',separated:'Separado',delivered:'Entregue',cancelled:'Cancelado'};
let loc='',locationName='',db=null,unsub=null,state=empty(),ready=false,busy=false,generation=0,tab='overview',draftPhoto='',cart=new Map(),connection=null,photoPending=false;
function empty(){return {rev:0,kits:new Map(),orders:new Map(),moves:[]}}
function ownSession(){return window.parent!==window&&window.parent.PINC_AUTH_USER}
function allowedLocation(){const auth=ownSession();if(!auth)return '';const selected=document.getElementById('topLocation')?.value||auth.location||'';return Number(auth.level)>=5?selected:auth.location||''}
function currentAuth(){if(!ownSession())throw Error('Sessão indisponível. Entre novamente na Gestão.');return ownSession()}
function updateNote(message,error=false){const el=$('kitNote');if(el){el.textContent=message;el.classList.toggle('kit-error',error)}}
function fail(e){const m=e?.message||String(e);updateNote(m,true);if(typeof toast==='function')toast(m)}
function requireReady(){if(!ready||!db)throw Error('A base de kits ainda não está conectada.');if(locKey(allowedLocation())!==loc)throw Error('A localidade mudou. Abra a operação novamente.');currentAuth()}
function replay(docs){
 const model=empty(),events=docs.map(d=>d.data?d.data():d).filter(e=>e.type==='kitInventoryV1'&&e.kitLocation===loc&&Number.isSafeInteger(e.rev)&&e.rev>0).sort((a,b)=>a.rev-b.rev);
 for(const event of events){if(event.rev!==model.rev+1)throw Error('Histórico de kits inconsistente. Atualize a página.');apply(model,event);model.rev=event.rev}
 return model
}
function apply(model,e){
 const p=e.payload||{},kit=model.kits.get(p.id);
 if(e.action==='create'){
  if(kit||!p.id||!p.name||number(p.available)===null||number(p.minimum)===null)throw Error('Cadastro de kit inválido.');
  model.kits.set(p.id,{id:p.id,name:p.name,description:p.description||'',photo:p.photo||'',available:p.available,minimum:p.minimum,created:e.createdAtMillis});
  if(p.available)model.moves.push({date:e.date,qty:p.available,kind:'in'});
 }else if(e.action==='edit'){
  if(!kit||!p.name||number(p.minimum)===null)throw Error('Kit não encontrado.');
  Object.assign(kit,{name:p.name,description:p.description||'',photo:p.photo||'',minimum:p.minimum});
 }else if(e.action==='adjust'){
  if(!kit||!Number.isSafeInteger(p.delta)||p.delta===0||kit.available+p.delta<0||kit.available+p.delta>1000000)throw Error('Saldo insuficiente ou quantidade inválida.');
  kit.available+=p.delta;model.moves.push({date:e.date,qty:Math.abs(p.delta),kind:p.delta>0?'in':'out'});
 }else if(e.action==='reserve'){
  if(!p.id||model.orders.has(p.id)||!p.useDate||!Array.isArray(p.items)||!p.items.length)throw Error('Pedido inválido.');
  const seen=new Set();
  for(const item of p.items){const k=model.kits.get(item.id);if(seen.has(item.id)||!k||!Number.isSafeInteger(item.qty)||item.qty<=0||item.qty>k.available)throw Error('Estoque insuficiente para '+(k?.name||'o kit selecionado')+'.');seen.add(item.id)}
  for(const item of p.items){model.kits.get(item.id).available-=item.qty;model.moves.push({date:e.date,qty:item.qty,kind:'reserve'})}
  model.orders.set(p.id,{...p,status:'reserved',created:e.createdAtMillis,createdDate:e.date});
 }else if(e.action==='status'){
  const order=model.orders.get(p.id);if(!order)throw Error('Pedido não encontrado.');
  const allowed={reserved:['separated','cancelled'],separated:['delivered','cancelled'],delivered:[],cancelled:[]};
  if(!allowed[order.status]?.includes(p.status))throw Error('O pedido já foi atualizado por outro dispositivo.');
  if(p.status==='cancelled'){for(const item of order.items){const k=model.kits.get(item.id);if(!k||k.available+item.qty>1000000)throw Error('Não foi possível devolver o estoque.')}for(const item of order.items){model.kits.get(item.id).available+=item.qty;model.moves.push({date:e.date,qty:item.qty,kind:'return'})}}
  order.status=p.status;order.updated=e.createdAtMillis;if(p.status==='cancelled')order.cancelReason=p.reason||'';
 }else throw Error('Movimentação de kits desconhecida.');
}
function query(){return db.collection('pincLocks').where('kitLocation','==',loc)}
async function connect(){
 if(!firebase.apps.length)firebase.initializeApp(window.PINC_MANAGEMENT_CONFIG);
 const auth=firebase.auth();if(!auth.currentUser)await auth.signInAnonymously();db=firebase.firestore();
}
async function openLocation(){
 const name=allowedLocation(),next=locKey(name);if(!next)return;
 if(next===loc&&(ready||connection))return connection;
 const token=++generation;unsub?.();unsub=null;loc=next;locationName=document.getElementById('topLocation')?.value||name;state=empty();ready=false;cart.clear();closeDialog();render();updateNote('Conectando ao estoque online de '+locationName+'...');
 connection=(async()=>{try{await connect();if(token!==generation)return;const snap=await query().get({source:'server'});if(token!==generation)return;state=replay(snap.docs);ready=true;render();updateNote('Estoque online • '+locationName);unsub=query().onSnapshot({includeMetadataChanges:true},snap=>{if(token!==generation||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;try{const incoming=replay(snap.docs);if(incoming.rev>=state.rev){state=incoming;ready=true;render();updateNote('Estoque sincronizado • '+locationName)}}catch(e){ready=false;fail(e);render()}},e=>{if(token===generation){ready=false;fail(e);render()}})}catch(e){if(token===generation){ready=false;fail(e);render()}}finally{if(token===generation)connection=null}})();return connection
}
async function commit(action,build){
 requireReady();if(busy)throw Error('Já existe uma movimentação em andamento.');
 const targetLoc=loc,token=generation;busy=true;render();updateNote('Registrando movimentação online...');
 try{
  for(let attempt=0;attempt<5;attempt++){
   if(token!==generation)throw Error('A localidade mudou. Verifique o pedido.');
   const snap=await query().get({source:'server'});if(token!==generation)throw Error('A localidade mudou.');
   const model=replay(snap.docs),payload=build(model),rev=model.rev+1;
   const event={type:'kitInventoryV1',kitLocation:targetLoc,ownerUid:firebase.auth().currentUser.uid,rev,action,payload,date:today(),createdAtMillis:Date.now()};
   apply(model,event);model.rev=rev;
   const ref=db.collection('pincLocks').doc('kit-v1-'+targetLoc+'-'+String(rev).padStart(9,'0'));
   try{await db.runTransaction(async tx=>{const existing=await tx.get(ref);if(existing.exists)throw Error('KIT_CONFLICT');tx.set(ref,event)})}catch(e){if(e.message==='KIT_CONFLICT'||e.code==='aborted')continue;throw e}
   if(token===generation){if(model.rev>=state.rev)state=model;ready=true;render();updateNote('Movimentação confirmada na nuvem • '+locationName)}
   return payload;
  }
  throw Error('O estoque foi alterado simultaneamente. Tente novamente.');
 }finally{busy=false;render()}
}
const allKits=()=>[...state.kits.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
const allOrders=()=>[...state.orders.values()].sort((a,b)=>b.created-a.created);
const lowKits=()=>allKits().filter(k=>k.available<=k.minimum);
function render(){
 const kits=allKits(),orders=allOrders(),low=lowKits(),reserved=orders.filter(o=>['reserved','separated'].includes(o.status)).reduce((n,o)=>n+o.items.reduce((a,i)=>a+i.qty,0),0);
 $('kitLocation').textContent=locationName||'—';$('kitTotal').textContent=kits.length;$('kitAvailable').textContent=kits.reduce((n,k)=>n+k.available,0);$('kitReserved').textContent=reserved;$('kitLow').textContent=low.length;
 $('kitBadge').hidden=!low.length;$('kitBadge').textContent=low.length;$('kitAlert').hidden=!low.length;$('kitAlertText').textContent=low.map(k=>k.name+' ('+k.available+' / mínimo '+k.minimum+')').join(' • ');
 root.querySelectorAll('[data-kit-write]').forEach(b=>b.disabled=!ready||busy);
 $('kitEmptyHint').textContent=ready?'Nenhum kit cadastrado. Adicione o primeiro kit.':'Conectando ao estoque online...';
 const max=Math.max(1,...kits.map(k=>Math.max(k.available,k.minimum)));
 $('kitStockChart').innerHTML=kits.length?kits.map(k=>'<div class="kit-bar-row"><div><strong>'+esc(k.name)+'</strong><span>'+k.available+' disponíveis · mín. '+k.minimum+'</span></div><div class="kit-bar-track"><i class="'+(k.available<=k.minimum?'low':'')+'" style="width:'+Math.min(100,100*k.available/max)+'%"></i><b title="Estoque mínimo" style="left:'+Math.min(99,100*k.minimum/max)+'%"></b></div></div>').join(''):'<p class="kit-muted">Cadastre os kits para visualizar o gráfico.</p>';
 const months=[];for(let i=5;i>=0;i--){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);months.push({key:d.toLocaleDateString('sv-SE').slice(0,7),label:d.toLocaleDateString('pt-BR',{month:'short'}),incoming:0,outgoing:0})}
 for(const m of state.moves){const v=months.find(x=>x.key===String(m.date).slice(0,7));if(v){if(['in','return'].includes(m.kind))v.incoming+=m.qty;else v.outgoing+=m.qty}}
 const peak=Math.max(1,...months.flatMap(m=>[m.incoming,m.outgoing]));
 $('kitMovementChart').innerHTML=months.map(m=>'<div class="kit-month"><div class="kit-columns"><span title="'+m.incoming+' entradas" style="height:'+Math.max(2,m.incoming/peak*100)+'%">'+(m.incoming||'')+'</span><span title="'+m.outgoing+' saídas" style="height:'+Math.max(2,m.outgoing/peak*100)+'%">'+(m.outgoing||'')+'</span></div><small>'+esc(m.label)+'</small></div>').join('');
 const q=key($('kitSearch').value),filter=$('kitStockFilter').value,shown=kits.filter(k=>(!q||key(k.name+' '+k.description).includes(q))&&(filter!=='low'||k.available<=k.minimum));
 $('kitCards').innerHTML=shown.length?shown.map(k=>'<article class="kit-item"><div class="kit-photo">'+(validPhoto(k.photo)?'<img alt="Foto do kit" src="'+esc(k.photo)+'">':'<span>▣</span>')+'</div><div class="kit-item-body"><div class="kit-item-head"><h3>'+esc(k.name)+'</h3><span class="kit-chip '+(k.available<=k.minimum?'warn':'ok')+'">'+(k.available<=k.minimum?'Estoque baixo':'Disponível')+'</span></div><p>'+esc(k.description||'Sem descrição')+'</p><div class="kit-stock-numbers"><div><small>Disponível</small><strong>'+k.available+'</strong></div><div><small>Mínimo</small><strong>'+k.minimum+'</strong></div></div><div class="kit-actions"><button class="btn secondary" data-kit-action="edit" data-id="'+esc(k.id)+'" '+(!ready||busy?'disabled':'')+'>Editar</button><button class="btn secondary" data-kit-action="adjust" data-id="'+esc(k.id)+'" '+(!ready||busy?'disabled':'')+'>Movimentar</button><button class="btn primary" data-kit-action="reserve" data-id="'+esc(k.id)+'" '+(!ready||busy||!k.available?'disabled':'')+'>Reservar</button></div></div></article>').join(''):'<div class="kit-empty">'+esc(kits.length?'Nenhum kit encontrado.':$('kitEmptyHint').textContent)+'</div>';
 const of=$('kitOrderFilter').value,oq=key($('kitOrderSearch').value),filtered=orders.filter(o=>(of==='all'||o.status===of)&&(!oq||key(o.code+' '+o.items.map(i=>i.name).join(' ')).includes(oq)));
 $('kitOrders').innerHTML=filtered.length?filtered.map(o=>'<article class="kit-order"><div><div class="kit-item-head"><h3>'+esc(o.code)+'</h3><span class="kit-chip '+(o.status==='cancelled'?'warn':'ok')+'">'+statusNames[o.status]+'</span></div><p>Uso em <strong>'+dateLabel(o.useDate)+'</strong> · '+o.items.reduce((n,i)=>n+i.qty,0)+' unidade(s)</p><p>'+o.items.map(i=>esc(i.name)+' × '+i.qty).join(' · ')+'</p>'+(o.cancelReason?'<p>Cancelamento: '+esc(o.cancelReason)+'</p>':'')+'</div><div class="kit-actions"><button class="btn secondary" data-kit-action="print" data-id="'+esc(o.id)+'">Emitir pedido</button>'+(o.status==='reserved'?'<button class="btn primary" data-kit-action="separated" data-id="'+esc(o.id)+'">Separado</button>':o.status==='separated'?'<button class="btn primary" data-kit-action="delivered" data-id="'+esc(o.id)+'">Entregue</button>':'')+(['reserved','separated'].includes(o.status)?'<button class="btn secondary" data-kit-action="cancelled" data-id="'+esc(o.id)+'">Cancelar</button>':'')+'</div></article>').join(''):'<div class="kit-empty">Nenhum pedido encontrado.</div>';
}
function switchTab(v){tab=v;root.querySelectorAll('[data-kit-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.kitTab===v);b.setAttribute('aria-selected',String(b.dataset.kitTab===v))});root.querySelectorAll('[data-kit-panel]').forEach(p=>p.hidden=p.dataset.kitPanel!==v)}
function dialog(title,body,submit){
 $('kitDialogTitle').textContent=title;$('kitDialogBody').innerHTML=body;$('kitDialogError').textContent='';$('kitDialogSubmit').textContent=submit;$('kitDialogSubmit').disabled=false;
 if(!$('kitDialog').open)$('kitDialog').showModal();
}
function closeDialog(){if($('kitDialog')?.open)$('kitDialog').close()}
function input(label,id,type,value='',attrs=''){return '<label class="kit-field">'+esc(label)+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>'}
function photoInput(){return '<label class="kit-field">Foto do kit<input id="kitPhotoInput" type="file" accept="image/*"></label><div id="kitPhotoPreview" class="kit-photo-preview">'+(validPhoto(draftPhoto)?'<img alt="Prévia" src="'+esc(draftPhoto)+'">':'Nenhuma foto selecionada')+'</div><button type="button" class="btn secondary" id="kitPhotoRemove">Remover foto</button>'}
function showKit(id){
 requireReady();const k=id?state.kits.get(id):null;draftPhoto=k?.photo||'';photoPending=false;
 dialog(k?'Editar kit':'Cadastrar kit',input('Nome do kit *','kitName','text',k?.name||'','required maxlength="100"')+'<label class="kit-field">Descrição<textarea id="kitDescription" maxlength="300" rows="2">'+esc(k?.description||'')+'</textarea></label><div class="kit-form-row">'+(!k?input('Quantidade inicial *','kitQuantity','number','0','required min="0" max="1000000" step="1"'):'')+input('Estoque mínimo *','kitMinimum','number',k?.minimum??'0','required min="0" max="1000000" step="1"')+'</div>'+photoInput(),'Salvar kit');
 $('kitDialog').dataset.mode=k?'edit':'create';$('kitDialog').dataset.id=id||'';
 $('kitPhotoInput').onchange=async e=>{const file=e.target.files[0];if(!file)return;const dialogId=$('kitDialog').dataset.id,mode=$('kitDialog').dataset.mode;photoPending=true;$('kitDialogSubmit').disabled=true;try{const result=await compressPhoto(file);if(!$('kitDialog').open||$('kitDialog').dataset.id!==dialogId||$('kitDialog').dataset.mode!==mode)return;draftPhoto=result;$('kitPhotoPreview').innerHTML='<img alt="Prévia" src="'+esc(draftPhoto)+'">';$('kitDialogError').textContent=''}catch(e){$('kitDialogError').textContent=e.message}finally{photoPending=false;$('kitDialogSubmit').disabled=false}};
 $('kitPhotoRemove').onclick=()=>{draftPhoto='';$('kitPhotoInput').value='';$('kitPhotoPreview').textContent='Nenhuma foto selecionada'};
}
async function compressPhoto(file){
 if(!file.type.startsWith('image/')||file.size>15*1024*1024)throw Error('Selecione uma imagem de até 15 MB.');
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();let scale=Math.min(1,400/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);for(let quality=.8;quality>=.2;quality-=.1){const data=canvas.toDataURL('image/jpeg',quality);if(validPhoto(data))return data}throw Error('Não foi possível compactar a imagem. Escolha uma foto menor.')}finally{URL.revokeObjectURL(url)}
}
function showAdjust(id){requireReady();const k=state.kits.get(id);if(!k)return;dialog('Movimentar estoque · '+k.name,'<p class="kit-muted">Saldo atual: '+k.available+' unidade(s)</p><label class="kit-field">Tipo de movimentação<select id="kitAdjustType"><option value="in">Entrada / reposição</option><option value="out">Saída / ajuste</option></select></label>'+input('Quantidade *','kitAdjustQuantity','number','1','required min="1" max="1000000" step="1"')+'<label class="kit-field">Motivo *<input id="kitAdjustReason" required maxlength="160"></label>','Confirmar movimentação');$('kitDialog').dataset.mode='adjust';$('kitDialog').dataset.id=id}
function showReserve(id){requireReady();cart=new Map();if(id)cart.set(id,1);const options=allKits().filter(k=>k.available>0);if(!options.length)throw Error('Não há kits disponíveis para reserva.');
 dialog('Novo pedido de kits',input('Data de utilização *','kitUseDate','date',today(),'required min="'+today()+'"')+'<div class="kit-form-row"><label class="kit-field">Selecionar kit<select id="kitCartSelect">'+options.map(k=>'<option value="'+esc(k.id)+'">'+esc(k.name)+' · '+k.available+' disponíveis</option>').join('')+'</select></label>'+input('Quantidade','kitCartQty','number','1','min="1" max="1000000" step="1"')+'</div><button type="button" class="btn secondary" id="kitCartAdd">+ Adicionar ao pedido</button><div id="kitCartList"></div><p class="kit-muted">A confirmação dá baixa imediata no estoque e gera um pedido para separação.</p>','Reservar e gerar pedido');$('kitDialog').dataset.mode='reserve';
 $('kitCartAdd').onclick=()=>{try{const id=$('kitCartSelect').value,k=state.kits.get(id),qty=number($('kitCartQty').value),next=(cart.get(id)||0)+(qty||0);if(!k||!qty||next>k.available)throw Error('Quantidade acima do saldo disponível.');cart.set(id,next);renderCart();$('kitDialogError').textContent=''}catch(e){$('kitDialogError').textContent=e.message}};renderCart()
}
function renderCart(){$('kitCartList').innerHTML=cart.size?[...cart].map(([id,qty])=>'<div class="kit-cart-row"><span>'+esc(state.kits.get(id)?.name||'Kit')+' × '+qty+'</span><button type="button" class="btn secondary" data-kit-cart-remove="'+esc(id)+'">Remover</button></div>').join(''):'<p class="kit-muted">Adicione os kits do pedido.</p>'}
function showStatus(id,status){requireReady();const o=state.orders.get(id);if(!o)return;const cancellation=status==='cancelled';dialog(cancellation?'Cancelar pedido':'Atualizar pedido','<p>'+esc(o.code)+' · '+esc(statusNames[status])+'</p>'+(cancellation?'<p class="kit-muted">Confirme que os kits não foram entregues ou que já retornaram fisicamente ao estoque.</p><label class="kit-field">Motivo *<input id="kitCancelReason" required maxlength="160"></label>':'<p class="kit-muted">Confirme a atualização do status. A baixa já foi realizada na reserva.</p>'),'Confirmar');$('kitDialog').dataset.mode='status';$('kitDialog').dataset.id=id;$('kitDialog').dataset.status=status}
async function submit(e){
 e.preventDefault();if(busy||photoPending)return;const mode=$('kitDialog').dataset.mode,id=$('kitDialog').dataset.id;
 $('kitDialogSubmit').disabled=true;$('kitDialogError').textContent='';
 try{
  if(mode==='create'||mode==='edit'){
   const name=$('kitName').value.trim(),description=$('kitDescription').value.trim(),minimum=number($('kitMinimum').value),available=mode==='create'?number($('kitQuantity').value):0,photo=draftPhoto;
   if(!name||minimum===null||available===null)throw Error('Preencha os campos obrigatórios.');
   const newId=id||uid();await commit(mode,model=>{if([...model.kits.values()].some(k=>k.id!==newId&&key(k.name)===key(name)))throw Error('Já existe um kit com este nome.');return {id:newId,name,description,minimum,photo,...(mode==='create'?{available}:{})}});
  }else if(mode==='adjust'){
   const quantity=number($('kitAdjustQuantity').value),reason=$('kitAdjustReason').value.trim();if(!quantity||!reason)throw Error('Informe quantidade e motivo.');const delta=$('kitAdjustType').value==='out'?-quantity:quantity;await commit('adjust',()=>({id,delta,reason}));
  }else if(mode==='reserve'){
   const useDate=$('kitUseDate').value,items=[...cart];if(!useDate||useDate<today()||!items.length)throw Error('Informe a data de utilização e os kits do pedido.');
   const newId=uid();const order=await commit('reserve',model=>({id:newId,code:'KIT-'+(loc==='anapolis'?'ANP':loc==='goiania'?'GYN':loc.slice(0,6).toUpperCase())+'-'+String(model.orders.size+1).padStart(4,'0'),useDate,items:items.map(([id,qty])=>({id,qty,name:model.kits.get(id)?.name||'Kit'}))}));
   closeDialog();switchTab('orders');updateNote('Pedido '+order.code+' emitido. Clique em Emitir pedido para imprimir ou salvar em PDF.');return
  }else if(mode==='status'){const status=$('kitDialog').dataset.status,reason=$('kitCancelReason')?.value.trim()||'';if(status==='cancelled'&&!reason)throw Error('Informe o motivo.');await commit('status',()=>({id,status,reason}))}
  closeDialog();
 }catch(e){$('kitDialogError').textContent=e.message||String(e);fail(e)}finally{$('kitDialogSubmit').disabled=false}
}
function printOrder(id){
 const o=state.orders.get(id);if(!o)return;const win=window.open('','_blank');if(!win){fail(Error('Permita a abertura da janela para imprimir o pedido.'));return}
 const rows=o.items.map(i=>'<tr><td>□</td><td>'+esc(i.name)+'</td><td>'+i.qty+'</td></tr>').join('');
 win.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+esc(o.code)+'</title><style>body{font:14px Arial,sans-serif;color:#222;margin:40px}h1{font-size:26px;color:#5f2abb}h2{font-size:18px}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{padding:12px;border:1px solid #ddd;text-align:left}th{background:#f5f1fa}small{color:#666}footer{margin-top:50px;display:flex;gap:30px}footer span{flex:1;border-top:1px solid #888;padding:10px 0}button{padding:12px 20px;background:#6735bd;color:white;border:0;border-radius:8px}@media print{button{display:none}body{margin:20px}}</style></head><body><small>GESTÃO DO PINC · KITS</small><h1>Pedido de separação</h1><h2>'+esc(o.code)+'</h2><p><b>Localidade:</b> '+esc(locationName)+' &nbsp; <b>Status:</b> '+esc(statusNames[o.status])+'</p><p><b>Emissão:</b> '+dateLabel(o.createdDate)+' &nbsp; <b>Data de utilização:</b> '+dateLabel(o.useDate)+'</p><table><thead><tr><th>Separado</th><th>Kit</th><th>Quantidade</th></tr></thead><tbody>'+rows+'</tbody></table><p><b>Total:</b> '+o.items.reduce((n,i)=>n+i.qty,0)+' unidade(s)</p><footer><span>Responsável pela separação</span><span>Conferência</span></footer><p><button onclick="window.print()">Imprimir / salvar PDF</button></p></body></html>');win.document.close();win.opener=null;
}
root.addEventListener('click',e=>{
 const t=e.target.closest('button');if(!t)return;
 try{
  if(t.dataset.kitTab)switchTab(t.dataset.kitTab);
  if(t.dataset.kitCartRemove){cart.delete(t.dataset.kitCartRemove);renderCart()}
  const action=t.dataset.kitAction,id=t.dataset.id;if(!action)return;
  if(action==='refresh'){ready=false;openLocation();return}
  if(action==='create')showKit();else if(action==='edit')showKit(id);else if(action==='adjust')showAdjust(id);else if(action==='reserve')showReserve(id);else if(action==='print')printOrder(id);else if(['separated','delivered','cancelled'].includes(action))showStatus(id,action);else if(action==='close')closeDialog();
 }catch(e){fail(e)}
});
$('kitForm').addEventListener('submit',submit);
for(const id of ['kitSearch','kitStockFilter','kitOrderSearch','kitOrderFilter'])$(id).addEventListener('input',render);
document.querySelector('.nav button[data-view="kits"]')?.addEventListener('click',()=>{openLocation();render()});
$('topLocation')?.addEventListener('change',()=>openLocation());
window.addEventListener('online',()=>{ready=false;openLocation()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&root.classList.contains('active')&&!ready)openLocation()});
switchTab('overview');render();openLocation();
})();