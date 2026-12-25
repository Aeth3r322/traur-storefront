export type Stock = Record<string,number>
export interface Product {
 id:string; name:string; price:number; photos:string[]; shipping:string; stock:Stock; waiting:Stock; columns:string[]; measurements:Record<string,number[]>; preorderEnabled?:boolean
}
export interface Line { id:string; size:string; qty:number; unitPrice?:number; isPreorder?:boolean; notified?:boolean }
export interface Address { method:string; name:string; phone:string; city:string; point:string }
export interface Order { buyer?:string; number:number; lines:Line[]; address:Address; status:string; track:string }
export interface Store { preorderEnabled:Record<string,boolean>; waiting:Record<string,number>; subscribers:Record<string,string[]>; restockEvents:RestockEvent[]; stock:Record<string,Stock>; cart:Line[]; wishes:string[]; address:Address; orders:Order[] }

export interface RestockEvent { type:'restock'; id:string; productId:string; size:string; text:string; recipients:string[]; orderNumbers:number[] }
