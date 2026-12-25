import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {products,productById,money,availability} from './data/products'
import type {Store,Line,Order,Address} from './types'
import {Photo} from './components/Photo'
import {Delivery} from './components/Delivery'
import {Admin} from './components/Admin'
import {telegram,tap} from './utils/telegram'
import {displayName,EmptyOrders,PreorderBadge,Bell} from './components/Presentation'
import {unavailable,lineKey} from './utils/inventory'
import './style.css'

declare const __TRAUR_LOCAL_ORDERS__:boolean
const durable=__TRAUR_LOCAL_ORDERS__
const key=durable?'traur-archive-sqlite-v1':'traur-archive-v1'
function initial():Store {
 const defaults:Store={
   stock:Object.fromEntries(products.map(p=>[p.id,{...p.stock}])),
   preorderEnabled:Object.fromEntries(products.map(p=>[p.id,!!p.preorderEnabled])),
   waiting:Object.fromEntries(products.flatMap(p=>Object.entries(p.waiting).map(([size,n])=>[p.id+'/'+size,n]))),
   restockEvents:[],subscribers:{},wishes:[],cart:[],orders:[],
   address:{method:'СДЭК',name:'',phone:'',city:'',point:''}
 }
 try{
   const saved=JSON.parse(localStorage.getItem(key)??'null') as Partial<Store>|null
   if(!saved)return defaults
   const subscribers=saved.subscribers??Object.fromEntries((saved.wishes??[]).map(v=>[v,[buyerId()]]))
   const cart=(Array.isArray(saved.cart)?saved.cart:[]).filter(l=>!!productById(l?.id)&&Object.hasOwn(productById(l.id).stock,l.size)&&Number.isInteger(l.qty)&&l.qty>0)
   const stock=Object.fromEntries(products.map(p=>[p.id,Object.fromEntries(Object.entries(p.stock).map(([size,qty])=>{const v=saved.stock?.[p.id]?.[size];return [size,typeof v==='number'&&Number.isInteger(v)&&v>=0?v:qty]}))]))
   return {...defaults,...saved,stock,cart,subscribers,wishes:Object.keys(subscribers).filter(k=>subscribers[k].includes(buyerId()))}
 }catch{return defaults}
}
function buyerId(){return String(telegram()?.initDataUnsafe?.user?.id??'guest')}
const linePrice=(l:Line)=>(l.unitPrice??productById(l.id)?.price??0)*l.qty
const total=(lines:Line[])=>lines.reduce((n,l)=>n+linePrice(l),0)
const lineText=(l:Line)=>(productById(l.id)?.name??l.id)+' / '+l.size+' × '+l.qty+' — '+money(linePrice(l))
function App(){
 const [s,set]=useState(initial),[page,go]=useState('catalog'),[id,select]=useState(products[0].id),[size,choose]=useState('S'),[idx,photo]=useState(0)
 const [filter,filterBy]=useState('ВСЕ'),[tab,setTab]=useState('МОИ ЗАКАЗЫ'),[admin,setAdmin]=useState(false),[note,notify]=useState(''),[number,setNumber]=useState(0),[storageError,setStorageError]=useState(false)
 const p=productById(id),qty=s.stock[id][size]||0,sub=id+'/'+size
 const [draft,setDraft]=useState<Order|null>(null)
 const [busy,setBusy]=useState(false)
 const [cartIssue,setCartIssue]=useState('')
 const pending=useRef(false)
 const retry=useRef<{signature:string;requestId:string}|null>(null)
 async function refreshStock(){
  try{
   const response=await fetch('/api/orders',{signal:AbortSignal.timeout(5000)})
   if(!response.ok)return
   const data=await response.json()
   if(data.stock)set(st=>({...st,stock:data.stock}))
  }catch{/* Заказ в серверном режиме без записи не подтверждается. */}
 }
 useEffect(()=>{if(durable)void refreshStock()},[])
 const order=draft??s.orders.find(o=>o.number===number)
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(s));setStorageError(false)}catch{setStorageError(true)}},[s])
 useEffect(()=>{telegram()?.ready?.();telegram()?.expand?.()},[])
 useEffect(()=>{
  window.scrollTo(0,0);notify('')
  const b=telegram()?.BackButton
  if(!b||!telegram()?.isVersionAtLeast?.('6.1'))return
  const back=()=>go(page==='order'?(draft?'cart':'profile'):'catalog')
  if(page==='catalog') b.hide();else {b.show();b.onClick(back)}
  return ()=>{b.offClick(back);b.hide()}
 },[page,draft])
 function openProduct(id:string){select(id);choose(Object.keys(s.stock[id])[0]);photo(0);go('product');tap()}
 const stockTotal=(id:string)=>Object.values(s.stock[id]).reduce((a,b)=>a+b,0)
 const visible=products.filter(p=>filter==='ВСЕ'||filter===availability(stockTotal(p.id),s.preorderEnabled[p.id]))
 const count=s.cart.reduce((n,l)=>n+l.qty,0)
 const preorder=!qty&&s.preorderEnabled[id]
 const inCart=s.cart.find(l=>l.id===id&&l.size===size&&!l.isPreorder)?.qty||0
 function toggleSub(v:string){
   tap()
   set(st=>{
     const current=st.subscribers[v]??[]
     const who=buyerId()
     const removing=current.includes(who)
     return {...st,subscribers:{...st.subscribers,[v]:removing?current.filter(r=>r!==who):[...current,who]},
       wishes:removing?st.wishes.filter(x=>x!==v):[...st.wishes,v]}
   })
 }
 function add(itemId=id,itemSize=size){
   const available=s.stock[itemId][itemSize]
   const isPreorder=!available&&s.preorderEnabled[itemId]
   if(!available&&!isPreorder){toggleSub(itemId+'/'+itemSize);return}
   tap()
   const next={id:itemId,size:itemSize,qty:1,isPreorder}
   const matches=(l:Line)=>lineKey(l)===lineKey(next)
   if(!isPreorder&&(s.cart.find(matches)?.qty??0)>=available){go('cart');return}
   set(st=>({...st,cart:st.cart.some(matches)?st.cart.map(l=>matches(l)?{...l,qty:l.qty+1}:l):[...st.cart,next]}))
   notify(isPreorder?'Предзаказ добавлен в корзину':'Добавлено в корзину')
 }
 const address=(value:Address)=>set(st=>({...st,address:value}))
 function checkout(e:React.FormEvent){
  e.preventDefault()
  if(!s.cart.length)return
  setCartIssue('')
  if(!durable&&s.cart.some(l=>unavailable(l,s))){notify('Остаток изменился. Удалите недоступную позицию.');return}
  const n=Math.max(103,...s.orders.map(o=>o.number))+1
  setDraft({number:n,lines:s.cart,address:s.address,status:'ПРОВЕРКА ЗАКАЗА',track:''})
  setNumber(n);go('order');tap()
 }
 async function confirmTestOrder(){
  if(!draft||pending.current)return
  const candidate=draft
  if(!durable&&candidate.lines.some(l=>unavailable(l,s))){notify('Остаток изменился. Вернитесь в корзину.');return}
  pending.current=true;setBusy(true)
  try{
   let stock=structuredClone(s.stock),n=candidate.number,lines=candidate.lines.map(l=>({...l,unitPrice:productById(l.id).price}))
   if(durable){
    const payload={lines:candidate.lines,address:candidate.address}
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)))
    const signature=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
    let saved=retry.current
    try{if(!saved)saved=JSON.parse(sessionStorage.getItem(key+'-retry')??'null')}catch{/* Browser storage unavailable */}
    const requestId=saved?.signature===signature?saved.requestId:crypto.randomUUID()
    retry.current={signature,requestId}
    try{sessionStorage.setItem(key+'-retry',JSON.stringify(retry.current))}catch{/* In-memory fallback */}
    const response=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.timeout(10000),body:JSON.stringify({requestId,...payload})})
    const data=await response.json()
    if(!response.ok){
     if([400,409,413].includes(response.status)){
      if(response.status===409)void refreshStock()
      setCartIssue(data.error||'Проверьте данные заказа.')
      setDraft(null);go('cart')
      return
     }
     throw Error(data.error||'Сервер не сохранил заказ.')
    }
    n=data.number;stock=data.stock;if(Array.isArray(data.lines))lines=data.lines
    retry.current=null
    try{sessionStorage.removeItem(key+'-retry')}catch{/* Already completed */}
   }else for(const l of candidate.lines)if(!l.isPreorder)stock[l.id][l.size]-=l.qty
   set(st=>({...st,cart:[],stock,orders:[{...candidate,number:n,lines,buyer:buyerId(),status:'ТЕСТОВЫЙ'},...st.orders.filter(o=>o.number!==n)]}))
   setNumber(n);setDraft(null);setTab('МОИ ЗАКАЗЫ');go('profile');tap()
  }catch(e){notify(e instanceof Error&&e.name==='Error'?e.message:'Не удалось связаться с сервером. Повторите подтверждение.')}
  finally{pending.current=false;setBusy(false)}
 }

 const user=telegram()?.initDataUnsafe?.user
 return <div className="shell mx-auto max-w-[430px]"><header><button className="brand" onClick={()=>go('catalog')}>ТРАУР</button><nav><button onClick={()=>go('cart')}>Корзина <span className="counter" key={count}>{count}</span></button><button onClick={()=>go('profile')}>Профиль</button></nav></header>
 <aside className="demo-notice">Демо-витрина: каталог и остатки условные. Не вводите реальные персональные данные. Оплата и доставка не подключены.</aside>
 {storageError&&<aside role="alert">Хранилище браузера недоступно. Данные сохраняются только до закрытия страницы.</aside>}
 {page==='catalog'?<main>
   <section className="mast">
     <img src="/images/pants-look.svg" alt="" />
     <div className="hero-copy"><h1>Каталог</h1></div>
   </section>
   <div className="filters catalog-filters">{['ВСЕ','В НАЛИЧИИ','ПРЕДЗАКАЗ','SOLD OUT'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>{tap();filterBy(f)}}>{f==='SOLD OUT'?'Sold Out':displayName(f)}</button>)}</div>
   {note&&<aside role="status">{note}</aside>}
   <div className="grid grid-cols-2" key={filter}>{visible.map((p,index)=>{
     const status=availability(stockTotal(p.id),s.preorderEnabled[p.id])
     const sizes=Object.keys(s.stock[p.id]).filter(v=>s.stock[p.id][v]>0)
     const sold=status==='SOLD OUT'
     return <article className="tile stagger" key={p.id} style={{animationDelay:index*40+'ms'}}>
       <button className="cover" aria-label={'Подробнее: '+displayName(p.name)} onClick={()=>openProduct(p.id)}>
         <Photo p={p}/><span className={'badge '+(sold?'sold':status==='ПРЕДЗАКАЗ'?'preorder-badge':'')}>{status==='В НАЛИЧИИ'?displayName(status):status}</span>
       </button>
       <div className="caption"><h3><button onClick={()=>openProduct(p.id)}>{displayName(p.name)}</button></h3><span>{money(p.price)}</span>
         <button className={sold?'secondary':'primary'} onClick={()=>sizes.length===1?add(p.id,sizes[0]):openProduct(p.id)}>{sold?'Уведомить о рестоке':status==='ПРЕДЗАКАЗ'?'Оформить предзаказ':'В корзину'}</button>
       </div>
     </article>
   })}</div><footer><span>ТРАУР</span><span>DEMO</span></footer></main>:
 <main className="inner" key={page}><div className="screen-content"><button className="back" onClick={()=>go(page==='order'?(draft?'cart':'profile'):'catalog')}>← {page==='order'?(draft?'Корзина':'Профиль'):'Каталог'}</button>
 {page==='product'&&<><div className="cover detail"><Photo p={p} index={idx}/>{p.photos.length>1&&<button className="pager" aria-label="Следующее фото" onClick={()=>photo((idx+1)%p.photos.length)}>0{idx+1} / 0{p.photos.length} →</button>}</div><h1>{displayName(p.name)}</h1><div className="price">{money(p.price)}</div><p>{qty?(p.id==='TR-002'?'В наличии':p.shipping):preorder?'Предзаказ':'SOLD OUT'}</p><h2>Размер</h2><div className="choices">{Object.entries(s.stock[id]).map(([v,n])=><button className={!n?'empty':''} key={v} aria-pressed={v===size} onClick={()=>{choose(v);tap();notify('')}}>{v} <small>{n} шт.</small></button>)}</div><details><summary>Замеры (см)</summary><table><thead><tr>{['Размер',...p.columns].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{Object.entries(p.measurements).map(([v,ns])=><tr key={v}><td>{v}</td>{ns.map((n,i)=><td key={i}>{n}</td>)}</tr>)}</tbody></table></details>{preorder&&<aside>Предзаказ в демо: оплата и отправка не выполняются.</aside>}
 {(qty>0||preorder)&&<button className="primary" onClick={()=>add()}>{preorder?'Оформить предзаказ':inCart>=qty?'Перейти в корзину':'В корзину'}</button>}
 {!qty&&<button className={(preorder?'secondary':'primary')+' subscription'} aria-pressed={s.wishes.includes(sub)} onClick={()=>toggleSub(sub)}><Bell/>{s.wishes.includes(sub)?'Вы подписаны на уведомление для размера '+size:preorder?'Уведомить, когда партия будет на руках':'Уведомить о рестоке'}</button>}</>}
 {page==='cart'&&<><h1>Корзина <span className="counter" key={count}>{count}</span></h1>{cartIssue&&<aside role="status">{cartIssue}</aside>}{!count?<p>Корзина пуста.</p>:<form onSubmit={checkout}>{s.cart.map(l=><article key={lineKey(l)}><h3>{displayName(productById(l.id).name)} {l.isPreorder&&<PreorderBadge/>}</h3><div className="row"><span>{l.size} × {l.qty} · {money(linePrice(l))}</span><button type="button" onClick={()=>set({...s,cart:s.cart.filter(x=>x!==l)})}>Удалить</button></div></article>)}<Delivery address={s.address} change={address}/><div className="row sum">Итого <b>{money(total(s.cart))}</b></div><button className="primary">Оформить заказ</button></form>}</>}
 {page==='order'&&order&&<><div className="kicker">{displayName(order.status)}</div><h1>Заказ #TR-{number}</h1>{order.lines.map(l=><article key={lineKey(l)}>{lineText(l)} {l.isPreorder&&<PreorderBadge/>}</article>)}<div className="row sum">Итого <b>{money(total(order.lines))}</b></div><p>{order.address.method} · {order.address.city} · {order.address.point}</p>{draft&&<><p>{durable?'Тест: заказ хранится на этом компьютере. Без оплаты и отправки продавцу.':'Демо: заказ сохранится только в браузере.'}</p><button className="primary" disabled={busy} onClick={confirmTestOrder}>{busy?'Сохранение…':'Тест заказа'}</button></>}</>}
 {page==='profile'&&<><div className="kicker">{user?.username?'@'+user.username:user?.first_name||'@guest'}</div><h1>Профиль</h1><div className="filters">{['МОИ ЗАКАЗЫ','РЕСТОКИ','ДОСТАВКА'].map(v=><button key={v} aria-pressed={tab===v} onClick={()=>{tap();setTab(v);notify('')}}>{displayName(v)}</button>)}</div>{tab==='ДОСТАВКА'&&<Delivery address={s.address} change={address}/>}
 {tab==='МОИ ЗАКАЗЫ'&&(!s.orders.length?<EmptyOrders/>:s.orders.map(o=><article key={o.number}><button className="row full" onClick={()=>{setDraft(null);setNumber(o.number);go('order')}}><b>#TR-{o.number}</b><span>{money(total(o.lines))} →</span></button><p>{displayName(o.status)} {o.lines.some(l=>l.isPreorder)&&<PreorderBadge/>}</p>{o.track&&<button onClick={async()=>{try{await navigator.clipboard.writeText(o.track);notify('Трек-номер скопирован')}catch{notify('Трек-номер для копирования: '+o.track)}}}>Скопировать {o.track}</button>}</article>))}
 {tab==='РЕСТОКИ'&&(!s.wishes.length?<p>Лист ожидания пуст.</p>:s.wishes.map(v=>{const [id,size]=v.split('/');return <article key={v}><h3>{productById(id).name} · {size}</h3><button onClick={()=>toggleSub(v)}>Отписаться</button></article>}))}
 <button className="admin-toggle" aria-expanded={admin} onClick={()=>{tap();setAdmin(!admin)}}>Админ-панель <span aria-hidden="true">{admin?'−':'+'}</span></button>{admin&&(durable?<p>Панель остатков и статусов доступна только в браузерном демо. Серверный остаток изменяет только подтверждённый тестовый заказ.</p>:<Admin s={s} change={set}/>)}</>}
 {note&&<aside role="status">{note}</aside>}</div></main>}</div>
}
createRoot(document.getElementById('root')!).render(<App/>)
