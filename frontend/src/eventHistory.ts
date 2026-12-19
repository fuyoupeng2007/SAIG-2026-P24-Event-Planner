import {china,shiftSchedule,start,stamp,validate,channels,styles,containsContact,type Setup} from './eventPlan'

export type Snapshot={
 id:string,eventId:string,savedAt:number,reason:string,plan:Setup,first:boolean,closed:boolean
}
export const historyKey='jiang-an.history.v1'
export const historyError='无法保存历史记录，请检查浏览器存储空间或权限。当前方案未被替换。'
const equals=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const inRange=(x:number,size:number)=>Number.isInteger(x)&&x>=0&&x<size

// Keep a positive list at the storage boundary. No session, ticket, attendance or recap fields.
export function snapshotPlan(value:Setup):Setup{
 const {theme,venue,when,limit,work,reserve,kit,risk,unit,fixed,channel,style}=value
 const plan:Setup={theme,venue,when,limit,work,reserve,kit,risk,unit,fixed,channel,style}
 if(typeof theme!=='string'||typeof venue!=='string'||typeof when!=='string'||
   !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when)||!Number.isFinite(start(plan))||china(start(plan))!==when||
   [work,reserve,kit,risk].some(s=>s!==undefined&&(typeof s!=='string'||s.length>240))||
   (channel!==undefined&&!inRange(channel,channels.length))||(style!==undefined&&!inRange(style,styles.length)))throw Error('活动资料格式有误。')
 if(value.tasks!==undefined){
   plan.tasks=value.tasks.map(({title,role,detail,mins,origin})=>{
     if(![title,role,detail].every(v=>typeof v==='string')||origin!==undefined&&!inRange(origin,5))throw Error('环节格式有误。')
     return {title,role,detail,mins,origin}
   })
 }
 if(value.extraSessions!==undefined){
   if(!Array.isArray(value.extraSessions)||value.extraSessions.length>365)throw Error('时段格式有误。')
   plan.extraSessions=value.extraSessions.map(({when,tasks})=>{
     if(!Array.isArray(tasks))throw Error('时段缺少流程。')
     return {when,tasks:snapshotPlan({theme,venue,when,limit,tasks}).tasks!}
   })
 }
 if(value.messages!==undefined){
   plan.messages={}
   for(const [k,v] of Object.entries(value.messages)){
     if(!inRange(Number(k),channels.length)||String(Number(k))!==k||typeof v!=='string'||v.length>1400)throw Error('宣传文案格式有误。')
     plan.messages[Number(k)]=v
   }
 }
 if(value.posterText!==undefined)plan.posterText={...value.posterText}
 const problem=validate(plan,0,plan)
 if(problem)throw Error(problem)
 // Remove undefined optional keys so edits and reload use the same representation.
 return JSON.parse(JSON.stringify(plan)) as Setup
}
export function upcoming(plan:Setup){
 if(start(plan)>Date.now())return plan
 return shiftSchedule(plan,china(Date.now()+7*86400000).slice(0,10)+plan.when.slice(10))
}
export const sample:Snapshot={id:'example-8',eventId:'example',savedAt:0,first:true,closed:false,reason:'8 人版示例',
 plan:{theme:'江岸红砖拓印工坊',venue:'黎黄陂路街区 · 室内工作坊（拟）',when:'2026-12-25T14:00',limit:8}}

