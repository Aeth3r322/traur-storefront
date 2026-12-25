import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {createServer} from 'vite'
import test from 'node:test'

test('local HTTP fails closed for partial SQLite inventory, including after a real restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'traur-http-integrity-'))
 const path=join(dir,'orders.sqlite')
 process.env.TRAUR_LOCAL_ORDERS='1'
 process.env.TRAUR_ORDER_DB=path
 let server,port,raw
 const start=async()=>{
  server=await createServer({server:{port:port??0,hmr:false},logLevel:'silent'})
  await server.listen()
  port=server.httpServer.address().port
 }
 const restart=async()=>{await server.close();await start()}
 const address={method:'СДЭК',name:'Тест',phone:'+70000000000',city:'Тестоград',point:'100'}
 const first={requestId:randomUUID(),address,lines:[{id:'TR-001',size:'S',qty:1}]}
 const next={requestId:randomUUID(),address,lines:[{id:'TR-004',size:'OS',qty:1}]}
 const call=(body)=>fetch('http://127.0.0.1:'+port+'/api/orders',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined)
 try{
  await start()
  const sold=await call(first)
  assert.equal(sold.status,200);assert.equal((await sold.json()).stock['TR-001'].S,0)
  raw=new DatabaseSync(path)
  raw.prepare('DELETE FROM stock WHERE product=? AND size=?').run('TR-001','S')
  assert.equal((await call()).status,503)
  assert.equal((await call(next)).status,503)
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1)
  assert.equal(raw.prepare("SELECT qty FROM stock WHERE product='TR-004' AND size='OS'").get().qty,4)
  await restart()
  assert.equal((await call()).status,503)
  assert.equal((await call({...first,requestId:randomUUID()})).status,503)
  assert.equal(raw.prepare("SELECT qty FROM stock WHERE product='TR-001' AND size='S'").get(),undefined)
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1)
  // Восстановление из сверенного остатка в тестовой БД, не автоинициализация.
  raw.prepare('INSERT INTO stock VALUES(?,?,?)').run('TR-001','S',0)
  await restart()
  const resumed=await call(first)
  assert.equal(resumed.status,200);assert.equal((await resumed.json()).number,104)
  const other=await call(next)
  assert.equal(other.status,200);assert.equal((await other.json()).number,105)
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM orders').get().n,2)
 }finally{
  raw?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})
 }
})
