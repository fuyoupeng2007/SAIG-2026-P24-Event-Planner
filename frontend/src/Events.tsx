import {BriefStudio} from './BriefStudio'
import {PhotoDemo,WorkBoard,exhibitText,type Exhibit} from './WorkBoard'
import {CheckinScanner,TicketQR} from './EventQR'
import {sealContact,openContact,sealValue,openValue,validEmail,type SealedContact,type SealedValue} from './eventContact'
import {TicketDraft,ChangeReminder} from './TicketActions'
import {ScheduleEditor,scheduleProblem,type SlotTime} from './ScheduleEditor'
import {RegistrationGuide} from './RegistrationGuide'
import './event-days.css'
import {ReminderTools,submitQQ,type Mailbox} from './ReminderTools'
import {createConversation,deleteArchivedConversation,loadConversation} from './eventCloud'
import {HistoryDialog} from './ActivityHistory'
import {historyKey,historyError,readHistory,record,sample,upcoming,readPlanFile,planBackup,type Snapshot} from './eventHistory'
import {History,RotateCcw,FileUp} from 'lucide-react'
import './history-controls.css'
import {ActivityApi} from './ActivityApi'
import {Assistant} from './PlanningAssistant'
import {useState,useEffect,useRef,useMemo} from 'react'
import {ArrowUpRight,CalendarDays,MapPin,Check,Download,Plus,Bell,Users,Layers,Printer,Braces} from 'lucide-react'
import {ThemeToggle} from './ThemeToggle'
import {DemoGuide} from './DemoGuide'
import {CloudEventsPanel, createQuickDemoRegistration} from './DbPanels'
import './events.css'
import './theme.css'

import {initial,start,plan,china,dateText,slotTimes,parts,retime,timeSpan,replacePart,duration,validate,marks,containsContact,type Setup} from './eventPlan'
import {Flow,Promo,EditorDialog,type Editor} from './EventTools'
import {Pencil,Undo2} from 'lucide-react'
import './studio.css'

