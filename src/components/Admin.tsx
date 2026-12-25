import {useEffect,useState} from 'react'
import {receiveBatch} from '../utils/inventory'
import {tap} from '../utils/telegram'
import {products} from '../data/products'
import type {Store} from '../types'
import {displayName,EmptyOrders,PreorderBadge} from './Presentation'

export type Change=(fn:(s:Store)=>Store)=>void

export function Admin({s,change}:{s:Store;change:Change}){
  const [preview,setPreview]=useState('')
  function adjust(id:string,size:string,delta:number){
    tap()
    change(v=>({...v,stock:{...v.stock,[id]:{...v.stock[id],[size]:Math.max(0,v.stock[id][size]+delta)}}}))
  }
  const event=s.restockEvents.find(e=>e.id===preview)
  useEffect(()=>{
    if(event)window.dispatchEvent(new CustomEvent('traur:restock',{detail:event}))
  },[event])
  return <section className="admin">
    <h2>Остатки</h2>
    {products.map((p,index)=><article key={p.id} className="stock-card stagger" style={{animationDelay:index*40+'ms'}}>
      <h3>{displayName(p.name)}</h3>
      <button className="preorder-switch" role="switch" aria-checked={s.preorderEnabled[p.id]} onClick={()=>{
        tap();change(v=>({...v,preorderEnabled:{...v.preorderEnabled,[p.id]:!v.preorderEnabled[p.id]}}))
      }}>Предзаказ: {s.preorderEnabled[p.id]?'ВКЛ':'ВЫКЛ'}</button>
      {Object.entries(s.stock[p.id]).map(([size,n])=>{
        const key=p.id+'/'+size
        const waiting=(s.waiting[key]??0)+(s.subscribers[key]?.length??0)
        return <div className="stockrow" key={size}>
          <span className="size-tag">{size}</span>
          <div className="quantity"><strong><span className="stock-count" key={n}>{n}</span> шт.</strong><small className={waiting?'waiting':''}>Ждут: {waiting} чел.</small></div>
          <div className="stock-actions">
            {!n&&<button className="restock" onClick={()=>{tap();const eventId=crypto.randomUUID();change(v=>receiveBatch(v,p.id,size,eventId));setPreview(eventId)}}>Ресток</button>}
            <button aria-label={'Уменьшить '+size} disabled={!n} onClick={()=>adjust(p.id,size,-1)}>−</button>
            <button aria-label={'Увеличить '+size} onClick={()=>adjust(p.id,size,1)}>+</button>
          </div>
        </div>
      })}
    </article>)}
    {event&&<aside role="status"><b>Событие рестока сформировано</b><br/>{event.text}</aside>}
    <h2>Последние заказы</h2>
    {!s.orders.length&&<EmptyOrders/>}
    {s.orders.map((o,index)=>{
      const update=(patch:Partial<typeof o>)=>change(v=>({...v,orders:v.orders.map(item=>item.number===o.number?{...item,...patch}:item)}))
      return <article className="stagger" key={o.number} style={{animationDelay:(products.length+index)*40+'ms'}}><h3>Заказ #TR-{o.number} {o.lines.some(l=>l.isPreorder)&&<PreorderBadge/>}</h3>
        <label>Статус заказа<select value={o.status} onChange={e=>update({status:e.target.value})}>
          {['ТЕСТОВЫЙ','ОЖИДАЕТ ОПЛАТЫ','ОПЛАЧЕН','ОТПРАВЛЕН'].map(v=><option key={v} value={v}>{displayName(v)}</option>)}
        </select></label>
        <label>Трек-номер<input value={o.track} onChange={e=>update({track:e.target.value})}/></label>
      </article>
    })}
  </section>
}
