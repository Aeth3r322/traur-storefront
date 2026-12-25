import {useState} from 'react'
import type {Product} from '../types'
export function Photo({p,index=0}:{p:Product;index?:number}){
 const url=p.photos[index]
 const [failed,setFailed]=useState('')
 return failed===url?<span className="placeholder">{p.id}</span>:<img src={url} alt={p.name} onError={()=>setFailed(url)}/>
}
