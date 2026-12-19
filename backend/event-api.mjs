import {calendarSessions} from '../shared/eventCalendar.mjs'
import {timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const prefix='/api/v1/events'
const host='127.0.0.1:3005'
const origin='http://'+host
const model='gpt-6.3-astra'
const text=maxLength=>({type:'string',minLength:1,maxLength,pattern:'\\S'})
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum})
const choices=(...values)=>({type:'string',enum:values})
const list=(items,maxItems)=>({type:'array',items,maxItems})
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const task=object({title:text(24),role:text(16),detail:text(240),mins:integer(1,1440)})
const when={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$',description:'武汉时间，每个时段 1–1440 分钟，允许跨午夜。'}
const extraSessions={
  ...list(object({when,tasks:{...list(task,24),minItems:1}}),365),
  description:'不含首段。提供后续时段时，必须同时填写首段 when 和非空 tasks。所有时段按时间排序，不能重叠。'
}
const activity=object({
  theme:text(20),venue:text(32),
  when,extraSessions,
  limit:integer(1,40),unit:integer(0,99999),fixed:integer(0,99999),
  work:text(240),reserve:text(240),kit:text(240),risk:text(240),body:text(1400),
  channel:choices('社群通知','朋友圈','小红书','公众号'),
  style:choices('街巷日落','江上夜航','青竹月窗','拼贴派对','红砖画报'),tasks:list(task,24)
},['theme'])
const inputSchema=object({
  question:text(800),activity,
  history:list(object({speaker:choices('user','assistant'),text:text(1600)}),6)
},['question','activity'])
const info={model:choices(model),effort:choices('high')}
const keys=Object.keys(activity.properties).filter(k=>k!=='tasks'&&k!=='extraSessions')
const outputSchema=object({...info,answer:text(4000),changes:list(object({field:choices(...keys),value:text(1400)}),keys.length),tasks:list(task,24)})
const statusSchema=object({...info,ok:{type:'boolean'},version:choices('1'),busy:{type:'boolean'},tokenConfigured:{type:'boolean'}})
const json=(schema,example)=>({'application/json':{schema,example}})
const response=(description,schema)=>({description,content:json(schema)})
const error=message=>response(message,object({error:{type:'string'}}))
const example={question:'给我两个破冰创意',activity:{theme:'江岸街区走读'}}
const spec={
  openapi:'3.1.0',info:{title:'江岸放映室 · 单场活动策划助手',version:'1.0.0'},
  servers:[{url:origin}],components:{securitySchemes:{localToken:{type:'http',scheme:'bearer'}}},
  paths:{
    [prefix+'/health']:{get:{operationId:'health',responses:{200:response('本机路由状态，不检查模型额度',statusSchema),403:error('仅限本机')}}},
    [prefix+'/openapi.json']:{get:{operationId:'openapi',responses:{200:response('接口定义',{type:'object'}),403:error('仅限本机')}}},
    [prefix+'/assistant']:{post:{
      operationId:'suggestEvent',security:[{localToken:[]}],
      description:'仅供无 Origin 的本机程序调用。不得传入票夹或个人资料。只返回建议，changes 的值均为字符串，非空 tasks 只替换首段的完整流程。when 改动时调用方须将所有时段平移相同时间。模型仅接收后续时段的排期概要。',
      requestBody:{required:true,content:json(inputSchema,example)},
      responses:{
        200:response('策划建议',outputSchema),400:error('输入不合规'),401:error('令牌无效'),
        403:error('来源受限'),405:error('方法错误'),413:error('正文过长'),415:error('需要 JSON'),
        429:error('正在生成'),503:error('令牌未配置或模型不可用')
      }
    }}
  }
}

// Only the small set of schema keywords above is used by this API.
function validate(data,schema){
  const fail=()=>{throw Error('字段不合规')}
  if(schema.type==='object'){
    if(!data||typeof data!=='object'||Array.isArray(data))fail()
    for(const key of schema.required)if(!Object.hasOwn(data,key))fail()
    for(const [key,value] of Object.entries(data)){
      if(!Object.hasOwn(schema.properties,key))fail()
      validate(value,schema.properties[key])
    }
  }else if(schema.type==='array'){
    if(!Array.isArray(data)||data.length>schema.maxItems||data.length<schema.minItems)fail()
    for(const item of data)validate(item,schema.items)
  }else if(schema.type==='integer'){
    if(!Number.isInteger(data)||data<schema.minimum||data>schema.maximum)fail()
  }else if(schema.type==='string'){
    if(typeof data!=='string'||data.length>schema.maxLength||data.length<schema.minLength||
      (schema.pattern&&!new RegExp(schema.pattern).test(data))||(schema.enum&&!schema.enum.includes(data)))fail()
    const compact=data.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')
    if(/票夹|票號|(?:票号|姓名|住址|手机号|联系人|微信|电话|邮箱|QQ)[:=]|身份证|护照号|微信号|JA[-–—]?[A-F0-9]{6}|1[3-9]\d{9}|\d{15}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[a-f0-9]{64}/i.test(compact.replace(/[-()]/g,'')))fail()
  }
}

const duration=tasks=>tasks.reduce((sum,t)=>sum+t.mins,0)
const localTime=when=>Date.parse(when+':00Z') // fixed offset cancels in differences
function checkSchedule({when,tasks=[],extraSessions=[]},originalWhen=when){
  if(extraSessions.length&&(!when||!tasks.length))throw Error('请提供首段开始时间和流程。')
  const delta=when?localTime(when)-localTime(originalWhen):0
  const later=extraSessions.map(slot=>{
    const next=delta?new Date(localTime(slot.when)+delta).toISOString().slice(0,16):slot.when
    return {when:next,minutes:duration(slot.tasks)}
  })
  // Legacy single-session calls may supply just a theme, a start or a process.
  calendarSessions({when:when??'2000-01-01T00:00',minutes:tasks.length?duration(tasks):1,extraSessions:later})
}

// Preserve every start/duration pair. Only send titles when they fit, never later roles or detailed notes.
export function scheduleSummary(data){
  if(data.extraSessions===undefined)return
  validate(data.extraSessions,extraSessions)
  checkSchedule(data)
  let budget=6000
  return data.extraSessions.map(({when,tasks})=>{
    const brief={when,minutes:duration(tasks)}
    const titles=tasks.map(({title,mins})=>({title,mins}))
    const size=JSON.stringify(titles).length+10
    if(size<=budget){brief.tasks=titles;budget-=size}
    return brief
  })
}

export function apiInput(data){
  validate(data,inputSchema)
  checkSchedule(data.activity)
  return {...data,history:data.history??[],activity:{tasks:[],...data.activity}}
}

export function apiOutput(data,current){
  validate(data,outputSchema)
  const next={...current}
  const seen=new Set()
  for(const {field,value} of data.changes){
    if(seen.has(field))throw Error('字段重复')
    seen.add(field)
    const rule=activity.properties[field]
    next[field]=rule.type==='integer'&&/^\d+$/.test(value)?Number(value):value
    validate(next[field],rule)
  }
  if(data.tasks.length)next.tasks=data.tasks
  checkSchedule(next,current.when)
  return data
}

function readToken(root){
  const base=typeof root==='string'?root:fileURLToPath(root)
  try{
    const value=readFileSync(resolve(base,'work/event-api/.env.assistant.local'),'utf8').trim()
    if(/^[a-f0-9]{64}$/.test(value))return value
  }catch{ /* Fail closed when the token cannot be read. */ }
}

// Return true only for an authorized POST. Handle every other route here, before Vite's /api proxy.
export function apiRequest(req,res,root,busy,respond){
  const {headers:h,method,url}=req
  const post=url==='/assistant'
  if(h.host!==host||req.socket.remoteAddress!=='127.0.0.1'||
    (h.origin!==undefined&&(post||h.origin!==origin))||
    (h['sec-fetch-site']!==undefined&&(post||!['same-origin','none'].includes(h['sec-fetch-site'])))){
    return respond(403,{error:'仅限本机程序访问。'})
  }
  if(!post&&url!=='/health'&&url!=='/openapi.json')return respond(404,{error:'接口不存在。'})
  if(method!==(post?'POST':'GET')){
    res.setHeader('Allow',post?'POST':'GET')
    return respond(405,{error:'请求方法不支持。'})
  }
  if(url==='/openapi.json')return respond(200,spec)
  const token=readToken(root)
  if(url==='/health')return respond(200,{ok:true,version:'1',model,effort:'high',busy,tokenConfigured:!!token})
  if(!token)return respond(503,{error:'本机令牌未配置。'})
  const bearer=/^Bearer ([a-f0-9]{64})$/i.exec(h.authorization??'')
  if(!bearer||!timingSafeEqual(Buffer.from(token),Buffer.from(bearer[1]))){
    res.setHeader('WWW-Authenticate','Bearer')
    return respond(401,{error:'需要有效的本机令牌。'})
  }
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']??'')||h['content-encoding']){
    return respond(415,{error:'请使用 UTF-8 JSON。'})
  }
  return true
}