export function readHistory():Snapshot[]{
 const raw=localStorage.getItem(historyKey)
 if(raw===null)return []
 const list:Snapshot[]=JSON.parse(raw)
 if(!Array.isArray(list))throw Error('历史记录格式有误。')
 return list.map(({id,eventId,reason,savedAt,plan,first,closed})=>{
   if(!id||!eventId||![id,eventId,reason].every(v=>typeof v==='string')||!Number.isSafeInteger(savedAt)||
     typeof first!=='boolean'||typeof closed!=='boolean')throw Error('历史记录格式有误。')
   return {id,eventId,savedAt,reason,plan:snapshotPlan(plan),first,closed}
 })
}
function describe(before:Setup,after:Setup){
 const edits:string[]=[]
 if(before.theme!==after.theme)edits.push('主题')
 if(before.when!==after.when)edits.push('时间')
 if(!equals(before.extraSessions,after.extraSessions))edits.push('日程')
 if(before.venue!==after.venue)edits.push('地点')
 if(before.limit!==after.limit)edits.push('名额')
 if(!equals(before.tasks,after.tasks))edits.push('执行流程')
 if(!equals(before.posterText,after.posterText))edits.push('海报文字')
 if(before.style!==after.style)edits.push('海报样式')
 if(before.channel!==after.channel||!equals(before.messages,after.messages))edits.push('宣传文案')
 if(['work','reserve','kit','risk','unit','fixed'].some(k=>before[k as keyof Setup]!==after[k as keyof Setup]))edits.push('筹备单')
 return edits.length?'修改'+edits.join('、'):'调整方案'
}
export function record(list:Snapshot[],eventId:string,config:Setup,closed:boolean,reason?:string):Snapshot[]{
 const plan=snapshotPlan(config)
 const previous=list.find(e=>e.eventId===eventId)
 if(previous&&equals(previous.plan,plan)){
   if(closed&&!previous.closed)return list.map(e=>e.eventId===eventId?{...e,closed:true}:e)
   return list
 }
 const entry:Snapshot={id:crypto.randomUUID(),eventId,savedAt:Date.now(),first:!previous,closed,plan,
   reason:reason||(previous?describe(previous.plan,plan):'首次保存')}
 return [entry,...list]
}

const invalidFile='请选择本工作台导出的策划案 TXT、方案备份 JSON 或本场请求 JSON。'
export function readPlanFile(raw:string):Setup{
 const input=raw.replace(/^\uFEFF/,'').trim().replace(/\r\n?/g,'\n')
 if(containsContact(input))throw Error('检测到联系方式或票号，请先移除。')
 const suffix='\n\n附录 · 多时段方案备份\n'
 if(input.includes(suffix)){
   const data=JSON.parse(input.slice(input.lastIndexOf(suffix)+suffix.length))
   if(data?.format!=='jiang-an.plan.v1')throw Error(invalidFile)
   return snapshotPlan(data.plan)
 }
 if(input.startsWith('{')){
   const data=JSON.parse(input)
   if(data?.format==='jiang-an.plan.v1')return snapshotPlan(data.plan)
   const p=data?.activity
   if(!p||typeof p.body!=='string'||!channels.includes(p.channel)||!styles.includes(p.style))throw Error(invalidFile)
   const channel=channels.indexOf(p.channel)
   return snapshotPlan({...p,channel,style:styles.indexOf(p.style),messages:{[channel]:p.body}})
 }
 // In the previous text export each task is separated by a blank line and its columns by two spaces.
 const parts=input.split('\n\n宣传文案\n\n')
 const [theme,date,venue,goal,reserve,kit,budget,risk,...rows]=parts[0].split('\n\n')
 const time=date?.match(/^(\d{4}\.\d\d\.\d\d)  (\d\d:\d\d) – (\d\d:\d\d)（武汉时间）$/)
 const amount=budget?.match(/^物料每人 (\d+) 元 × (\d+) ＋ 公用耗材 (\d+) 元/)
 if(!time||!amount||!goal?.startsWith('目标 · ')||!rows.length||parts.length!==2)throw Error(invalidFile)
 const next:Setup={theme,venue,when:time[1].replaceAll('.','-')+'T'+time[2],work:goal.slice(5),reserve,kit,risk,
   unit:Number(amount[1]),limit:Number(amount[2]),fixed:Number(amount[3])}
 let elapsed=0
 next.tasks=rows.map(row=>{
   const m=row.match(/^(\d\d:\d\d)–(\d\d:\d\d)  (.+?)  (.+?)  ([\s\S]+)$/)
   if(!m||m[1]!==stamp(next,elapsed))throw Error('无法辨认流程时间，请检查原策划案。')
   const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
   const mins=minute(m[2])-minute(m[1])
   elapsed+=mins
   if(stamp(next,elapsed)!==m[2])throw Error(invalidFile)
   return {title:m[3],role:m[4],detail:m[5],mins}
 })
 if(stamp(next,elapsed)!==time[3])throw Error(invalidFile)
 const copy=parts[1].split('\n')
 if(copy[0]!=='「'+theme+'」'||copy.at(-3)!==date||copy.at(-2)!==venue||!copy.at(-1)?.startsWith('免费 · 限 '+next.limit+' 人'))throw Error(invalidFile)
 next.messages={0:copy.slice(1,-3).join('\n')}
 return snapshotPlan(next)
}
export function planBackup(s:Setup){
 return JSON.stringify({format:'jiang-an.plan.v1',plan:snapshotPlan(s)},null,2)
}
