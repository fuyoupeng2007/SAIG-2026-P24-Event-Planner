import {program,plan,parts,shiftSchedule,channels,styles,validate,titleTime,containsContact,type Setup,type Task} from './eventPlan'
import type {Proposal} from './eventAgent'

export type Message={speaker:'user'|'assistant',text:string}
type Round={question:string,answer:string,suggestions:string,device?:boolean}
export type Conversation={
 id:string,local:boolean,device:boolean,completed:number,rounds:Round[],
 revision:string,volatile:boolean,sessionOnly:boolean
}
export const retainedRounds=20
export const contextRounds=3
export const conversationKey=(id:string)=>'jiang-an.planning.v2.'+id
const legacyKey=(id:string)=>'jiang-an.planning.v1.'+id

function validRound(r:Round){
 return typeof r?.question==='string'&&!!r.question.trim()&&r.question.length<=800&&
   typeof r.answer==='string'&&!!r.answer.trim()&&r.answer.length<=4000&&
   typeof r.suggestions==='string'&&r.suggestions.length<=1540&&
   ![r.question,r.answer,r.suggestions].some(containsContact)
}

function empty(id:string):Conversation{
 return {id,local:false,device:true,completed:0,rounds:[],revision:'',volatile:false,sessionOnly:false}
}
function decode(id:string,raw:string|null):Conversation|undefined{
 if(!raw)return
 try{
   const {revision,completed,rounds,local,device}=JSON.parse(raw)
   if(Number.isSafeInteger(completed)&&completed>=0&&Array.isArray(rounds)&&
      rounds.length===Math.min(completed,retainedRounds)&&rounds.every(validRound)){
     return {...empty(id),completed,local:local===true,device:!local&&device!==false,revision:typeof revision==='string'?revision:'',
       rounds:rounds.map(({question,answer,suggestions,device})=>({question,answer,suggestions,...(device===true?{device:true}:{})}))}
   }
 }catch{}
}
function removeTemporary(id:string){
 try{
   sessionStorage.removeItem(conversationKey(id))
   sessionStorage.removeItem(legacyKey(id))
   return true
 }catch{return false}
}

export function deleteArchivedConversation(id:string):boolean{
 const removed=removeTemporary(id)
 try{localStorage.removeItem(conversationKey(id));return removed}catch{return false}
}

// Archive previews never migrate legacy data or write to either store.
export function loadConversation(id:string):Conversation{
 const key=conversationKey(id)
 let saved=empty(id)
 try{saved=decode(id,localStorage.getItem(key))??saved}
 catch{saved.volatile=true}
 try{
   const backup=decode(id,sessionStorage.getItem(key))
   // A fallback belongs to one version. A clear in another tab supersedes it.
   if(backup&&backup.revision===saved.revision)return {...backup,volatile:true,sessionOnly:true}
 }catch{}
 return saved
}

export function createConversation(id:string):Conversation{
 const chat=loadConversation(id)
 if(chat.sessionOnly||chat.volatile)return chat
 try{
   // Only the active event may claim a v1 tab record. An empty v2 record wins.
   if(localStorage.getItem(conversationKey(id))===null){
     const old=decode(id,sessionStorage.getItem(legacyKey(id)))
     if(old){
       old.revision=''
       saveConversation(old)
       return old
     }
   }
   removeTemporary(id)
 }catch{}
 return chat
}

// A background tab must not overwrite a newer answer or revive cleared rounds.
export function refreshConversation(chat:Conversation):boolean{
 const latest=loadConversation(chat.id)
 if(latest.revision===chat.revision||latest.volatile&&!latest.sessionOnly)return false
 if(!latest.volatile)removeTemporary(chat.id)
 Object.assign(chat,latest)
 return true
}

export function saveConversation(chat:Conversation):boolean{
 if(refreshConversation(chat))return false
 const {id,completed,local,rounds}=chat
 if(!rounds.every(validRound))throw Error('对话包含无效内容或联系方式，未保存。')
 const key=conversationKey(id)
 const data={local,device:chat.device,completed,rounds:rounds.slice(-retainedRounds).map(
   ({question,answer,suggestions,device})=>({question,answer,suggestions,...(device===true?{device:true}:{})})
 )}
 const revision=crypto.randomUUID()
 try{
   localStorage.setItem(key,JSON.stringify({...data,revision}))
   chat.revision=revision
   chat.volatile=false
   chat.sessionOnly=false
   removeTemporary(id)
 }catch{
   chat.volatile=true
   chat.sessionOnly=false
   try{
     sessionStorage.setItem(key,JSON.stringify({...data,revision:chat.revision}))
     chat.sessionOnly=true
     sessionStorage.removeItem(legacyKey(id))
   }catch{}
 }
 return true
}

export function clearConversation(id:string):boolean{
 const saved=loadConversation(id)
 saved.completed=0
 saved.rounds=[]
 // Keep an empty record so other tabs discard stale v1 data on next load.
 return saveConversation(saved)&&!saved.volatile
}