type MailJob={requestId:string,attachQR?:boolean,proof?:SealedValue,status:'queued'|'sending'|'accepted'|'unknown',started?:number}
type TicketData={token?:string,confirmation?:'sending'|'accepted'|'unknown',contact?:SealedContact,slot?:number,lead?:number,absolute?:number,mail?:MailJob,code:string,arrived:boolean,due:number,sent:boolean,demo?:boolean}
type Summary={total:number,arrivals:number,sent:number,works:number,notes:string}
type Session=Setup & {id:string,tickets:TicketData[],summary?:Summary,exhibit?:Exhibit,previousRecap?:{text:string,images:{thumb:string,subject:string}[]}}
const KEY='jiang-an.single-event.v1'
function fresh(s:Setup):Session{return {...s,id:crypto.randomUUID(),tickets:[]}}
function settings({id,tickets,summary,exhibit,previousRecap,...config}:Session):Setup{return config}
function download(name:string,data:Blob|string,type='text/plain;charset=utf-8'){
 const url=URL.createObjectURL(typeof data==='string'?new Blob([data],{type}):data)
 const a=document.createElement('a');a.href=url;a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function load(){
 try{const data=localStorage.getItem(KEY);if(data)return JSON.parse(data) as Session}catch{}
 return fresh(initial)
}
function recap(s:Session,includeCaptions=true){
 const r=s.summary!
 return [s.theme+' · 活动小结',dateText(s),s.venue,
 '报名 '+r.total+' 人  /  到场 '+r.arrivals+' 人  /  到场率 '+(r.total?Math.round(r.arrivals*100/r.total)+'%':'—'),
 '已触发提醒 '+r.sent+' 张  /  展示作品 '+r.works+' 份',
 '活动目标 · '+plan(s).work,'现场观察 · '+r.notes,
 ...exhibitText(s.exhibit,includeCaptions),
 ...(s.exhibit?.report?[]:['下次建议 · '+(r.total===0?'提前测试报名渠道。':r.arrivals<r.total?'活动前增加一次集合点提示，预留签到缓冲。':'保持当前分组方式，为作品交流多留五分钟。')]),
 '已清除报名邮箱和票号，仅留本场汇总。'].join('\n\n')
}
export default function Events(){
 const [sampleView,previewSample]=useState(location.hash==='#photos')
 const [revision,revise]=useState<{id:string,original?:Exhibit,draft:Exhibit}>()
 const [writing,setWriting]=useState(false)
 const [s,set]=useState<Session>(load)
 const saved=useRef(JSON.stringify(s))
 const [selected,choose]=useState(0)
 const [draftTimes,setTimes]=useState<SlotTime[]>([{when:initial.when,minutes:90}])
 const [creating,setCreating]=useState(false)
 const [scheduling,schedule]=useState(location.hash==='#schedule')
 const [linkCode,link]=useState(location.hash.startsWith('#code=')?location.hash:'')
 const [tab,go]=useState(linkCode||['#reminders','#mail'].includes(location.hash)?2:['#recap','#photos'].includes(location.hash)?3:0)
 const [draftTicket,prepare]=useState('')
 const [moveTicket,adjust]=useState('')
 const registering=useRef(false)
 const confirmations=useRef(new Map<string,AbortController>())
 const [mailbox,setMailbox]=useState<Mailbox>({configured:false})
 const inflight=useRef(new Map<string,AbortController>())
 const [error,warn]=useState('')
 const [reminder,notify]=useState('')
 const [saveError,setSaveError]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null)
 const end=useRef<HTMLDialogElement>(null)
 const [apiVisible,showApi]=useState(location.hash==='#api')
 const [entries,setEntries]=useState<Snapshot[]>([])
 const [archiveError,setArchiveError]=useState('')
 const [view,showHistory]=useState<'plans'|'chat'|'reset'|undefined>(historyView)
 const [importId,selectImport]=useState('')
 const [fileError,fileWarning]=useState('')
 const [dbRefresh,setDbRefresh]=useState(0)
 function historyView(){
   if(location.hash==='#history')return 'plans' as const
   if(location.hash==='#reset')return 'reset' as const
   if(location.hash==='#conversations')return 'chat' as const
 }
 useEffect(()=>{
   function hash(){
     link(location.hash.startsWith('#code=')?location.hash:'')
     if(location.hash.startsWith('#code=')||['#reminders','#mail'].includes(location.hash))go(2)
     previewSample(location.hash==='#photos')
     if(['#recap','#photos'].includes(location.hash))go(3)
     if(location.hash==='#voice')go(0)
     schedule(location.hash==='#schedule')
     showApi(location.hash==='#api')
     selectImport('');fileWarning('');showHistory(historyView())
   }
   window.addEventListener('hashchange',hash)
   return ()=>window.removeEventListener('hashchange',hash)
 },[])
 function closeApi(){
   showApi(false)
   if(location.hash==='#api')history.replaceState(null,'',location.pathname+location.search)
 }
 function closeHistory(){
   showHistory(undefined);selectImport('');fileWarning('')
   if(historyView())history.replaceState(null,'',location.pathname+location.search)
 }
 const chat=useMemo(()=>createConversation(s.id),[s.id])
 const active=entries.find(e=>e.eventId===s.id)
 const config=settings(s)
 const version=s.id+JSON.stringify(config)
 // After close, only the first confirmed registration commits a new session.
 const followOn=useMemo(()=>s.summary?fresh(upcoming(settings(s))):undefined,[s.id,!!s.summary])
 const registration=followOn??s
 const regPlan=followOn?settings(followOn):config
 const regSlots=slotTimes(regPlan)
 const regCount=registration.tickets.length
 const nextRound=tab===2&&!!followOn&&!linkCode
 const slots=slotTimes(config),rows=parts(config),index=rows[selected]?selected:0
 const editing=rows[index]
 const draft=s.tickets.find(t=>t.code===draftTicket)
 const moving=s.tickets.find(t=>t.code===moveTicket&&!t.sent)
 function moveReminder(slot:number,minutes:number){
   if(!moving||!rows[slot]||!Number.isInteger(minutes)||minutes<0||minutes>525600)return '请核对时段和提前量。'
   const due=start(rows[slot])-minutes*60000
   if(due<=Date.now())return '提醒时间已过，请减少提前量或选另一时段。'
   if(moving.mail?.status==='sending')return '请等待本次提交结果。'
   set({...s,tickets:s.tickets.map(t=>t===moving?{...t,slot,lead:minutes,due,absolute:undefined,demo:false}:t)})
   notify('已更新本张票的提醒时间。')
   return ''
 }
 function checkIn(code:string){
   if(s.summary||!s.tickets.some(t=>t.code===code&&!t.arrived))return
   try{if(localStorage.getItem(KEY)!==saved.current){notify('票夹已更新，请重新核验。');return}}catch{return}

   set(prev=>({...prev,tickets:prev.tickets.map(a=>a.code===code?{...a,arrived:true}:a)}))
 }
 function applyPart(next:Setup){return apply(replacePart(config,index,next))}
 function closeSchedule(){
   schedule(false)
   if(location.hash==='#schedule')history.replaceState(null,'',location.pathname+location.search)
 }
 useEffect(()=>{choose(0);setCreating(false);prepare('');adjust('')},[s.id])
 // Save only committed plan changes. Check-in, reminder updates and registration never create versions.
 function persistPlan(next:Session,reason?:string){
   try{
     const raw=localStorage.getItem(KEY)
     if(raw!==null&&raw!==saved.current&&raw!==JSON.stringify(s))return '本场已在其他标签页更新，请核对后重试。'
     const rows=readHistory()
     const current=record(rows,s.id,settings(s),!!s.summary)
     const updated=record(current,next.id,settings(next),!!next.summary,reason)
     const encoded=JSON.stringify(next)
     const previous=localStorage.getItem(historyKey)
     if(updated!==rows)localStorage.setItem(historyKey,JSON.stringify(updated))
     try{localStorage.setItem(KEY,encoded)}
     catch(error){
       if(updated!==rows){
         if(previous===null)localStorage.removeItem(historyKey)
         else localStorage.setItem(historyKey,previous)
       }
       throw error
     }
     saved.current=encoded
     setEntries(updated);setArchiveError('');set(next)
     return ''
   }catch{
     setArchiveError(historyError)
     return historyError
   }
 }
 function replacePlan(next:Setup,reason:string){
   const problem=validate(next,0)||persistPlan(fresh(next),reason)
   if(problem)return problem
   remember(undefined);openEditor(undefined);notify('');go(0)
   return ''
 }
 function restore(item:Snapshot|null,asNew:boolean){
   if(item&&item.id!==sample.id){
     try{
       const source=readHistory().find(v=>v.id===item.id)
       if(!source||source.eventId!==item.eventId)return '所选历史记录已变更，请重新选择。'
     }catch{return historyError}
   }
   let failure=''
   if(asNew){
     const next=item?upcoming(item.plan):{...initial,when:china(Date.now()+7*86400000).slice(0,10)+'T14:00'}
     failure=replacePlan(next,!item?'重置为示例活动':item===sample?'8 人示例':'从历史方案新建')
     if(!failure)notify('已新建「'+next.theme+'」。上一场的方案可在历史记录中查看。')
   }else{
     if(!item||item.eventId!==s.id||s.summary)return '只能在未结场的原活动中恢复。'
     if(start(item.plan)<=Date.now())return '原定时间已过，请用此方案新建。'
     const problem=validate(item.plan,s.tickets.length,config)
     if(problem)return problem
     failure=apply(item.plan,false,false,item.first?'恢复初始方案':'恢复历史版本')
     if(!failure){
       go(0)
       if(JSON.stringify(slotTimes(item.plan))===JSON.stringify(slots))notify('已恢复所选方案。本场报名与对话均已保留。')
     }
   }
   if(!failure){closeHistory();window.scrollTo(0,0)}
   return failure
 }
 function forget(id:string){
   try{
     const current=localStorage.getItem(KEY)
     if(!current||JSON.parse(current).id===id||s.id===id)return '不能删除进行中的活动记录。'
     const rows=readHistory().filter(e=>e.eventId!==id)
     if(!deleteArchivedConversation(id))return '无法清除已存对话，请检查浏览器存储权限。'
     localStorage.setItem(historyKey,JSON.stringify(rows));setEntries(rows)
     return ''
   }catch{return '删除失败，请检查本机存储。'}
 }
 async function importPlan(file:File){
   fileWarning('')
   if(file.size>10000000){fileWarning('文件过大，请选择工作台导出的单场方案。');return}
   let data:Setup
   try{data=readPlanFile(await file.text())}
   catch{fileWarning('无法读取。请选择工作台导出的策划案 TXT 或方案 JSON，请勿包含票号和联系方式。');return}
   try{
     const rows=record(readHistory(),crypto.randomUUID(),data,false,'导入的旧方案')
     localStorage.setItem(historyKey,JSON.stringify(rows))
     setEntries(rows);selectImport(rows[0].id);showHistory('plans')
   }catch{fileWarning(historyError)}
 }
 const fileTools=<div className="history-files">
   <button onClick={()=>download('活动方案备份.json',planBackup(config),'application/json;charset=utf-8')} title="保存本场方案、海报文字和各渠道文案，不含报名及对话"><Download size={15}/>备份本场</button>
   <label title="导入旧策划案 TXT、方案备份或本场请求 JSON。导入后先预览，不替换当前活动。">
     <FileUp size={15}/>导入旧方案
     <input aria-label="导入旧方案" type="file" accept=".txt,.json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importPlan(f)}}/>
   </label>
   {fileError&&<span role="alert">{fileError}<button aria-label="关闭导入提示" onClick={()=>fileWarning('')}>关闭</button></span>}
 </div>
 const [editor,openEditor]=useState<{key:Editor,version:string}>()
 const [undo,remember]=useState<{previous:Setup,version:string}>()
 function edit(key:Editor){openEditor({key,version})}
 function apply(next:Setup,publicity=false,back=false,reason?:string,sources?:SlotTime[]){
   if(s.summary)return '已结场的活动不可修改。'
   const problem=validate(next,s.tickets.length,config)
   if(problem){notify(problem);return problem}
   const previous=settings(s)
   if(JSON.stringify(previous)!==JSON.stringify(next)){
     const updated=slotTimes(next)
     const changedTime=JSON.stringify(updated)!==JSON.stringify(slots)
     let invalid=''
     const tickets=changedTime?s.tickets.map(t=>{
       if(t.demo||t.demo===undefined&&t.due!==start(s)-1800000)return t
       const old=t.slot??0
       const same=updated.findIndex((x,i)=>x.when===slots[old]?.when&&(!sources||sources[i].source===old))
       const moved=sources?sources.findIndex(x=>x.source===old):old
       const slot=same>=0?same:moved
       if(slot<0||!updated[slot]){
         if(!t.sent)invalid='第 '+(old+1)+' 段仍有待提醒的报名。请先在票夹点「调整提醒」，改选其他时段。'
         return {...t,slot:undefined}
       }
       if(slots[old]?.when===updated[slot].when)return {...t,slot}
       const anchor=Date.parse(updated[slot].when+':00+08:00')
       if(t.absolute!==undefined){
         if(!t.sent&&t.absolute>anchor)invalid='指定提醒时间晚于新开场时间。请先在票夹点「调整提醒」。'
         return {...t,slot}
       }
       const due=Math.max(Date.now(),anchor-(t.lead??30)*60000)
       return {...t,slot,due,sent:false,demo:false,mail:t.mail?.status==='sending'?{...t.mail,status:'unknown' as const}:t.mail}
     }):s.tickets
     if(invalid){notify(invalid);return invalid}
     const problem=persistPlan({...next,id:s.id,tickets,exhibit:s.exhibit,previousRecap:s.previousRecap},back?'撤销修改':reason)
     if(problem){notify(problem);return problem}
     remember(back?undefined:{previous,version:s.id+JSON.stringify(next)})
     if(changedTime)notify('已同步本机开场提醒。请重新导出日历，另行告知参与者。')
     else if(reminder&&!reminder.startsWith('活动提醒'))notify('')
   }
   if(publicity){go(1);window.scrollTo({top:0,behavior:'smooth'})}
   return ''
 }
 const p=plan(s)
 const total=s.summary?.total??s.tickets.length
 const here=s.summary?.arrivals??s.tickets.filter(v=>v.arrived).length
 const sent=s.tickets.filter(v=>v.sent).length
 function planText(){
 const multi=rows.length>1||timeSpan(config,0,duration(config)).includes('次日')
 const flow=rows.flatMap((x,i)=>[...(multi?['第 '+(i+1)+' 段 · '+dateText(x)]:[]),...plan(x).tasks.map(a=>[a.time,a.title,a.role,a.detail].join('  '))])
 return [s.theme,dateText(s),s.venue,'目标 · '+p.work,p.reserve,p.kit,p.budget,p.risk,...flow,'宣传文案',p.copy,...(multi?['附录 · 多时段方案备份\n'+planBackup(config)]:[])].join('\n\n')
 }
 useEffect(()=>{document.title='江岸放映室 · 活动工作台'},[])
 // Capture the existing pre-upgrade plan once, without changing the active event or its tickets.
 useEffect(()=>{
   try{
     const rows=readHistory()
     const captured=record(rows,s.id,settings(s),!!s.summary,localStorage.getItem(KEY)?'升级前保留的方案':'默认示例')
     if(captured!==rows)localStorage.setItem(historyKey,JSON.stringify(captured))
     setEntries(captured)
   }catch{setArchiveError(historyError)}
 },[])
 // Never let an older tab restore tickets after a replacement or close.
 useEffect(()=>{
   function sync(){
     const next=load()
     const value=JSON.stringify(next)
     if(value===saved.current)return
     saved.current=value
     set(next);remember(undefined);openEditor(undefined)
     notify('')
   }
   function changed(e:StorageEvent){
     if(e.key===KEY||e.key===null)sync()
     if(e.key===historyKey||e.key===null){
       try{setEntries(readHistory());setArchiveError('')}catch{setArchiveError(historyError)}
     }
   }
   window.addEventListener('storage',changed)
   window.addEventListener('pageshow',sync)
   return ()=>{
     window.removeEventListener('storage',changed)
     window.removeEventListener('pageshow',sync)
   }
 },[])
 useEffect(()=>{
   try{
     const current=localStorage.getItem(KEY)
     const next=JSON.stringify(s)
     if(current!==null&&current!==saved.current&&current!==next){
       const latest=load()
       saved.current=JSON.stringify(latest)
       set(latest);notify('本场记录有更新，请核对后重试。')
       return
     }
     if(current!==next)localStorage.setItem(KEY,next)
     saved.current=next
     setSaveError(false)
   }catch{setSaveError(true)}
 },[s])
 // Upgrade only the active ticket list. A QR is a random bearer token, never a ticket number.
 useEffect(()=>{
   if(tab===2&&s.tickets.some(t=>!t.arrived&&!t.token))set(prev=>({...prev,tickets:prev.tickets.map(t=>t.token||t.arrived?t:{...t,token:crypto.randomUUID()})}))
   for(const [token,ctl] of confirmations.current){
     if(!s.tickets.some(t=>t.token===token)){ctl.abort();confirmations.current.delete(token)}
   }
 },[s,tab])
 async function sendConfirmation(token:string,ticketCode:string,recipient:string,proof:string){
   const ctl=new AbortController()
   confirmations.current.set(token,ctl)
   let accepted=false
   try{
     const [first,...extraSessions]=regSlots
     const response=await fetch('/event-mail/confirmation',{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-Activity-Request':'interactive'},
       body:JSON.stringify({requestId:crypto.randomUUID(),theme:s.theme,venue:s.venue,...first,extraSessions,recipient,consent:true,proof,token,ticketCode})})
     accepted=response.ok&&(await response.json()).status==='accepted'
   }catch{}
   finally{
     confirmations.current.delete(token)
     if(!ctl.signal.aborted)set(prev=>prev.id!==registration.id||prev.summary?prev:{...prev,tickets:prev.tickets.map(t=>t.token===token?{...t,confirmation:accepted?'accepted':'unknown'}:t)})
   }
 }
 // Only an explicitly opted-in ticket can initiate a personal reminder. The server deduplicates
 // its independent request ID. Never retry an uncertain delivery.
 useEffect(()=>()=>{
   for(const ctl of inflight.current.values())ctl.abort()
   inflight.current.clear()
   for(const ctl of confirmations.current.values())ctl.abort()
   confirmations.current.clear()
 },[])
 useEffect(()=>{
   const jobs=inflight.current
   for(const [id,ctl] of jobs){
     if(!s.tickets.some(t=>t.mail?.requestId===id&&t.mail.status==='sending')){ctl.abort();jobs.delete(id)}
   }
   if(s.summary||!s.tickets.some(t=>t.mail&&['queued','sending'].includes(t.mail.status)))return
   function change(id:string,from:MailJob['status'],to:MailJob['status']){
     set(prev=>{
       if(prev.id!==s.id||prev.summary)return prev
       const tickets=prev.tickets.map(t=>t.mail?.requestId===id&&t.mail.status===from?
         {...t,mail:{...t.mail,status:to,proof:to==='sending'?t.mail.proof:undefined,started:Date.now()}}:t)
       return {...prev,tickets}
     })
   }
   async function deliver(ticket:TicketData,id:string,ctl:AbortController){
     // Pre-upgrade tickets had no participant address. Never redirect them to the organizer.
     if(!ticket.contact||!ticket.mail?.proof)return 'missing'
     const [recipient,proof]=await Promise.all([openContact(ticket.contact,s.id+ticket.code),openValue(ticket.mail.proof,s.id+ticket.code+id)])
     if(ctl.signal.aborted)return 'cancelled'
     return submitQQ(config,id,ctl.signal,ticket.lead,recipient,proof,ticket.mail.attachQR?ticket.token:undefined)
   }
   function poll(){
     const now=Date.now()
     for(const ticket of s.tickets){
       const m=ticket.mail
       if(!m||jobs.has(m.requestId))continue
       if(m.status==='sending'&&now-(m.started??0)>120000){
         change(m.requestId,'sending','unknown')
       }
       if(m.status!=='queued'||now<ticket.due-5000)continue
       if(now-ticket.due>60000){
         change(m.requestId,'queued','unknown')
         continue
       }
       try{
         const latest=JSON.parse(localStorage.getItem(KEY)??'null') as Session|null
         if(latest?.id!==s.id||latest.summary||!latest.tickets.some(t=>t.mail?.requestId===m.requestId&&t.mail.status==='queued'))continue
       }catch{continue}
       const ctl=new AbortController()
       jobs.set(m.requestId,ctl)
       change(m.requestId,'queued','sending')
       deliver(ticket,m.requestId,ctl).then(error=>{
         if(!ctl.signal.aborted)change(m.requestId,'sending',error?'unknown':'accepted')
       }).catch(()=>{if(!ctl.signal.aborted)change(m.requestId,'sending','unknown')})
         .finally(()=>jobs.delete(m.requestId))
     }
   }
   poll()
   const timer=setInterval(poll,300)
   return ()=>clearInterval(timer)
 },[s])
 useEffect(()=>{
   if(s.summary)return
   function tick(){
     const now=Date.now()
     const due=s.tickets.filter(t=>!t.sent&&t.due<=now)
     if(!due.length)return
     set(prev=>({...prev,tickets:prev.tickets.map(t=>due.some(x=>x.code===t.code)?{...t,sent:true}:t)}))
     const group=Array.from(new Set(due.map(t=>t.slot??0))).map(i=>{
       const codes=due.filter(t=>(t.slot??0)===i).map(t=>t.code).join('、')
       return codes+' · '+dateText(rows[i]??s)
     })
     notify('活动提醒 · '+group.join(' ｜ ')+' ｜ '+s.theme+' · '+s.venue)
   }
   const timer=setInterval(tick,500)
   return ()=>clearInterval(timer)
 },[s])
 function reset(){
   setTimes([{when:china(Date.now()+7*86400000).slice(0,10)+'T14:00',minutes:90}])
   setCreating(true)
   warn('')
 }
 useEffect(()=>{if(creating)dialog.current?.showModal()},[creating])
 function create(f:HTMLFormElement){
   const fields=new FormData(f)
   const data={theme:String(fields.get('theme')).trim(),venue:String(fields.get('venue')).trim(),when:String(fields.get('when')),limit:Number(fields.get('limit'))}
   const issue=scheduleProblem(draftTimes)
   if(issue){warn(issue);return}
   if(!data.theme||!data.venue||!(start(data)>Date.now())){warn('请填写主题和地点，并选择未来的开始时间。');return}
   if(containsContact(data.theme)||containsContact(data.venue)){warn('主题和地点中请勿填写票号或个人联系方式。');return}
   const problem=replacePlan(retime(data,draftTimes),'新建活动')
   if(problem){warn(problem);return}
   setCreating(false)
 }
 async function register(f:HTMLFormElement){
   if(registering.current)return
   if(regCount>=registration.limit||Date.now()>=start(registration)){notify('本场报名已截止或满额。');return}
   const data=new FormData(f)
   const test=data.get('time')==='demo'
   const wantsConfirmation=data.has('mailConfirmation')
   const wantsMail=data.has('mailReminder')
   const email=data.has('anonymous')?'':String(data.get('email')??'').trim()
   if((!email&&(!test&&!data.has('anonymous')||wantsMail))||(email&&!validEmail(email))){notify('请填写一个有效的报名邮箱。');return}
   const proof=String(data.get('proof')??'')
   if(email&&mailbox.configured&&!proof){notify('请先验证报名邮箱。');return}
   if(wantsConfirmation&&(!email||!proof||!mailbox.configured)){notify('请先验证报名邮箱。');return}
   if(wantsMail&&!mailbox.configured){notify('请先验证管理员 QQ 邮箱。');return}
   let code=''
   do{code='JA-'+crypto.randomUUID().slice(0,6).toUpperCase()}while(s.tickets.some(t=>t.code===code))
   const slot=Number(data.get('slot')??0)
   const rows=parts(regPlan)
   if(!data.has('agree')||!rows[slot]){notify('请确认报名授权和提醒时段。');return}
   const anchor=start(rows[slot])
   const custom=data.get('time')==='custom'
   const lead=custom?Number(data.get('amount'))*Number(data.get('unit')):30
   if(!Number.isSafeInteger(lead)||lead<1||lead>525600){notify('自定义提醒请设在提前 1 分钟至 365 天之间。');return}
   const absolute=data.get('time')==='exact'?Date.parse(String(data.get('exact'))+':00+08:00'):undefined
   if(absolute!==undefined&&(!Number.isFinite(absolute)||absolute<=Date.now()||absolute>anchor)){notify('指定提醒时间需在未来，且不能晚于所选时段开场。');return}
   registering.current=true
   try{
     const contact=email?await sealContact(email,registration.id+code):undefined
     const requestId=crypto.randomUUID()
     const mail:MailJob|undefined=wantsMail?{requestId,attachQR:true,status:'queued',proof:await sealValue(proof,registration.id+code+requestId)}:undefined
     if(!f.isConnected||saved.current!==JSON.stringify(s)||localStorage.getItem(KEY)!==saved.current||Date.now()>=start(registration)){
       notify('本场已有变化，请核对报名内容并重试。');return
     }
     const latest=new FormData(f)
     if(['email','proof','agree','anonymous','time','slot','amount','unit','exact','mailReminder','mailConfirmation'].some(k=>data.get(k)!==latest.get(k))){
       notify('表单已变更，请重新确认报名。');return
     }
     const due=test?Date.now()+5000:absolute??Math.max(Date.now(),anchor-lead*60000)
     const token=crypto.randomUUID()
     const ticket:TicketData={code,due,slot,lead,absolute,mail,contact,token,arrived:false,sent:false,demo:test,confirmation:wantsConfirmation?'sending':undefined}
     const registered:Session={...registration,tickets:[ticket,...registration.tickets]}
     if(followOn){
       registered.previousRecap={text:recap(s),images:s.exhibit?.photos.map(({thumb,subject})=>({thumb,subject}))??[]}
       const issue=validate(regPlan,0)||persistPlan(registered,'沿用原方案开启新一场报名')
       if(issue){notify(issue);return}
       revise(undefined);remember(undefined)
     }else{
       const encoded=JSON.stringify(registered)
       try{localStorage.setItem(KEY,encoded)}catch{notify('本机无法保存票夹，未报名或发送确认邮件。');return}
       saved.current=encoded
       set(registered)
     }
     if(wantsConfirmation)void sendConfirmation(token,code,email,proof)
     notify('已报名 · 编号 '+code)
     f.reset()
   }catch{notify('无法加密保存邮箱。请检查本机浏览器存储权限，或选择仅用匿名票号。')}
   finally{registering.current=false}
 }
 const correction=s.summary&&revision?.id===s.id&&tab===3?revision:undefined
 function saveCorrection(){
   if(!s.summary||!correction||writing)return
   if(correction.original!==s.exhibit){notify('这份小结已在其他页面更新，请取消补充后重新打开。');return}
   const exhibit=correction.draft
   const notes=exhibit.notes.trim()||'未填写'
   const copy=[notes,...exhibitText(exhibit)].join('\n')
   if(containsContact(copy)||/JA24:|[<>]/i.test(copy)||exhibit.photos.some(x=>!x.subject.trim()||!x.caption.trim())){
     notify('请补齐照片说明并移除联系方式、票号和特殊标记。');return
   }
   const failure=persistPlan({...s,exhibit,summary:{...s.summary,notes}})
   if(failure){notify(failure);return}
   revise(undefined);notify('本场图文小结已更新，原结场统计保持不变。')
 }
 function finish(f:HTMLFormElement){
   const data=new FormData(f)
   const notes=String(data.get('notes')).trim()||'未填写'
   if(containsContact(notes)){warn('请删除票号或个人联系方式，再生成匿名小结。');return}
   const copy=exhibitText(s.exhibit).join('\n')
   if(containsContact(copy)||/JA24:|[<>]/i.test(copy)){warn('请删除作品或小结中的私人信息和特殊标记。');return}
   if(s.exhibit?.photos.some(x=>!x.subject.trim()||!x.caption.trim())){warn('请先补齐作品主体与说明。');return}
   const next={...s,exhibit:s.exhibit&&{...s.exhibit,notes},tickets:[],summary:{total,arrivals:here,sent,works:Number(data.get('works')),notes}}
   // Clearing tickets must still work if an archive cannot be written.
   const failure=persistPlan(next)
   if(failure&&failure!==historyError){warn(failure);return}
   if(failure)set(next)
   remember(undefined)
   end.current?.close();notify('');go(3)
 }
 return <div className="events">
 <div className="etop"><b><Layers/>#24 文化活动策划报名</b><span>B · 60 活动工作台</span><a href="/heritage">#23 老街故事</a><a href="/bagong">#32 住客助手</a><div className="header-tools"><ThemeToggle/><DemoGuide currentTrack="events" onSeedDemoRegistration={async()=>{const m=await createQuickDemoRegistration();setDbRefresh(k=>k+1);notify(m);return m}}/><button className="eprimary" onClick={reset}><Plus size={18}/>新建活动</button></div></div>
 {draft?.contact&&<TicketDraft s={config} code={draft.code} contact={draft.contact} automatic={draft.mail?.status} lead={draft.lead} eventId={s.id} close={()=>prepare('')} sender={mailbox.recipient} download={download}/>}
 {moving&&<ChangeReminder s={config} slot={moving.slot??0} lead={moving.lead??30} close={()=>adjust('')} save={moveReminder}/>}
 {apiVisible&&<ActivityApi s={config} close={closeApi} download={download}/>}
 {view&&<HistoryDialog key={s.id+view+importId+String(!!s.summary)} entries={entries} currentId={s.id} activeId={active?.id??''}
   current={config} ticketCount={s.tickets.length} closed={!!s.summary} initialView={view} sample={sample}
   conversation={id=>id===chat.id&&chat.volatile?chat:loadConversation(id)}
   selectedId={importId||undefined} importButton={fileTools} restore={restore} forget={forget} close={closeHistory}/>}
 <div className="eshell">
 <div className="eintro"><div><small>JIANG’AN　 /　 COMMUNITY STUDIO</small>
 <div className="event-title"><h1>{s.theme}</h1>{!s.summary&&<button onClick={()=>edit('info')}><Pencil size={14}/>编辑信息</button>}
  {!s.summary&&<button className="edit-schedule" onClick={()=>schedule(true)}><CalendarDays size={15}/>调整日程</button>}
 <button className="history-button"  onClick={()=>showHistory('plans')}><History size={15}/>历史记录</button>
 <button onClick={()=>showHistory('reset')}><RotateCcw size={14}/>重置</button>
 {!s.summary&&undo?.version===version&&<button onClick={()=>apply(undo.previous,false,true)}><Undo2 size={14}/>撤销修改</button>}</div>
 <div className="esub"><span><CalendarDays size={16}/>{dateText(nextRound?regPlan:s)}</span><span><MapPin size={16}/>{s.venue}</span></div></div>
 <div className="estat"><span>{nextRound?'新一场报名':s.summary?'已结束':'本场报名'}</span><b>{nextRound?0:total} <i>/ {s.limit} 人</i></b><progress value={nextRound?0:total} max={s.limit}/></div></div>
 <div className="etabs">{marks.map((m,i)=><button key={m} aria-pressed={tab===i} onClick={()=>{if((i!==2&&(linkCode||['#reminders','#mail'].includes(location.hash)))||['#voice','#recap','#photos'].includes(location.hash)){link('');history.replaceState(null,'',location.pathname+location.search)};previewSample(false);go(i)}}><small>0{i+1}</small>{m}</button>)}</div>
 {archiveError&&<p role="alert">{archiveError}</p>}
 {saveError&&<p role="alert">本机存储不可用，刷新将丢失记录。</p>}
 {reminder&&(!reminder.startsWith('已报名')||tab===2)&&<div className="etoast" role="status"><Bell size={19}/>{reminder}<button onClick={()=>notify('')}>关闭</button></div>}
 {tab===0&&<BriefStudio key={s.id} hasRecords={!!(s.tickets.length||s.summary||s.exhibit)} adopt={next=>{
   const failure=replacePlan(next,'本机策划')
   if(!failure){choose(0);notify('已采用「'+next.theme+'」。可继续调整日程、分工与物料，原方案保留在历史记录。');window.scrollTo({top:0,behavior:'smooth'})}
   return failure
 }}/>}
 {tab===0&&rows.length>1&&<div className="slot-picker">
 <div className="slot-choices" aria-label="切换执行流程">{rows.map((x,i)=><button key={i} aria-pressed={i===index} onClick={()=>choose(i)}>
 <span>第 {i+1} 段 · {x.when.slice(5,10).replace('-','月')}日</span><b>{timeSpan(x,0,duration(x))}</b></button>)}</div>
 <small>点击时段，单独编辑每段流程。助手的流程修改作用于首段。</small>
 </div>}
 {tab===0&&<div className="egrid studio-grid">
 <Flow s={editing} locked={!!s.summary} edit={edit} apply={applyPart} exportPlan={()=>download('执行案与宣传文案.txt',planText())}/>
 <div className="studio-stack">
 {!s.summary&&<Assistant chat={chat} key={version} s={config} count={total} apply={apply}/>}
 <section className="eprep">
 <div className="esection"><h2>{p.mode} · 筹备单</h2>{!s.summary&&<button onClick={()=>edit('prep')}><Pencil size={15}/>编辑筹备</button>}</div>
 {['活动目标','人手与时间','物料与预算','应急安排'].map((m,i)=><div key={m}><b>{m}</b><p>{[p.work,p.reserve,p.kit+'。'+p.budget,p.risk][i]}</p></div>)}
 <button className="eprimary" onClick={()=>go(1)}>查看宣传海报 <ArrowUpRight size={17}/></button></section>
 </div></div>}
 {tab===1&&<Promo key={s.id+String(!!s.summary)} chat={chat} s={config} apply={apply} edit={edit} locked={!!s.summary} count={total} save={download}/>}
 {tab===2&&s.summary&&linkCode&&<RegistrationGuide key={s.id+linkCode} eventId={s.id} verificationOnly s={config} slots={slots} tickets={[]} mailbox={mailbox} register={()=>{}} checkIn={()=>{}}/>}
 {tab===2&&(!s.summary||!linkCode)&&<div className="egrid ereverse">
 <div className="register-stack">
 {nextRound&&<div className="reg-next-round">上场已结束。确认报名后沿用原方案开启新一场，上一场的小结保留在「活动小结」。请核对上方活动时间。</div>}
 <RegistrationGuide key={registration.id+linkCode} eventId={registration.id} s={regPlan} slots={regSlots} tickets={registration.tickets} sendingConfirmation={confirmations.current.has(registration.tickets[0]?.token??'')} mailbox={mailbox} register={register} checkIn={checkIn}/>
 </div><div className="ticket-stack">
 <section><div className="esection"><h2>本场票夹</h2><CheckinScanner key={s.id} lookup={token=>s.tickets.find(t=>t.token===token)} checkIn={checkIn}/><span><Users size={16}/> 已签到 {nextRound?0:here} / {regCount}</span></div>
 {!regCount&&<p>暂无报名。完成报名后，编号和签到二维码会显示在这里。</p>}
 {s.tickets.map(t=><div className="eticket" key={t.code}><div><b>{t.code}</b><p>{slots.length>1&&t.slot!==undefined?'第 '+(t.slot+1)+' 段 · ':''}{t.sent?'已提醒':china(t.due).replace('T',' ')+' 提醒'}</p>
 {t.confirmation&&<p role="status" className="qq-ticket">{t.confirmation==='accepted'?'确认邮件已提交 · 含编号、二维码和日历':t.confirmation==='sending'&&confirmations.current.has(t.token??'')?'正在发送编号和二维码…':'确认邮件未确认，请核对邮箱或下载二维码'}</p>}
 {t.contact&&<p className="ticket-email">{t.contact.mask}</p>}
 {t.mail&&<p className="qq-ticket"  role="status">{{queued:'已预约邮件',sending:'邮件提交中，请保持页面打开',accepted:'邮件已提交',unknown:'未确认发送，请核对邮箱'}[t.mail.status]}</p>}
 {t.mail&&(t.mail.status==='queued'||t.mail.status==='sending'&&Date.now()-Number(t.mail.started)<4800)&&
 <button onClick={()=>set({...s,tickets:s.tickets.map(item=>item.code===t.code?{...item,mail:undefined}:item)})}>取消邮件提醒</button>}
 </div>
 <button disabled={t.arrived} onClick={()=>checkIn(t.code)}><Check size={16}/>{t.arrived?'已签到':'签到'}</button>
 {!t.arrived&&<button onClick={()=>{set({...s,tickets:s.tickets.filter(a=>a.code!==t.code)});notify('')}}>取消报名</button>}
 {t.token&&<aside className="ticket-extra">
 <TicketQR token={t.token}/>
 {t.contact&&<button onClick={()=>prepare(t.code)}>准备邮件</button>}
 {!t.sent&&!t.demo&&t.mail?.status!=='sending'&&<button onClick={()=>adjust(t.code)}>调整提醒</button>}
 </aside>}</div>)}
 </section>
 <ReminderTools onMailbox={setMailbox} s={regPlan} id={registration.id} key={registration.id+version+String(regCount>0)} registered={regCount>0} download={download}/>
 </div></div>}
 {tab===3&&<section className="erecap recap-inline">
   <div className="bs-row recap-heading">
     <div><small>FIELD NOTES　 /　 04</small><h2>活动小结</h2></div>
     {tab===3&&sampleView?<button className="esecond" onClick={()=>{previewSample(false);history.replaceState(null,'','#recap')}}>返回本场小结</button>:
       tab===3&&s.summary&&!correction?<button className="esecond" onClick={()=>revise({id:s.id,original:s.exhibit,draft:s.exhibit??{photos:[],notes:s.summary!.notes==='未填写'?'':s.summary!.notes}})}><Pencil size={16}/>补充照片与小结</button>:
       !s.summary&&<p>报名 {total} 人 · 到场 {here} 人 · 提醒 {sent} 张</p>}
   </div>
   {tab===3&&sampleView?<PhotoDemo/>:<>
     <WorkBoard key={s.id+(correction?'edit':String(!!s.summary))} s={config} total={total} here={here}
       closed={!!s.summary&&!correction} exhibit={correction?.draft??s.exhibit} onBusy={setWriting}
       update={exhibit=>{if(correction)revise({...correction,draft:exhibit})
         else set(prev=>prev.id!==s.id||prev.summary?prev:{...prev,exhibit})}}/>
     {correction?<div className="recap-finish">
       <p>保存后更新本场图文和现场观察，报名仍然关闭，原统计不变。</p>
       <button className="eprimary" disabled={writing} onClick={saveCorrection}>保存小结修改</button>
       <button className="esecond" onClick={()=>revise(undefined)}>取消补充</button>
     </div>:s.summary?<><div className="ecopy">{recap(s,false)}</div>
       <button className="eprimary" onClick={()=>download('活动小结.txt',recap(s))}><Download size={17}/>保存一页小结</button>
       <button className="esecond" onClick={()=>window.print()}><Printer size={17}/>打印</button></>:<div className="recap-finish">
       <h3>核对与结场</h3>
       <p>确认结场后，照片和小结会保留，票号和报名邮箱会清除。只生成草稿不会结束活动。</p>
       <button className="eprimary" disabled={writing} onClick={()=>{warn('');end.current?.showModal()}}>结束活动并填写小结</button>
     </div>}
   </>}
 </section>}
 {tab===3&&!sampleView&&s.previousRecap&&<details className="previous-recap">
   <summary>查看上一场小结</summary>
   <div className="previous-images">{s.previousRecap.images.map((item,i)=><img key={i} src={item.thumb} alt={item.subject}/>)}</div>
   <div className="previous-text">{s.previousRecap.text}</div>
   <button className="esecond" onClick={()=>download('上一场活动小结.txt',s.previousRecap!.text)}>保存上一场小结</button>
 </details>}
 <CloudEventsPanel refreshKey={dbRefresh}/>
 <p className="efoot">方案与对话历史保存在本浏览器 · 脱敏演示排期与报名样例由后端 SQLite 持久化　<button className="api-link" aria-label="API 接入" onClick={()=>showApi(true)}><Braces size={16}/>开发者工具</button></p></div>
  {!s.summary&&editor?.version===version&&<EditorDialog key={version} editor={editor.key} s={typeof editor.key==='number'?editing:config} count={total} apply={typeof editor.key==='number'?applyPart:apply} close={()=>openEditor(undefined)}/>}
 {scheduling&&!s.summary&&<ScheduleDialog key={version} config={config} close={closeSchedule} save={(next,sources)=>apply(next,false,false,'调整日程',sources)}/>}
 {creating&&<dialog className="schedule-dialog" key={s.id} ref={dialog} onClose={()=>setCreating(false)}><h2>策划一场江岸活动</h2>
 <form onSubmit={e=>{e.preventDefault();create(e.currentTarget)}}>
 <label>活动主题<input required name="theme" maxLength={20} placeholder="例如 江岸窗影摄影课"/></label>
 <label>集合地点<input required name="venue" maxLength={32} defaultValue={initial.venue}/></label>
 <ScheduleEditor value={draftTimes} onChange={setTimes}/>
 <label>人数上限<input name="limit" type="number" required min={1} max={40} defaultValue={16}/></label>
 <label className="agree"><input type="checkbox" required/>同意新建活动并清除原场的票号、报名邮箱、签到、提醒、作品及小结。原方案和已存对话可在历史记录查看。</label>
 {error&&<p role="alert">{error}</p>}<button className="eprimary">生成活动方案</button><button type="button" className="esecond" onClick={()=>dialog.current?.close()}>取消</button>
 </form></dialog>}
 {!s.summary&&<dialog key={'end-'+s.id+':'+(s.exhibit?.photos.length??0)} ref={end} onClose={e=>e.currentTarget.querySelector('form')?.reset()}><h2>结场记录</h2><p>生成后将清除本场票号和报名邮箱，无法撤销。策划版本与对话可在历史记录查看。请只填写匿名观察。</p>{s.exhibit?.photos.some(p=>p.sample)&&<p>本场含示例图片。正式小结请先取消并移除示例。</p>}<p>核对展示作品总数，当前作品缩略图会随本场小结保留。</p>
 <form onSubmit={e=>{e.preventDefault();finish(e.currentTarget)}}>
 <label>展示作品数<input name="works" type="number" defaultValue={s.exhibit?.photos.length||undefined} min={s.exhibit?.photos.length||0} max={999} required/></label>
 <label>现场观察与改进<textarea name="notes" defaultValue={s.exhibit?.notes} maxLength={180} placeholder="仅记活动情况，不填个人信息"/></label>
 <p role="alert">{error}</p>
 <button className="eprimary">确认结场并生成</button><button className="esecond" type="button" onClick={()=>end.current?.close()}>取消</button></form></dialog>}
 </div>
}
function ScheduleDialog({config,save,close}:{config:Setup,save:(next:Setup,sources:SlotTime[])=>string,close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null)
 const [times,change]=useState(()=>slotTimes(config).map((x,source):SlotTime=>({...x,source})))
 const [error,warn]=useState('')
 useEffect(()=>{dialog.current?.showModal()},[])
 function submit(){
   const issue=scheduleProblem(times)
   if(issue){warn(issue);return}
   try{
     const failed=save(retime(config,times),times)
     if(failed){warn(failed);return}
     close()
   }catch(e){warn(e instanceof Error?e.message:'无法保存，请检查排期。')}
 }
 return <dialog ref={dialog} className="schedule-dialog" onCancel={close}>
 <div className="esection"><h2>调整日程</h2><button aria-label="关闭日程" onClick={close}>关闭</button></div>
 <p>按武汉时间排期。更改时长会按比例分配环节，每段流程可在策划案里单独修改。报名与签到保留。</p>
 {config.posterText&&<p>手动填写的海报文字会保留，请核对日期与时间。</p>}
 <form onSubmit={e=>{e.preventDefault();submit()}}>
 <ScheduleEditor value={times} onChange={value=>{change(value);warn('')}}/>
 <div className="schedule-save">{error&&<p role="alert">{error}</p>}
 <button type="button" className="esecond" onClick={close}>取消</button><button className="eprimary">保存日程</button></div>
 </form></dialog>
}
