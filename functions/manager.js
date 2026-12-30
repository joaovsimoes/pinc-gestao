// Executar somente em um terminal administrativo com credenciais do projeto.
const {initializeApp}=require('firebase-admin/app')
const {getFirestore}=require('firebase-admin/firestore')
const {randomBytes,scryptSync}=require('node:crypto')
const {digest}=require('./forms')
initializeApp({projectId:'pinc-gestao'})
async function run(){
 const [id,role]=process.argv.slice(2)
 if(!id||!['4','5','off'].includes(role))throw Error('Informe o ID de Gestão e o nível 4, 5 ou off.')
 const ref=getFirestore().collection('formManagers').doc(digest(id.trim()))
 if(role==='off'){await ref.delete();return}
 const password=require('fs').readFileSync(0,'utf8').replace(/[\r\n]+$/,'')
 if(password.length<12||password.length>256)throw Error('Use de 12 a 256 caracteres.')
 const salt=randomBytes(24).toString('hex')
 await ref.set({level:Number(role),active:true,salt,hash:scryptSync(password,salt,64).toString('hex')})
}
run().then(()=>console.log('Acesso atualizado.')).catch(e=>{console.error(e.message);process.exitCode=1})
