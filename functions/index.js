'use strict'
const {onRequest}=require('firebase-functions/v2/https')
const {initializeApp}=require('firebase-admin/app')
const {getFirestore}=require('firebase-admin/firestore')
const {timingSafeEqual,randomBytes}=require('node:crypto')
const {definition,submit,check,today,digest,field}=require('./forms')
const {account}=require('./accounts')
const QR=require('qrcode')
initializeApp()
const db=getFirestore(),forms=db.collection('pincForms')
const safe=f=>({id:f.id,title:f.title,date:f.date,kind:f.kind,questions:f.questions,available:f.open&&f.date===today()})
const link=f=>'https://www.gestaopinc.com.br/'+(f.kind==='PR'?'presença':'pesquisa')+'?id='+f.id
async function admin(req,b){
 const uid=field(b.uid,150)
 const ref=db.collection('formManagers').doc(digest(uid))
 const user=(await ref.get()).data()
 check(user?.active&&[4,5].includes(user.level),'Acesso aos formulários não habilitado para esta conta.',403)
 if(b.action==='login'){
  const limit=ref.collection('limits').doc('login')
  await db.runTransaction(async tx=>{
   const last=(await tx.get(limit)).data(),now=Date.now()
   const record=last?.until>now?last:{until:now+60000,n:0}
   check(record.n<6,'Aguarde um minuto e tente novamente.',429)
   tx.set(limit,{...record,n:record.n+1})
  })
  const current=await account(db,uid)
  check(current&&current.username===user.username&&current.level===user.level&&digest(current.passwordHash)===user.fingerprint,'A autorização da Gestão precisa ser atualizada.',403)
  const hash=digest((current.salt||uid)+'|'+b.password)
  check(typeof b.password==='string'&&b.password.length>0&&b.password.length<=256&&current.passwordHash.length===hash.length&&timingSafeEqual(Buffer.from(hash),Buffer.from(current.passwordHash)),'Sessão da Gestão inválida.',401)
  const token=randomBytes(32).toString('hex')
  await ref.collection('sessions').doc(digest(token)).set({until:Date.now()+28800000,version:user.salt})
  return {token}
 }
 const token=req.get('Authorization')?.slice(7)||''
 const session=token&&(await ref.collection('sessions').doc(digest(token)).get()).data()
 check(session?.until>Date.now()&&session.version===user.salt,'Confirme seu acesso novamente.',401)
 const current=await account(db,uid)
 check(current&&current.level===user.level&&current.username===user.username&&digest(current.passwordHash)===user.fingerprint,'Sessão da Gestão encerrada.',401)
 return null
}
async function route(req){
 const b=req.body
 check(req.method==='POST'&&req.is('application/json')&&b&&req.rawBody.length<100000,'Solicitação inválida.')
 if(!['show','send'].includes(b.action)){
  const login=await admin(req,b)
  if(login)return login
 }
 if(b.action==='create'){
  const f=definition(b)
  check(typeof b.draftId==='string'&&/^[a-f0-9-]{36}$/.test(b.draftId),'Rascunho inválido.')
  const request=db.collection('formRequests').doc(digest(b.uid+'|'+b.draftId))
  return db.runTransaction(async tx=>{
   const existing=(await tx.get(request)).data()
   if(existing)return (await tx.get(forms.doc(existing.id))).data()
   tx.create(forms.doc(f.id),f)
   tx.create(request,{id:f.id})
   return f
  })
 }
 if(b.action==='list'){
  const rows=await forms.where('kind','==',b.kind).get()
  return rows.docs.map(d=>d.data()).sort((a,b)=>b.date.localeCompare(a.date))
 }
 if(!b.id&&b.action==='show'){
  const rows=await forms.where('date','==',today()).get()
  return {forms:rows.docs.map(d=>d.data()).filter(f=>f.open&&f.kind===b.kind).map(safe)}
 }
 check(typeof b.id==='string'&&/^[a-f0-9-]{36}$/.test(b.id),'Link inválido.')
 const ref=forms.doc(b.id)
 if(b.action==='send')return submit(db,ref,b)
 const f=(await ref.get()).data()
 check(f&&f.kind===b.kind,'Formulário não encontrado.',404)
 switch(b.action){
  case 'show':return safe(f)
  case 'toggle':await ref.update({open:b.open===true});return {ok:true}
  case 'qr':return {url:link(f),png:await QR.toDataURL(new URL(link(f)).href,{width:1024,margin:4,errorCorrectionLevel:'M'})}
  case 'report':{
   const rows=await ref.collection('responses').orderBy('code').get()
   return rows.docs.map(doc=>{const {retry,...row}=doc.data();return row})
  }
  default:check(false,'Operação indisponível.')
 }
}
exports.pincForms=onRequest({region:'us-central1',maxInstances:10,invoker:'public'},async(req,res)=>{
 res.set('Cache-Control','private, no-store')
 try{res.json(await route(req))}catch(e){
  const status=Number.isInteger(e.status)&&e.status>=400&&e.status<500?e.status:500
  res.status(status).json({error:status===500?'Não foi possível concluir. Tente novamente.':e.message})
 }
})
