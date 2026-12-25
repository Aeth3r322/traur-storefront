import {defineConfig} from 'vite'
import {mkdirSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {createOrders} from './server/orders.mjs'
export default defineConfig(({command,isPreview})=>{
 const enabled=command==='serve'&&!isPreview&&process.env.TRAUR_LOCAL_ORDERS==='1'
 return {
 define:{__TRAUR_LOCAL_ORDERS__:JSON.stringify(enabled)},
 server:{host:'127.0.0.1',strictPort:true},
 plugins:[{
  name:'traur-local-orders',
  configResolved(config){
   if(enabled&&config.server.host!=='127.0.0.1')throw Error('TRAUR_LOCAL_ORDERS допускается только на 127.0.0.1.')
  },
  configureServer(server){
   if(!enabled)return
   const file=resolve(process.env.TRAUR_ORDER_DB||'.local-data/orders.sqlite')
   let orders
   try{
    mkdirSync(dirname(file),{recursive:true})
    orders=createOrders(file)
    server.httpServer?.once('close',()=>orders.close())
   }catch{
    server.config.logger.error('Локальная база заказов недоступна; API отвечает 503. Проверьте базу и перезапустите локальный сервер.')
   }
   server.middlewares.use('/api/orders',async(req,res)=>{
    const send=(code,data,retry=false)=>{
     res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...(retry?{'Retry-After':'3'}:{})})
     res.end(JSON.stringify(data))
    }
    if(req.socket.remoteAddress!=='127.0.0.1'||!/^127\.0\.0\.1(?::\d{1,5})?$/.test(req.headers.host??''))return send(403,{error:'API доступен только на локальном адресе.'})
    if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return send(403,{error:'Запрос с другого сайта запрещён.'})
    if(req.url!=='/'&&req.url!=='')return send(404,{error:'Маршрут не найден.'})
    if(!orders)return send(503,{error:'Локальная база недоступна. Проверьте состояние хранилища.'})
    try{
     if(req.method==='GET')return send(200,{stock:orders.snapshot()})
    if(req.method!=='POST')return send(405,{error:'Метод не поддерживается.'})
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'Ожидался JSON.'})
     const chunks=[];let length=0
     if(Number(req.headers['content-length'])>16384){req.resume();return send(413,{error:'Заказ слишком большой.'})}
     for await(const chunk of req.iterator({destroyOnReturn:false})){
      length+=chunk.length
      if(length>16384){req.resume();return send(413,{error:'Заказ слишком большой.'})}
      chunks.push(chunk)
     }
     let data
     try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return send(400,{error:'Некорректный JSON.'})}
     send(200,orders.save(data))
    }catch(error){
     if((error.errcode&255)===5)return send(503,{error:'Хранилище занято. Повторите подтверждение через несколько секунд.'},true)
     if(error.code==='ERR_SQLITE_ERROR')return send(503,{error:'Локальная база недоступна. Сохранение остановлено.'})
     send(error.statusCode??500,{error:error.statusCode?error.message:'Не удалось сохранить заказ. Повторите попытку.'})
    }
   })
  }
 }]
 }
})
