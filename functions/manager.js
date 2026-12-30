// Autorizar a identidade já existente sem criar outra senha.
const {initializeApp}=require('firebase-admin/app')
const {getFirestore}=require('firebase-admin/firestore')
const {randomUUID}=require('node:crypto')
const {digest}=require('./forms')
const {account}=require('./accounts')
initializeApp({projectId:'pinc-gestao'})
async function run(){
 const [uid,username,level]=process.argv.slice(2)
 if(!uid||!username)throw Error('Informe ID e usuário da Gestão ou ID e off.')
 const db=getFirestore(),ref=db.collection('formManagers').doc(digest(uid))
 if(username==='off')return ref.delete()
 const current=await account(db,uid)
 if(!current||current.username!==username||current.level!==Number(level))throw Error('Verifique a identidade e o perfil da Gestão.')
 await ref.set({level:current.level,active:true,username,salt:randomUUID(),fingerprint:digest(current.passwordHash)})
}
run().then(()=>console.log('Autorização atualizada.')).catch(e=>{console.error(e.message);process.exitCode=1})
