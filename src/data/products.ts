import type { Product } from '../types'
export const products:Product[] = [
 {id:'TR-001',name:'ШТАНЫ ТРАУР',price:6500,photos:['/images/pants.svg','/images/pants-look.svg'],shipping:'ДЕМО: СКЛАД',stock:{S:1,M:0,L:0,XL:0},waiting:{M:2,L:3,XL:1},columns:['Длина','Полупояс','Низ'],measurements:{S:[104,34,25],M:[106,36,26],L:[108,38,27],XL:[110,40,28]}},
 {id:'TR-002',name:'РЕГБИЙКА ТРАУР',price:8500,photos:['/images/rugby.svg'],shipping:'ДЕМО: НЕТ В НАЛИЧИИ',stock:{S:0,M:0,L:0,XL:0},waiting:{S:3,M:4,L:2,XL:1},columns:['Длина','Полугрудь','Рукав'],measurements:{S:[66,54,60],M:[68,56,61],L:[70,58,62],XL:[72,60,63]}},
 {id:'TR-003',name:'ШАПКА ТРАУР',price:2500,preorderEnabled:true,photos:['/images/beanie.svg'],shipping:'ДЕМО: ПРЕДЗАКАЗ',stock:{OS:0},waiting:{},columns:['Высота','Ширина'],measurements:{OS:[24,21]}},
 {id:'TR-004',name:'ШАРФ ТРАУР',price:3200,photos:['/images/scarf.svg'],shipping:'ДЕМО: СКЛАД',stock:{OS:4},waiting:{},columns:['Длина','Ширина','Бахрома'],measurements:{OS:[180,22,6]}}
]
export const productById = (id:string) => products.find(p=>p.id===id)!
export const money = (value:number) => new Intl.NumberFormat('ru-RU').format(value)+' ₽'
export function availability(count:number, preorderEnabled:boolean) {
 if(count>0) return 'В НАЛИЧИИ'
 return preorderEnabled?'ПРЕДЗАКАЗ':'SOLD OUT'
}