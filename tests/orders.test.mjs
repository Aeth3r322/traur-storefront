import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createOrders} from '../server/orders.mjs'
const order=(mut={})=>({requestId:randomUUID(),lines:[{id:'TR-001',size:'S',qty:1,unitPrice:1}],address:{method:'СДЭК',name:'Тест Тестов',phone:'+70000000000',city:'Тест',point:'123'},...mut})
test('authoritative price and inventory survive restart, retries reuse receipt',()=>{
 const dir=mkdtempSync(join(tmpdir(),'traur-test-'));const file=join(dir,'orders.sqlite')
 try{
  const input=order()
  let db=createOrders(file)
  const a=db.save(input)
  assert.equal(a.total,6500);assert.equal(a.lines[0].unitPrice,6500);assert.equal(a.stock['TR-001'].S,0);db.close()
  db=createOrders(file)
  assert.deepEqual(db.save(input),a)
  assert.throws(()=>db.save(order()),{statusCode:409})
  assert.throws(()=>db.save({...input,address:{...input.address,city:'Другой'}}),{statusCode:409})
  db.close()
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('malformed addresses, unknown SKU, duplicate size and zero/negative/fractional counts rejected',()=>{
 const db=createOrders(':memory:')
 try{
  for(const qty of [0,-1,1.5,21])assert.throws(()=>db.save(order({lines:[{id:'TR-001',size:'S',qty}]})),{statusCode:400})
  assert.throws(()=>db.save(order({address:{}})),{statusCode:400})
  const l=order().lines[0]
  for(const lines of [[{...l,id:'unknown'}],[{...l,size:'none'}],[l,l]])assert.throws(()=>db.save(order({lines})),{statusCode:400})
  assert.equal(db.snapshot()['TR-001'].S,1)
 }finally{db.close()}
})
test('conflict rolls back entire order and preorder does not debit stock',()=>{
 const db=createOrders(':memory:')
 try{
  const l=order().lines[0]
  assert.throws(()=>db.save(order({lines:[l,{id:'TR-002',size:'L',qty:1}]})),{statusCode:409})
  assert.equal(db.snapshot()['TR-001'].S,1)
  const a=db.save(order({lines:[{id:'TR-003',size:'OS',qty:2,isPreorder:true}]}))
  assert.equal(a.total,5000);assert.equal(a.stock['TR-003'].OS,0)
  assert.throws(()=>db.save(order({lines:[{...l,isPreorder:true}]})),{statusCode:409})
 }finally{db.close()}
})

test('price change and removed SKU preserve existing receipt, including legacy hash',()=>{
 const dir=mkdtempSync(join(tmpdir(),'traur-test-'));const file=join(dir,'orders.sqlite')
 const item=price=>({id:'TR-001',stock:{S:5},price})
 try{
  const first=order(),second=order()
  let db=createOrders(file,[item(6500)])
  const a=db.save(first),b=db.save(second)
  db.close()
  const raw=new DatabaseSync(file)
  const oldHash=createHash('sha256').update(JSON.stringify({address:second.address,lines:b.lines})).digest('hex')
  raw.prepare('UPDATE orders SET hash=? WHERE request=?').run(oldHash,second.requestId)
  raw.close()
  db=createOrders(file,[item(7000)])
  assert.equal(db.save(first).total,a.total);assert.equal(db.save(second).total,b.total)
  assert.equal(db.save(order()).total,7000)
  assert.throws(()=>db.save({...second,lines:[{...second.lines[0],qty:2}]}),{statusCode:409})
  db.close()
  db=createOrders(file,[])
  assert.equal(db.save(first).number,a.number);assert.equal(db.save(second).number,b.number)
  assert.throws(()=>db.save(order()),{statusCode:400})
  db.close()
 }finally{rmSync(dir,{recursive:true,force:true})}
})
