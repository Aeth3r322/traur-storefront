import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const dir=mkdtempSync(join(tmpdir(),'traur-race-'))
process.env.TRAUR_LOCAL_ORDERS='1'
process.env.TRAUR_ORDER_DB=join(dir,'orders.sqlite')
let server,browser
try{
 await assert.rejects(createServer({server:{host:'0.0.0.0'}}),/только на 127/)
 server=await createServer({server:{port:0,hmr:false}})
 await server.listen()
 const base='http://127.0.0.1:'+server.httpServer.address().port
 assert.equal((await fetch(base+'/api/orders',{headers:{origin:'http://127.0.0.1:1'}})).status,403)
 assert.equal((await fetch(base+'/api/orders',{method:'POST',headers:{'content-type':'application/json'},body:' '.repeat(20000)})).status,413)
 assert.equal((await fetch(base+'/api/orders',{method:'POST',headers:{'content-type':'application/json'},duplex:'half',body:new ReadableStream({start(c){c.enqueue(new Uint8Array(20000));c.close()}})})).status,413)
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true})
 const errors=[]
 async function shopper(n){
  const page=await browser.newPage({viewport:{width:390,height:790}})
  page.setDefaultTimeout(8500)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
  await page.goto(base)
  await page.getByRole('button',{name:/^Подробнее: Штаны/i}).click()
  await page.getByRole('button',{name:'В корзину',exact:true}).click()
  await page.getByRole('button',{name:/^Корзина/}).click()
  for(const [label,value] of [['ФИО','Тест '+n],['Телефон','+70000000000'],['Город','Тестоград'],['Адрес или код ПВЗ','Точка '+n]])await page.getByLabel(label,{exact:true}).fill(value)
  await page.getByRole('button',{name:'Оформить заказ',exact:true}).click()
  return page
 }
 const pages=await Promise.all([shopper(1),shopper(2)])
 const resultsByPage=await Promise.all(pages.map(async p=>{
  const request=p.waitForResponse(r=>r.url().endsWith('/api/orders')&&r.request().method()==='POST')
  await p.getByRole('button',{name:'Тест заказа',exact:true}).click()
  const response=await request
  if(response.ok())await p.getByRole('button',{name:/#TR-104/}).waitFor()
  else await p.getByRole('status').filter({hasText:'Остаток изменился на сервере'}).waitFor()
  return response.status()
 }))
 assert.deepEqual([...resultsByPage].sort(),[200,409])
 const raw=new DatabaseSync(process.env.TRAUR_ORDER_DB)
 try{
 assert.equal(raw.prepare('SELECT COUNT(*) n FROM orders').get().n,1)
 assert.equal(raw.prepare("SELECT qty FROM stock WHERE product='TR-001' AND size='S'").get().qty,0)
 }finally{raw.close()}
 const loser=pages.find((_,i)=>resultsByPage[i]===409)
 assert.ok(loser)
 assert.equal(await loser.getByLabel('Город',{exact:true}).inputValue(),'Тестоград')
 await loser.getByRole('button',{name:'Удалить',exact:true}).click()
 await loser.getByText('Корзина пуста.',{exact:true}).waitFor()
 await loser.getByRole('button',{name:'← Каталог',exact:true}).click()
 await loser.getByRole('button',{name:/^Подробнее: Шарф/i}).click()
 await loser.getByRole('button',{name:'В корзину',exact:true}).click()
 await loser.getByRole('button',{name:/^Корзина/}).click()
 assert.equal(await loser.getByLabel('Город',{exact:true}).inputValue(),'Тестоград')
 await loser.getByRole('button',{name:'Оформить заказ',exact:true}).click()
 await loser.getByRole('button',{name:'Тест заказа',exact:true}).click()
 await loser.getByRole('button',{name:/#TR-105/}).waitFor()
 const persisted=new DatabaseSync(process.env.TRAUR_ORDER_DB)
 try{
 assert.equal(persisted.prepare('SELECT COUNT(*) n FROM orders').get().n,2)
 assert.equal(persisted.prepare("SELECT qty FROM stock WHERE product='TR-004' AND size='OS'").get().qty,3)
 }finally{persisted.close()}

 assert.deepEqual(errors,[])
 console.log('PASS: 2 независимые сессии Edge, один последний SKU → 200 / 409, одна запись, остаток 0; проигравшая корзина исправлена без нового ввода адреса, второй заказ на другой SKU; запрет внешнего origin и bind, тело 413 с и без Content-Length.')
}finally{
 try{await browser?.close();await server?.close()}finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
}
