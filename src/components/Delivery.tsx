import type {Address} from '../types'
export function Delivery({address,change}:{address:Address;change:(v:Address)=>void}){
 const fields=[['name','ФИО','name'],['phone','Телефон','tel'],['city','Город','address-level2'],['point','Адрес или код ПВЗ','street-address']] as const
 return <fieldset><legend>Доставка</legend><div className="choices">{['СДЭК','ЯНДЕКС','ПОЧТА'].map(m=><button type="button" aria-pressed={m===address.method} key={m} onClick={()=>change({...address,method:m})}>{m}</button>)}</div>{fields.map(([k,label,ac])=><label key={k}>{k==='point'&&address.method==='ПОЧТА'?'Адрес и индекс':label}<input required maxLength={180} inputMode={k==='phone'?'tel':undefined} pattern={k==='phone'?'(?=(?:\\D*\\d){7,15}\\D*$)[+0-9 \\(\\)\\-]+':'.*\\S.*'} type={k==='phone'?'tel':'text'} autoComplete={ac} value={address[k]} onChange={e=>change({...address,[k]:e.target.value})}/></label>)}</fieldset>
}
