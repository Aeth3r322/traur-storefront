import type {Line,Store,RestockEvent} from '../types'
import {productById} from '../data/products'

export function unavailable(line:Line,s:Store){
 const stock=s.stock[line.id][line.size]
 return line.isPreorder ? !s.preorderEnabled[line.id] || stock>0 : line.qty>stock
}
export function lineKey(l:Line){return [l.id,l.size,l.isPreorder?'preorder':'stock'].join('/')}

export function receiveBatch(s:Store,id:string,size:string,eventId:string):Store{
 if(s.stock[id][size]>0)return s
 const key=id+'/'+size
 const recipients=new Set(s.subscribers[key]??[])
 const orderNumbers:number[]=[]
 const orders=s.orders.map(o=>{
   if(o.status==='ОТПРАВЛЕН')return o
   const pending=o.lines.filter(l=>l.id===id&&l.size===size&&l.isPreorder&&!l.notified)
   if(!pending.length)return o
   orderNumbers.push(o.number)
   recipients.add(o.buyer??'guest')
   return {...o,lines:o.lines.map(l=>pending.includes(l)?{...l,notified:true}:l)}
 })
 const event:RestockEvent={type:'restock',id:eventId,productId:id,size,
   text:productById(id).name+', размер '+size+' уже на руках и готов к отправке!',
   recipients:[...recipients],orderNumbers}
 return {...s,orders,stock:{...s.stock,[id]:{...s.stock[id],[size]:1}},
   subscribers:{...s.subscribers,[key]:[]},waiting:{...s.waiting,[key]:0},
   wishes:s.wishes.filter(v=>v!==key),restockEvents:[...s.restockEvents,event]}
}
