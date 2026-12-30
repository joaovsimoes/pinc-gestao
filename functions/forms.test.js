const {test}=require('node:test')
const assert=require('node:assert/strict')
const {definition,submit}=require('./forms')
const {randomUUID}=require('node:crypto')
const records=new Map()
function doc(path){return {path,collection:key=>({doc:id=>doc(path+'/'+key+'/'+id)})}}
const tx={get:r=>({data:()=>records.get(r.path)}),set:(r,v)=>records.set(r.path,v),create:(r,v)=>{assert(!records.has(r.path));records.set(r.path,v)},update:(r,v)=>records.set(r.path,{...records.get(r.path),...v})}
let queue=Promise.resolve()
const db={collection:key=>({doc:id=>doc(key+'/'+id)}),runTransaction:fn=>{const result=queue.then(()=>fn(tx));queue=result.catch(()=>{});return result}}
const day='2027-01-04'
function newForm(kind,questions){
 const f=definition({kind,date:day,title:'Teste',questions})
 const r=doc(f.id)
 tx.set(r,f)
 return r
}
test('presença, repetição após falha de rede, CPF, período, fechamento e sequência global',async()=>{
 const ref=newForm('PR')
 const b={name:'Pessoa Teste',cpf:'012.345.678-90',requestId:randomUUID()}
 await assert.rejects(submit(db,ref,b,'2027-01-05'),/período/)
 await assert.rejects(submit(db,ref,{...b,cpf:'11111111111'},day),/CPF/)
 await assert.rejects(submit(db,ref,{...b,name:'Nome'},day),/completo/)
 const sent=await submit(db,ref,b,day)
 assert.equal(sent.code,'PINC.0001.PR')
 assert.deepEqual(await submit(db,ref,b,day),sent)
 await assert.rejects(submit(db,ref,{...b,requestId:randomUUID()},day),/já registrou/)
 assert.equal(records.get(ref.path).count,1)
 assert.equal((await submit(db,newForm('PR'),b,day)).code,'PINC.0002.PR')
 tx.update(ref,{open:false})
 await assert.rejects(submit(db,ref,b,day),/período/)
})
test('pesquisa com três formatos, sem dados de identificação, e 200 envios',async()=>{
 const ref=newForm('PS',[{label:'Nota',type:'scale'},{label:'Sugestão',type:'text',required:false},{label:'Indicaria?',type:'choice',options:'Sim\nNão'}])
 const b={answers:['5','','Sim'],name:'ignorar',cpf:'ignorar',requestId:randomUUID()}
 await assert.rejects(submit(db,ref,{...b,answers:['6','','Sim']},day),/nota/)
 const res=await Promise.all(Array.from({length:200},()=>submit(db,ref,{...b,requestId:randomUUID()},day)))
 assert.equal(new Set(res.map(r=>r.code)).size,200)
 assert.equal(res[0].code,'PINC.0001.PS')
 assert.equal(res[199].code,'PINC.0200.PS')
 for(const [key,row] of records)if(key.startsWith(ref.path+'/'))assert.deepEqual(Object.keys(row).sort(),['answers','code'])
})
test('data e questões inválidas',()=>{
 assert.throws(()=>definition({kind:'PR',title:'PINCs',date:'2027-02-29'}))
 assert.throws(()=>newForm('PS',[]))
 assert.throws(()=>newForm('PS',[{label:'Escolha',type:'choice',options:'A\nA'}]))
})
