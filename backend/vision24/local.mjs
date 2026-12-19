import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'

const loop='127.0.0.1:3005'
const sensitive=/JA[-–—]?[A-F0-9]{6}|JA24:|1[3-9]\d{9}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i
const line=(s,n)=>typeof s==='string'&&s.length<=n&&!sensitive.test(s.normalize('NFKC').replace(/\s/g,''))&&!/[<>]/.test(s)
const fields=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k))
function valid(v){
 if(v?.kind==='photos')return fields(v,['kind','photos'])&&Array.isArray(v.photos)&&v.photos.length>=1&&v.photos.length<=12&&v.photos.every(x=>typeof x==='string'&&x.length<=1600000&&/^\/9j\/[A-Za-z0-9+/]+=*$/.test(x))
 if(v?.kind==='plan')return fields(v,['kind','brief','topic','theme','limit','days','minutes'])&&line(v.brief,480)&&!!v.brief.trim()&&line(v.topic,32)&&line(v.theme,20)&&
  [v.limit,v.days,v.minutes].every(n=>Number.isInteger(n)&&n>=1&&n<=1440)
 if(v?.kind==='advice')return fields(v,['kind','theme','goal','venue','brief','flow','facts','recent','target'])&&
   line(v.theme,20)&&line(v.goal,240)&&line(v.venue,32)&&line(v.brief,480)&&!!v.brief.trim()&&line(v.flow,620)&&line(v.facts,250)&&
   ['建议','宣传文案','应急预案','物料清单','活动目标','筹备安排'].includes(v.target)&&Array.isArray(v.recent)&&v.recent.length<=3&&v.recent.every(x=>line(x,230))
 if(v?.kind==='recap')return fields(v,['kind','theme','goal','notes','photos','total','arrivals','works'])&&line(v.theme,20)&&line(v.goal,240)&&line(v.notes,360)&&Array.isArray(v.photos)&&v.photos.length<=12&&v.photos.every(x=>line(x,200))&&
   [v.total,v.arrivals,v.works].every(n=>Number.isInteger(n)&&n>=0&&n<=999)&&v.arrivals<=v.total
 return false
}
// Only the host workstation can start inference. The subprocess has no tools or network clients.
export function localStudio(root){
 const base=fileURLToPath(root)
 const temp=resolve(base,'work','local24')
 const dir=resolve(base,'backend','vision24')
 let busy=false
 function install(server){
   server.middlewares.use('/event-local',async(req,res)=>{
     function respond(status,data){
       if(res.destroyed||res.writableEnded)return
       res.writeHead(status,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
       res.end(JSON.stringify(data))
     }
     const error=(status,message)=>respond(status,{error:message})
     const h=req.headers
     if(req.method!=='POST'||req.url!=='/'||h.host!==loop||h.origin!=='http://'+loop||h['sec-fetch-site']!=='same-origin'||
       req.socket.remoteAddress!=='127.0.0.1'||h['x-activity-request']!=='interactive'||!/^application\/json(?:;.*)?$/i.test(h['content-type']||''))
       return error(403,'请使用本机活动工作台。')
     let input
     try{
       let raw=''
       req.setEncoding('utf8')
       for await(const chunk of req.iterator({destroyOnReturn:false})){
         raw+=chunk
         if(raw.length>19600000){req.resume();return error(413,'本次图片过多，请分批选择。')}
       }
       input=JSON.parse(raw)
       if(!valid(input))throw Error()
     }catch{return error(400,'请检查输入内容，移除联系方式、票号和特殊标记。')}
     if(busy)return error(429,'本机正在完成另一项创作，请稍候再试。')
     if(res.destroyed)return
     busy=true
     try{
       mkdirSync(temp,{recursive:true})
       const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,USERPROFILE:process.env.USERPROFILE,
         LOCALAPPDATA:process.env.LOCALAPPDATA,APPDATA:process.env.APPDATA,TEMP:temp,TMP:temp,PYTHONUTF8:'1',OMP_NUM_THREADS:'4',OPENBLAS_NUM_THREADS:'1',
         HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HOME:temp,TOKENIZERS_PARALLELISM:'false'}
       const proc=spawn('python.exe',['-B','run.py'],{cwd:dir,env,windowsHide:true,stdio:['pipe','pipe','ignore']})
       const stop=()=>{if(proc.exitCode===null)proc.kill()}
       const timer=setTimeout(stop,120000)
       res.once('close',stop)
       let output=''
       proc.stdout.setEncoding('utf8')
       proc.stdout.on('data',part=>{output+=part;if(output.length>60000)stop()})
       proc.stdin.on('error',()=>{})
       try{
         const done=new Promise((ok,fail)=>{proc.once('error',fail);proc.once('close',ok)})
         proc.stdin.end(JSON.stringify(input))
         if(await done!==0)throw Error()
         const value=JSON.parse(output)
         if(!value.ok||value.kind!==input.kind)throw Error()
         respond(200,value)
       }finally{clearTimeout(timer);res.off('close',stop)}
     }catch{error(503,input.kind==='photos'?'本机图片识别未完成。请检查照片格式或重新选择。':'本机写作模型未完成，请重试。已保留可编辑的草稿。')}
     finally{busy=false}
   })
 }
 return {name:'jiang-an-offline-studio',configureServer:install,configurePreviewServer:install}
}
