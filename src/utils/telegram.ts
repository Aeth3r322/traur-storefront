interface WebApp {
 ready?():void; expand?():void; openTelegramLink?(url:string):void
 initDataUnsafe?:{user?:{id?:number;username?:string;first_name?:string}}
 HapticFeedback?:{impactOccurred(style:'light'):void}
 BackButton?:{show():void;hide():void;onClick(fn:()=>void):void;offClick(fn:()=>void):void}
 isVersionAtLeast?(version:string):boolean
}
declare global { interface Window {Telegram?:{WebApp?:WebApp}} }
export const telegram=()=>window.Telegram?.WebApp
export function tap(){const t=telegram();if(t?.isVersionAtLeast?.('6.1')!==false) t?.HapticFeedback?.impactOccurred?.('light')}
