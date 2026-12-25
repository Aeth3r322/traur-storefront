import {DatabaseSync} from 'node:sqlite'
import {products} from '../src/data/products.ts'
import {createHash} from 'node:crypto'
const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode})
const validQty=qty=>Number.isSafeInteger(qty)&&qty>=0
const broken=()=>fail(503,'Локальная база остатков неполна. Сохранение остановлено; нужна сверка.')
export function createOrders(path,catalog=products){
 const db=new DatabaseSync(path)
 try{
  db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE')
  const tables=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>r.name))
  const fresh=tables.size===0
  if(!fresh&&(!tables.has('orders')||!tables.has('stock')))throw broken()
  db.exec('CREATE TABLE IF NOT EXISTS orders (number INTEGER PRIMARY KEY AUTOINCREMENT, request TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, receipt TEXT NOT NULL, address TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS orders_request_nocase ON orders(request COLLATE NOCASE); CREATE TABLE IF NOT EXISTS stock(product TEXT, size TEXT, qty INTEGER NOT NULL CHECK(qty >= 0), PRIMARY KEY(product,size)); CREATE TABLE IF NOT EXISTS order_store_initialized (singleton INTEGER PRIMARY KEY CHECK(singleton=1))')
  if(fresh){
   const seed=db.prepare('INSERT INTO stock VALUES(?,?,?)')
   for(const p of catalog)for(const [size,qty] of Object.entries(p.stock))seed.run(p.id,size,qty)
  }
  const initialized=db.prepare('SELECT qty FROM stock WHERE product=? AND size=?')
  for(const p of catalog)for(const size of Object.keys(p.stock)){
   if(!validQty(initialized.get(p.id,size)?.qty))throw broken()
  }
  db.exec('INSERT OR IGNORE INTO order_store_initialized VALUES (1); COMMIT')
 }catch(error){db.close();throw error}
 const find=db.prepare('SELECT hash, receipt FROM orders WHERE request=? COLLATE NOCASE LIMIT 2')
 const insert=db.prepare('INSERT INTO orders(request,hash,receipt,address) VALUES (?,?,?,?)')
 const update=db.prepare('UPDATE orders SET receipt=? WHERE number=?')
 const stock=db.prepare('SELECT qty FROM stock WHERE product=? AND size=?')
 const change=db.prepare('UPDATE stock SET qty=qty-? WHERE product=? AND size=?')
 const allStock=db.prepare('SELECT product,size,qty FROM stock')
 const snapshot=()=>{
  const rows=new Map(allStock.all().map(r=>[r.product+'/'+r.size,r.qty]))
  return Object.fromEntries(catalog.map(p=>[p.id,Object.fromEntries(Object.keys(p.stock).map(size=>{
   const qty=rows.get(p.id+'/'+size)
   if(!validQty(qty))throw broken()
   return [size,qty]
  }))]))
 }
 function save(input){
  const rawRequest=input?.requestId
  if(typeof rawRequest!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(rawRequest)||!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>32)throw fail(400,'Некорректный состав заказа.')
  const request=rawRequest.toLowerCase()
  const address={}
  for(const field of ['method','name','phone','city','point']){
   const value=input.address?.[field]
   if(typeof value!=='string'||!value.trim()||value.length>180)throw fail(400,'Проверьте адрес доставки.')
   address[field]=value.trim()
  }
  if(!['СДЭК','ЯНДЕКС','ПОЧТА'].includes(address.method)||!/^[+0-9 ()-]+$/.test(address.phone)||!/^\d{7,15}$/.test(address.phone.replace(/\D/g,'')))throw fail(400,'Проверьте способ доставки и телефон.')
  const seen=new Set()
  const requested=input.lines.map(l=>{
   if(typeof l?.id!=='string'||l.id.length>100||typeof l.size!=='string'||l.size.length>24||!Number.isInteger(l.qty)||l.qty<1||l.qty>20||(l.isPreorder!==undefined&&typeof l.isPreorder!=='boolean'))throw fail(400,'Некорректная позиция заказа.')
   const key=l.id+'/'+l.size
   if(seen.has(key))throw fail(400,'Повтор размера в заказе.')
   seen.add(key)
   return {id:l.id,size:l.size,qty:l.qty,isPreorder:!!l.isPreorder}
  })
  const fingerprint=lines=>createHash('sha256').update(JSON.stringify({address,lines})).digest('hex')
  const hash=fingerprint(requested)
  db.exec('BEGIN IMMEDIATE')
  try{
   const [old,duplicate]=find.all(request)
   // Старые базы могли сохранить один UUID в разных регистрах; не подменять заказ.
   if(duplicate)throw fail(409,'В базе два заказа с одним номером запроса. Сохранение остановлено; нужна ручная сверка.')
   if(old){
    const receipt=JSON.parse(old.receipt)
    const legacy=Array.isArray(receipt.lines)&&fingerprint(requested.map((l,i)=>({...l,unitPrice:receipt.lines[i]?.unitPrice})))===old.hash
    if(old.hash!==hash&&!legacy)throw fail(409,'Номер запроса уже использован для другого заказа.')
    const result={...receipt,stock:snapshot()}
    db.exec('COMMIT')
    return result
   }
   const lines=requested.map(l=>{
    const p=catalog.find(p=>p.id===l.id)
    if(!p||!Object.hasOwn(p.stock,l.size))throw fail(400,'Некорректная позиция заказа.')
    return {...l,unitPrice:p.price}
   })
   for(const l of lines){
    const available=stock.get(l.id,l.size)?.qty
    if(!validQty(available))throw broken()
    if(l.isPreorder?available>0||!catalog.find(p=>p.id===l.id).preorderEnabled:l.qty>available)throw fail(409,'Остаток изменился на сервере. Обновите корзину.')
    if(!l.isPreorder)change.run(l.qty,l.id,l.size)
   }
   const id=Number(insert.run(request,hash,'{}',JSON.stringify(address)).lastInsertRowid)
   const receipt={number:103+id,lines,total:lines.reduce((sum,l)=>sum+l.qty*l.unitPrice,0)}
   update.run(JSON.stringify(receipt),id)
   const result={...receipt,stock:snapshot()}
   db.exec('COMMIT')
   return result
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 return {save,snapshot,close:()=>db.close()}
}