// The browser retains 20 rounds per activity. Only the latest three pairs leave this page.
export function recentHistory(chat:Conversation):Message[]{
 return chat.rounds.filter(r=>!r.device).slice(-contextRounds).flatMap(({question,answer,suggestions})=>[
   {speaker:'user',text:question},
   {speaker:'assistant',text:'先前建议（是否应用以当前方案为准）：'+[answer,suggestions].filter(Boolean).join('\n').slice(0,1540)}
 ])
}


type Output={model:string,effort:string,answer:string,changes:Array<{field:string,value:string}>,tasks:Task[]}
const textFields=['theme','venue','when','work','reserve','kit','risk'] as const
const numbers=['unit','fixed','limit'] as const
const captions:Record<string,string>={theme:'主题',venue:'地点',when:'时间',limit:'名额',unit:'人均材料费',fixed:'公用费用',work:'目标',reserve:'筹备',kit:'物料',risk:'预案',channel:'宣传渠道',style:'海报'}
export function publicPlan(s:Setup){
 const p=plan(s)
 return {theme:s.theme,venue:s.venue,when:s.when,limit:s.limit,unit:s.unit??12,fixed:s.fixed??60,
  work:p.work,reserve:p.reserve,kit:p.kit,risk:p.risk,body:p.body,
  style:styles[s.style??0],channel:channels[s.channel??0],
  ...(s.extraSessions?.length?{extraSessions:parts(s).slice(1).map(x=>({when:x.when,tasks:program(x).map(({title,role,detail,mins})=>({title,role,detail,mins}))}))}:{}),
  tasks:program(s).map(({title,role,detail,mins})=>({title,role,detail,mins}))}
}

export async function generate(s:Setup,question:string,history:Message[],count:number,signal:AbortSignal){
 if(containsContact(question))throw Error('请先移除联系方式和票号，未向模型发送。')
 const body=JSON.stringify({activity:publicPlan(s),history:history.slice(-2*contextRounds),question})
 if(containsContact(body))throw Error('请先移除联系方式和票号，未向模型发送。')
 const response=await fetch('/event-assistant',{method:'POST',body,signal,headers:{'Content-Type':'application/json','X-Activity-Request':'interactive'}})
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error('请通过 127.0.0.1:3005 的本机工作台访问 Codex 服务。')
 const result:Output&{error?:string}=await response.json()
 if(!response.ok)throw Error(result.error||'暂时无法连接 Codex。')
 if(result.model!=='gpt-6.3-astra'||result.effort!=='high')throw Error('模型配置不符，已停止。')
 const next={...s}
 const changes:string[]=[]
 let bodyText:string|undefined
 let publicity=false
 for(const {field,value} of result.changes){
   const text=textFields.find(k=>k===field)
   const numeric=numbers.find(k=>k===field)
   if(text){
     if(!value.trim()||value.length>240||field==='when'&&!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))throw Error('建议中的字段不符合活动格式，请换一种说法。')
     next[text]=value.trim()
   }else if(numeric)next[numeric]=Number(value)
   else if(field==='body'){
     if(!value.trim()||value.length>1400)throw Error('文案长度不合适，请要求模型精简。')
     bodyText=value.trim();publicity=true;continue
   }else if(field==='style'&&styles.includes(value)){next.style=styles.indexOf(value);publicity=true}
   else if(field==='channel'&&channels.includes(value)){next.channel=channels.indexOf(value);publicity=true}
   else throw Error('建议中包含不支持的字段，请调整要求。')
   changes.push(captions[field]+' → '+value)
 }
 if(bodyText)next.messages={...next.messages,[next.channel??0]:bodyText}
 if(result.tasks.length){
   const prev=program(s)
   next.tasks=result.tasks.map(({title,role,detail,mins})=>{
     const original=prev.find(t=>t.title===title&&t.detail===detail)
     return {title,role,detail,mins,origin:original?.origin}
   })
 }
 if(next.when!==s.when&&s.extraSessions?.length){
   next.extraSessions=shiftSchedule(s,next.when).extraSessions
   changes.push('其余时段同步平移')
 }
 const problem=validate(next,count,s)
 if(problem)throw Error(problem)
 if(result.tasks.length){
  changes.push((s.extraSessions?.length?'首段新流程 · ':'新流程 · ')+titleTime(next))
  for(const t of plan(next).tasks)changes.push(t.time+' '+t.title+' · '+t.role+'\n'+t.detail)
 }
 if(next.limit!==s.limit||next.unit!==s.unit||next.fixed!==s.fixed)changes.push(plan(next).budget)
 const round:Round={question,answer:result.answer,suggestions:[bodyText,...changes].filter(Boolean).join('\n').slice(0,1540)}
 if(!validRound(round))throw Error('答复无效或疑似包含联系方式、票号，未记录本轮。')
 const proposal:Proposal={next,changes,publicity}
 return {proposal,round}
}
