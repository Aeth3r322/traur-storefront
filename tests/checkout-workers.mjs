import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {isMainThread,Worker,workerData,parentPort} from 'node:worker_threads'
import test from 'node:test'
import {createOrders} from '../server/orders.mjs'
const payload=requestId=>({requestId,lines:[{id:'TR-004',size:'OS',qty:1}],
 address:{method:'СДЭК',name:'Тест',phone:'+70000000000',city:'Тестоград',point:'100'}})
const key='aa000000-0000-4000-a000-000000000001'
if(!isMainThread){
 const db=createOrders(workerData.file)
 try{
  const barrier=new Int32Array(workerData.barrier)
  parentPort.postMessage('ready')
  if(Atomics.wait(barrier,0,0,15000)==='timed-out')throw Error('SQLite test barrier timed out')
  parentPort.postMessage(db.save(payload(workerData.key)))
 }finally{db.close()}
}else{
 test('two SQLite connections treat uppercase and lowercase UUID as one request',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'traur-workers-'));const file=join(dir,'orders.sqlite')
  const barrier=new Int32Array(new SharedArrayBuffer(4))
  const workers=[]
  try{
   for(const k of [key,key.toUpperCase()])workers.push(new Worker(new URL(import.meta.url),{workerData:{file,key:k,barrier:barrier.buffer}}))
   assert.deepEqual(await Promise.all(workers.map(w=>once(w,'message').then(x=>x[0]))),['ready','ready'])
   const pending=workers.map(w=>once(w,'message').then(x=>x[0]))
   Atomics.store(barrier,0,1);Atomics.notify(barrier,0,2)
   const results=await Promise.all(pending)
   assert.deepEqual(results.map(x=>x.number),[104,104])
   assert.deepEqual(results.map(x=>x.stock['TR-004'].OS),[3,3])
   const raw=new DatabaseSync(file)
   try{
    assert.equal(raw.prepare('SELECT COUNT(*) n FROM orders').get().n,1)
    assert.equal(raw.prepare('SELECT request FROM orders').get().request,key)
   }finally{raw.close()}
  }finally{
   await Promise.all(workers.map(w=>w.terminate()))
   rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})
  }
 })
 test('prior uppercase row replays; preexisting collision refuses with no mutations',()=>{
  const dir=mkdtempSync(join(tmpdir(),'traur-legacy-uuid-'));const file=join(dir,'orders.sqlite')
  const db=createOrders(file)
  let raw
  try{
   const a=db.save(payload(key))
   raw=new DatabaseSync(file)
   raw.prepare('UPDATE orders SET request=? WHERE request=?').run(key.toUpperCase(),key)
   assert.equal(db.save(payload(key)).number,a.number)
   assert.equal(db.snapshot()['TR-004'].OS,3)
   raw.prepare('INSERT INTO orders(request,hash,receipt,address) SELECT ?,hash,receipt,address FROM orders WHERE request=?').run(key,key.toUpperCase())
   assert.throws(()=>db.save(payload(key)),{statusCode:409})
   assert.equal(db.snapshot()['TR-004'].OS,3)
   assert.equal(raw.prepare('SELECT COUNT(*) n FROM orders').get().n,2)
  }finally{raw?.close();db.close();rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
 })
}
