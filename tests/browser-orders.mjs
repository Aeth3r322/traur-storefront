import {chromium} from 'playwright-core'
import {createServer,preview} from 'vite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'traur-e2e-'))
process.env.TRAUR_LOCAL_ORDERS='1'
process.env.TRAUR_ORDER_DB=join(dir,'orders.sqlite')
let server,browser;const staticDemo=process.env.TRAUR_TEST_STATIC==='1'
try{
 server=staticDemo?await preview({preview:{port:0,host:'127.0.0.1'}}):await createServer({server:{port:0,hmr:false}})
 if(!staticDemo)await server.listen()
 const base='http://127.0.0.1:'+server.httpServer.address().port
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true})
 const page=await browser.newPage({viewport:{width:390,height:790}})
 page.setDefaultTimeout(7000)
 await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
 if(!staticDemo){
 const inventory=await page.request.get(base+'/api/orders')
 assert.equal(inventory.status(),200)
 assert.equal(inventory.headers()['cache-control'],'no-store')
 assert.deepEqual(Object.keys(await inventory.json()),['stock'])
 assert.equal((await page.request.get(base+'/api/orders/private')).status(),404)
 assert.equal((await page.request.delete(base+'/api/orders')).status(),405)
 assert.equal((await page.request.post(base+'/api/orders',{data:'no JSON'})).status(),415)
 assert.equal((await page.request.post(base+'/api/orders',{data:'no JSON',headers:{'content-type':'application/json'}})).status(),400)
 }
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto(base)
 await page.getByRole('button',{name:/^Подробнее: Штаны/i}).click()
 await page.getByRole('button',{name:'В корзину',exact:true}).click()
 await page.getByRole('button',{name:/^Корзина/}).click()
 for(const [label,value] of [['ФИО','Тест Тестов'],['Телефон','+70000000000'],['Город','Тестоград'],['Адрес или код ПВЗ','Точка 100']])await page.getByLabel(label,{exact:true}).fill(value)
 await page.getByRole('button',{name:'Оформить заказ',exact:true}).click()
 await page.getByRole('button',{name:'← Корзина',exact:true}).click()
 assert.equal(await page.getByLabel('Город',{exact:true}).inputValue(),'Тестоград')
 await page.getByRole('button',{name:'Оформить заказ',exact:true}).click()
 if(staticDemo){
  const calls=[]
  page.on('request',r=>{if(r.url().includes('/api/orders'))calls.push(r.method())})
  await page.getByText('Демо: заказ сохранится только в браузере.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Тест заказа',exact:true}).click()
  await page.getByRole('button',{name:/#TR-104/}).waitFor()
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
  console.log('PASS: production build with flag present stays browser-only checkout')
 }else{
  let invalid=true
  await page.route(base+'/api/orders',async route=>{
   if(!invalid||route.request().method()!=='POST')return route.fallback()
   invalid=false
   const body=route.request().postDataJSON()
   body.address.point=''
   const denied=await route.fetch({postData:body})
   assert.equal(denied.status(),400)
   await route.fulfill({response:denied})
  })
  await page.getByRole('button',{name:'Тест заказа',exact:true}).click()
  await page.getByRole('status').filter({hasText:'Проверьте адрес доставки.'}).waitFor()
  assert.equal(await page.getByLabel('Адрес или код ПВЗ',{exact:true}).inputValue(),'Точка 100')
  await page.getByRole('button',{name:'Оформить заказ',exact:true}).click()
  let lost=false
 await page.route(base+'/api/orders',async route=>{
  if(route.request().method()!=='POST'||lost)return route.fallback()
  lost=true
  const saved=await route.fetch()
  assert.equal(saved.status(),200)
  await route.abort()
 })
 const confirm=page.getByRole('button',{name:'Тест заказа',exact:true})
 await confirm.click()
 await page.getByRole('status').filter({hasText:'Повторите подтверждение'}).waitFor()
 const port=server.httpServer.address().port
 await server.close()
 server=await createServer({server:{port,hmr:false}})
 await server.listen()
 assert.equal(server.httpServer.address().port,port)
 await page.reload()
 await page.getByRole('button',{name:/^Корзина/}).click()
 await page.getByRole('button',{name:'Оформить заказ',exact:true}).click()
 await confirm.click()
 await page.getByRole('button',{name:/#TR-104/}).waitFor()
 assert.equal((await (await page.request.get(base+'/api/orders')).json()).stock['TR-001'].S,0)
 await page.reload()
 await page.getByRole('button',{name:'Профиль',exact:true}).click()
 await page.getByRole('button',{name:/#TR-104/}).waitFor()
 await page.evaluate(()=>{const key='traur-archive-sqlite-v1';const old=JSON.parse(localStorage.getItem(key));old.stock={};old.cart=[{id:'old-catalog',size:'X',qty:1}];localStorage.setItem(key,JSON.stringify(old))})
 await page.reload()
 await page.getByRole('button',{name:/^Подробнее: Штаны/i}).waitFor()
 await page.getByRole('button',{name:/^Корзина/}).click()
 await page.getByText('Корзина пуста.',{exact:true}).waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS: товар → корзина → SQLite; 400 с сохранением адреса, потерянный ответ, restart Vite, повтор без дубля; профиль, старые данные корзины и JS')

 }
}finally{
 try{
  await browser?.close()
  if(staticDemo&&server){
   server.httpServer.closeAllConnections()
   await new Promise((resolve,reject)=>server.httpServer.close(err=>err?reject(err):resolve()))
  }else await server?.close()
 }finally{rmSync(dir,{recursive:true,force:true})}
}