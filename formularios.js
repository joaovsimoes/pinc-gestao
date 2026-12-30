(()=>{
'use strict'
const $=(node,selector)=>node.querySelector(selector)
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const fmt=date=>date.split('-').reverse().join('/')
const names={PR:'Presença',PS:'Pesquisa de satisfação'}
let token='',uid=''
async function api(action,body={}){
 const res=await fetch('/api/pinc-forms',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...body,...(uid?{uid}:{})}),cache:'no-store',referrerPolicy:'no-referrer'})
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('O serviço de formulários ainda não está disponível.')
 const data=await res.json()
 if(res.status===401){token='';window.parent.PINC_FORM_SESSION=null}
 if(!res.ok)throw Error(data.error||'Não foi possível concluir.')
 return data
}
const msg='<p class="pf-msg" role="alert"></p>'
function bind(root,selector,fn,event='click'){
 const el=$(root,selector)
 if(!el)return
 el.addEventListener(event,async e=>{
  e.preventDefault()
  const button=event==='submit'?e.submitter:el
  if(button?.disabled)return
  if(button)button.disabled=true
  const status=$(root,'.pf-msg')
  if(status)status.textContent=''
  try{await fn(el)}catch(err){
   const out=$(root,'.pf-msg')
   if(out)out.textContent=err.message
   else root.textContent=err.message
  }finally{if(button)button.disabled=false}
 })
}
function title(f){return '<div class="pf-tag">'+names[f.kind]+' · '+fmt(f.date)+'</div><h1>'+esc(f.title)+'</h1>'}
function surveyField(q,i){
 const req=q.required?'required':''
 const options=q.type==='scale'?['1','2','3','4','5']:q.options
 const label=(i+1)+'. '+esc(q.label)+(req?'':' (opcional)')
 return '<label>'+label+(q.type==='text'?'<textarea rows="3" maxlength="1000" name="q'+i+'" '+req+'></textarea>':'<select name="q'+i+'" '+req+'><option value="">Selecione</option>'+options.map(v=>'<option>'+esc(v)+'</option>').join('')+'</select>')+'</label>'
}
async function publicForm(root){
 const kind=decodeURI(location.pathname).includes('pesquisa')?'PS':'PR'
 const id=new URLSearchParams(location.search).get('id')
 const f=await api('show',{kind,id})
 root.classList.add('pf-stack')
 if(f.forms){
  root.innerHTML='<h1>'+names[kind]+'</h1>'+(f.forms.length?'<p>Selecione o formulário de hoje.</p>':'<p>Nenhum formulário aberto para hoje.</p>')+f.forms.map(item=>'<a class="pf-btn" href="?id='+encodeURIComponent(item.id)+'">'+esc(item.title)+'</a>').join('')
  return
 }
 root.innerHTML=title(f)
 if(!f.available){root.innerHTML+='<p>Formulário fechado. As respostas só são aceitas no dia indicado, pelo horário de Brasília.</p>';return}
 const requestId=crypto.randomUUID()
 root.innerHTML+='<form>'+(kind==='PR'?'<p>Seu nome e CPF serão usados no registro e no relatório de presença do PINC.</p><label>Nome completo<input name="full" autocomplete="name" required maxlength="150"></label><label>CPF<input name="cpf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" required maxlength="14" minlength="14"></label>':'<p>Pesquisa anônima. Não inclua nome, CPF ou outros dados que identifiquem você nas respostas.</p>'+f.questions.map(surveyField).join(''))+msg+'<button class="pf-primary">Enviar '+(kind==='PR'?'presença':'respostas')+'</button></form>'
 const cpf=$(root,'[name=cpf]')
 if(cpf)cpf.oninput=()=>cpf.value=cpf.value.replace(/\D/g,'').slice(0,11).replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3}\.\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d{1,2})$/,'$1-$2').replace(/^(\d{3})-(\d+)$/,'$1.$2')
 bind(root,'form',async form=>{
  const data=new FormData(form)
  const values=kind==='PR'?{name:data.get('full'),cpf:data.get('cpf')}:{answers:f.questions.map((q,i)=>data.get('q'+i))}
  const result=await api('send',{id,requestId,...values})
  form.reset()
  root.innerHTML='<div class="pf-tag">PINC · '+fmt(f.date)+'</div><h1>'+(kind==='PR'?'Presença registrada!':'Obrigado por participar!')+'</h1><p>Guarde o seu código de confirmação.</p><div class="pf-code">'+esc(result.code)+'</div>'
 },'submit')
}
const publicRoot=document.querySelector('.pf-public #response')
if(publicRoot){publicForm(publicRoot).catch(e=>publicRoot.textContent=e.message);return}
const back='<button type="button" data-back>Voltar</button>'
function panel(root,kind,html){
 root.innerHTML='<div class="pf-stack">'+html+'</div>'
 bind(root,'[data-back]',()=>open(root,kind))
}
function addQuestion(root){
 const q=document.createElement('div')
 q.className='pf-q pf-stack'
 q.innerHTML='<label>Pergunta<input required maxlength="180" placeholder="Ex. Como você avalia o acolhimento?"></label><label>Resposta<select><option value="scale">Nota de 1 a 5</option><option value="choice">Escolha única</option><option value="text">Texto livre</option></select></label><label hidden>Alternativas, uma por linha<textarea maxlength="600" rows="4"></textarea></label><div class="pf-line"><label class="pf-check"><input type="checkbox" checked>Obrigatória</label><button type="button">Remover pergunta</button></div>'
 const type=$(q,'select'),options=$(q,'textarea')
 type.onchange=()=>{options.required=type.value==='choice';options.parentElement.hidden=!options.required}
 $(q,'button').onclick=()=>q.remove()
 $(root,'[data-fields]').append(q)
 $(q,'input').focus()
}
const draftKey=kind=>'pinc-drafts-'+uid+'-'+kind
function drafts(kind){
 return JSON.parse(localStorage.getItem(draftKey(kind))||'[]')
}
function keepDraft(kind,id,data){
 const all=drafts(kind).filter(item=>item.draftId!==id)
 if(data)all.unshift(data)
 localStorage.setItem(draftKey(kind),JSON.stringify(all))
}
function create(root,kind,draft=null){
 const draftId=draft?.draftId||crypto.randomUUID()
 const survey=kind==='PS'
 panel(root,kind,'<div class="pf-line"><h2>'+(survey?'Nova pesquisa':'Nova lista de presença')+'</h2>'+back+'</div><form class="pf-card"><label>Título do formulário<input name="title" required maxlength="100" placeholder="Ex. PINC Efetivos – Dia 1"></label><label>Dia do PINC<input type="date" name="date" required></label><p>O link aceita respostas apenas na data escolhida, pelo horário de Brasília.</p>'+(survey?'<p>Use perguntas que preservem o anonimato. Evite solicitar dados pessoais.</p><div class="pf-stack" data-fields></div><button type="button" data-add>+ Adicionar pergunta</button>':'<div class="pf-q"><b>Nome completo e CPF</b><p>Os dois campos são obrigatórios. Cada CPF pode responder uma vez por formulário.</p></div>')+msg+'<button class="pf-primary">'+(token?'Criar e gerar QR Code':'Salvar rascunho neste aparelho')+'</button></form>')
 if(survey){
  addQuestion(root)
  bind(root,'[data-add]',()=>addQuestion(root))
 }
 if(draft){
  $(root,'[name=title]').value=draft.title
  $(root,'[name=date]').value=draft.date
  if(survey){
   $(root,'[data-fields]').replaceChildren()
   for(const item of draft.questions){
    addQuestion(root)
    const q=$(root,'[data-fields]').lastElementChild
    $(q,'input').value=item.label
    $(q,'select').value=item.type
    $(q,'select').onchange()
    $(q,'textarea').value=item.options
    $(q,'[type=checkbox]').checked=item.required
   }
  }
 }
 $(root,'[name=title]').focus()
 bind(root,'form',async form=>{
  const data=new FormData(form)
  const questions=Array.from(form.querySelectorAll('[data-fields] .pf-q'),q=>({label:$(q,'input').value,type:$(q,'select').value,required:$(q,'[type=checkbox]').checked,options:$(q,'textarea').value}))
  if(survey&&(!questions.length||questions.length>20))throw Error('Cadastre de 1 a 20 perguntas.')
  const payload={kind,title:data.get('title'),date:data.get('date'),questions,draftId}
  keepDraft(kind,draftId,payload)
  if(!token)return open(root,kind)
  const f=await api('create',payload)
  keepDraft(kind,draftId,null)
  panel(root,kind,back+'<p>Formulário criado. Gerando QR Code…</p>'+msg)
  await qr(root,f)
 },'submit')
}
async function qr(root,f){
 const {url,png}=await api('qr',{id:f.id,kind:f.kind})
 panel(root,f.kind,'<div class="pf-line"><h2>Compartilhar formulário</h2>'+back+'</div><div class="pf-card pf-stack">'+title(f)+'<img class="pf-qr" alt="QR Code do formulário" src="'+esc(png)+'"><label>Link para responder<input readonly value="'+esc(url)+'"></label><div class="pf-actions"><a class="pf-btn pf-primary" href="'+esc(png)+'" download="PINC-'+f.kind+'-'+f.date+'-'+f.id.slice(0,8)+'.png">Baixar QR Code</a><button data-copy>Copiar link</button><a class="pf-btn" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Abrir formulário</a></div>'+msg+'</div>')
 bind(root,'[data-copy]',async button=>{await navigator.clipboard.writeText(url);button.textContent='Link copiado'})
}
async function report(root,f){
 const rows=await api('report',{id:f.id,kind:f.kind})
 const pr=f.kind==='PR'
 const header=['Código',...(pr?['Nome completo','CPF','Envio (Brasília)']:f.questions.map(q=>q.label))]
 const data=rows.map(r=>[r.code,...(pr?[r.name,r.cpf,new Date(r.sentAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})]:r.answers)])
 const lines=(row,cell)=>'<tr>'+row.map(x=>'<'+cell+'>'+esc(x)+'</'+cell+'>').join('')+'</tr>'
 panel(root,f.kind,'<div class="pf-line"><h2>Relatório de respostas</h2>'+back+'</div><div class="pf-card pf-stack">'+title(f)+'<div class="pf-line"><b>'+rows.length+' resposta(s)</b><button class="pf-primary" data-export>Baixar Excel</button></div>'+(pr?'<p>O Excel contém CPFs completos. Compartilhe apenas com pessoas autorizadas.</p>':'')+'<div class="pf-scroll"><table><thead>'+lines(header,'th')+'</thead><tbody>'+data.map(row=>lines(pr?row.map((x,i)=>i===2?'***.***.***-'+x.slice(-2):x):row,'td')).join('')+'</tbody></table></div>'+msg+'</div>')
 bind(root,'[data-export]',()=>{
  if(!window.XLSX)throw Error('Não foi possível carregar o exportador de Excel. Reabra a Gestão.')
  const book=XLSX.utils.book_new()
  const sheet=XLSX.utils.aoa_to_sheet([['Formulário','Dia do PINC',...header],...data.map(row=>[f.title,fmt(f.date),...row])])
  sheet['!cols']=[{wch:36},{wch:16},...header.map((h,i)=>({wch:i===0?20:36}))]
  XLSX.utils.book_append_sheet(book,sheet,'Respostas')
  XLSX.writeFile(book,'PINC-'+f.kind+'-'+f.date+'-'+f.id.slice(0,8)+'.xlsx')
 })
}
async function open(root,kind){
 const user=window.parent.PINC_AUTH_USER
 if(!user?.id||![4,5].includes(Number(user.level))){root.textContent='Acesso reservado a Master e Hub.';return}
 if(uid!==user.id){uid=user.id;token=''}
 root.innerHTML='<p>Consultando formulários…</p>'
 try{
  const session=await window.parent.PINC_FORM_SESSION
  token=session?.token||''
  let forms=[],notice=session?.error||'Entre novamente na Gestão para publicar.'
  if(token){
   try{forms=await api('list',{kind});notice=''}
   catch(e){notice=e.message;token=''}
  }
  const saved=drafts(kind)
  const queue=saved.map((d,i)=>'<article class="pf-card pf-line"><div><div class="pf-tag">Rascunho neste aparelho · '+fmt(d.date)+'</div><h3>'+esc(d.title)+'</h3></div><button data-draft="'+i+'">'+(token?'Revisar e publicar':'Editar rascunho')+'</button></article>').join('')
  panel(root,kind,'<div class="pf-line"><div><h2>'+names[kind]+'</h2><p>'+(kind==='PR'?'Uma lista e um QR Code por dia de integração.':'Formulários anônimos com perguntas personalizadas.')+'</p></div><div class="pf-actions"><button data-refresh>Atualizar</button><button class="pf-primary" data-new>+ '+(kind==='PR'?'Nova presença':'Nova pesquisa')+'</button></div></div>'+msg+(notice?'<p class="pf-card">'+esc(notice)+' Você pode criar rascunhos neste aparelho. A publicação e o QR Code dependem da conexão autorizada.</p>':'')+queue+(notice||forms.length||saved.length?'':'<p class="pf-card">Nenhum formulário cadastrado.</p>')+forms.map((f,i)=>'<article class="pf-card pf-line"><div><div class="pf-tag">'+fmt(f.date)+(f.open?'':' · Encerrado')+'</div><h3>'+esc(f.title)+'</h3><p>'+f.count+' resposta(s)</p></div><div class="pf-actions"><button data-qr="'+i+'">QR Code</button><button data-report="'+i+'">Relatório</button><button data-toggle="'+i+'">'+(f.open?'Encerrar':'Reabrir')+'</button></div></article>').join(''))
  bind(root,'[data-refresh]',()=>open(root,kind))
  bind(root,'[data-new]',()=>create(root,kind))
  saved.forEach((d,i)=>bind(root,'[data-draft="'+i+'"]',()=>create(root,kind,d)))
  forms.forEach((f,i)=>{
   bind(root,'[data-qr="'+i+'"]',()=>qr(root,f))
   bind(root,'[data-report="'+i+'"]',()=>report(root,f))
   bind(root,'[data-toggle="'+i+'"]',async()=>{
    if(!confirm((f.open?'Encerrar':'Reabrir')+' este formulário?'))return
    await api('toggle',{id:f.id,kind,open:!f.open})
    await open(root,kind)
   })
  })
 }catch(e){
  panel(root,kind,back+'<p class="pf-msg">'+esc(e.message)+'</p>')
 }
}
for(const [id,kind] of [['presenca','PR'],['pesquisa','PS']]){
 const root=document.getElementById(id),btn=document.querySelector('.nav [data-view="'+id+'"]')
 if(!root||!btn)continue
 if(![4,5].includes(Number(window.parent.PINC_AUTH_USER?.level))){btn.remove();continue}
 btn.addEventListener('click',()=>open(root,kind))

 new MutationObserver(()=>{if(!root.classList.contains('active'))root.replaceChildren()}).observe(root,{attributes:true,attributeFilter:['class']})
}
})()
