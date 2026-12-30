'use strict'
const {randomUUID,createHash}=require('node:crypto')
function check(ok,message,status=400){if(!ok)throw Object.assign(new Error(message),{status})}
function field(x,n=100){
 check(typeof x==='string'&&x.trim()&&x.trim().length<=n,'Confira os campos obrigatórios e o tamanho das respostas.')
 return x.trim()
}
function cpf(raw){
 const c=field(raw,14).replace(/[.\-]/g,'')
 check(/^\d{11}$/.test(c)&&! /^(\d)\1+$/.test(c),'CPF inválido.')
 for(let i=9;i<11;i++){
  let sum=0
  for(let j=0;j<i;j++)sum+=Number(c[j])*(i+1-j)
  check((sum*10%11)%10===Number(c[i]),'CPF inválido.')
 }
 return c
}
function today(){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date()).map(x=>[x.type,x.value]))
 return [p.year,p.month,p.day].join('-')
}
function definition(body){
 const {kind,date}=body
 check(['PR','PS'].includes(kind),'Tipo inválido.')
 check(typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'Data inválida.')
 const questions=[]
 if(kind==='PS'){
  check(Array.isArray(body.questions)&&body.questions.length>0&&body.questions.length<=20,'Cadastre de 1 a 20 perguntas.')
  for(const q of body.questions){
   check(q&&['scale','text','choice'].includes(q.type),'Escolha o formato da pergunta.')
   const options=q.type==='choice'?[...new Set(field(q.options,600).split('\n').map(s=>s.trim()).filter(Boolean))]:[]
   if(q.type==='choice')check(options.length>=2&&options.length<=12,'Informe de 2 a 12 alternativas diferentes.')
   questions.push({label:field(q.label,180),type:q.type,options,required:q.required!==false})
  }
 }
 return {id:randomUUID(),kind,date,title:field(body.title),questions,open:true,count:0}
}
function answer(form,b){
 if(form.kind==='PR'){
  const name=field(b.name,150).replace(/\s+/g,' ')
  check(/^\p{L}[\p{L}\p{M}'’ .-]* \p{L}[\p{L}\p{M}'’ .-]*$/u.test(name),'Informe seu nome completo.')
  return {name,cpf:cpf(b.cpf)}
 }
 check(Array.isArray(b.answers)&&b.answers.length===form.questions.length,'Confira as respostas.')
 const answers=form.questions.map((q,i)=>{
  if(!q.required&&!String(b.answers[i]??'').trim())return ''
  const value=field(b.answers[i],1000)
  if(q.type==='scale')check(/^[1-5]$/.test(value),'Selecione uma nota de 1 a 5.')
  if(q.type==='choice')check(q.options.includes(value),'Alternativa inválida.')
  return value
 })
 check(answers.some(Boolean),'Preencha pelo menos uma resposta.')
 return {answers}
}
const digest=x=>createHash('sha256').update(x).digest('hex')
async function submit(db,ref,b,day=today()){
 check(typeof b.requestId==='string'&&/^[a-f0-9-]{36}$/.test(b.requestId),'Reabra o formulário.')
 return db.runTransaction(async tx=>{
  const form=(await tx.get(ref)).data()
  check(form,'Formulário não encontrado.',404)
  check(form.open&&form.date===day,'Este formulário está fora do período de respostas.',409)
  const data=answer(form,b)
  const row=ref.collection('responses').doc(digest(form.id+'|'+(data.cpf||b.requestId)))
  const existing=(await tx.get(row)).data()
  if(existing){
   check(!data.cpf||existing.retry===digest(b.requestId),'Este CPF já registrou presença neste formulário.',409)
   return {code:existing.code}
  }
  const seq=db.collection('formCounters').doc(form.kind)
  const n=((await tx.get(seq)).data()?.n||0)+1
  const code='PINC.'+String(n).padStart(4,'0')+'.'+form.kind
  if(form.kind==='PR'){data.retry=digest(b.requestId);data.sentAt=new Date().toISOString()}
  tx.set(seq,{n})
  tx.create(row,{...data,code})
  tx.update(ref,{count:form.count+1})
  return {code}
 })
}
module.exports={definition,submit,check,today,digest,field}
