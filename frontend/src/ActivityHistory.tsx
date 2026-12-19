import {useEffect,useRef,useState} from 'react'
import {CalendarDays,ChevronRight,History,MapPin,RotateCcw,Trash2,Users,X} from 'lucide-react'
import type {Snapshot} from './eventHistory'
import type {Conversation} from './eventCloud'
import {channels,china,dateText,parts,totalMinutes,initial,plan,posterFields,start,styles,type PosterField,type Setup} from './eventPlan'
import {poster} from './eventPoster'
import './activity-history.css'

type View='plans'|'chat'|'reset'
type Choice='first'|'default'|'sample'
type Action='restore'|'create'|'reset'|'forget'
type Props={
 entries:Snapshot[],activeId:string,currentId:string,current:Setup,ticketCount:number,closed:boolean,
 importButton?:React.ReactNode,selectedId?:string,initialView:View,conversation:(eventId:string)=>Conversation,sample:Snapshot,
 restore:(snapshot:Snapshot|null,asNew:boolean)=>string,forget:(eventId:string)=>string,close:()=>void
}
const views={plans:'方案版本',chat:'对话记录',reset:'重置'}
const actions={restore:'确认恢复',create:'确认新建',reset:'确认重置',forget:'确认删除'}
const savedTime=(ms:number)=>china(ms).replace('T',' ')
const weekAhead=()=>china(Date.now()+7*86400000).slice(0,10)

function PlanPreview({s,caption}:{s:Setup,caption:string}){
 const canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{if(canvas.current)poster(s,canvas.current)},[s])
 const p=plan(s)
 return <div className="history-preview">
  <div className="history-intro">
   <div>
    <div className="history-caption">{caption}</div>
    <h3 className="history-title">{s.theme}</h3>
    <div className="history-fact"><CalendarDays size={15}/>{dateText(s)}</div>
    <div className="history-fact"><MapPin size={15}/>{s.venue}</div>
    <div className="history-fact"><Users size={15}/>限 {s.limit} 人 · {totalMinutes(s)} 分钟 · {parts(s).reduce((sum,x)=>sum+plan(x).tasks.length,0)} 个环节</div>
   </div>
   <figure><canvas ref={canvas} width="1200" height="1600" aria-label="历史海报预览"/><figcaption>{styles[s.style??0]}</figcaption></figure>
  </div>
  <h4>活动目标</h4><p>{p.work}</p>
  <h4>执行流程</h4>
   {parts(s).map((x,idx)=><div key={idx}>
   {!!s.extraSessions?.length&&<h4>第 {idx+1} 段 · {dateText(x)}</h4>}
  <div className="history-flow">{plan(x).tasks.map((t,i)=><details key={i}>
   <summary><time>{t.time}</time><b>{t.title}</b><span>{t.role}</span><ChevronRight size={15}/></summary>
   <p>{t.detail}</p>
  </details>)}</div></div>)}
  <details className="history-more"><summary>筹备与预算<ChevronRight size={16}/></summary>
   <p>{[p.reserve,p.kit,p.budget,p.risk].join('\n')}</p>
  </details>
  {s.posterText&&Object.keys(s.posterText).length>0&&<details className="history-more">
   <summary>自定义海报文字 · {Object.keys(s.posterText).length} 项<ChevronRight size={16}/></summary>
   {Object.entries(s.posterText).map(([k,v])=><p key={k}><b>{posterFields[k as PosterField][0]}　</b>{v}</p>)}
  </details>}
  <h4>招募文案 · {channels[s.channel??0]}</h4>
  <p className="history-copy">{p.copy}</p>
 </div>
}

function ChatPreview({chat,theme}:{chat:Conversation,theme:string}){
 const rounds=chat.rounds.slice().reverse()
 return <div className="history-chat">
  <div className="history-caption">只读 · 已完成 {chat.completed} 轮{rounds.length>0&&' · 最近 '+rounds.length+' 轮'}</div>
  <h3 className="history-title">{theme}</h3>
  {chat.volatile&&<p role="alert">部分对话可能没有保存在本机。</p>}
  {!rounds.length&&<p>此场活动暂无已保存的对话。</p>}
  {rounds.map((r,i)=><div key={i} className="history-round">
   <h4>第 {chat.completed-i} 轮 · {r.device?'本机 AI':'Codex'}</h4>
   <p><b>我　</b>{r.question}</p><p><b>策划助手　</b>{r.answer.replace(/\*\*(.+?)\*\*/g,'$1')}</p>
   {r.suggestions&&<details><summary>建议摘要<ChevronRight size={15}/></summary><p>{r.suggestions}</p></details>}
  </div>)}
 </div>
}

export function HistoryDialog({entries,activeId,currentId,current,ticketCount,closed,importButton,selectedId,initialView,conversation,restore,forget,sample,close}:Props){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{dialog.current?.showModal()},[])
 const [view,setView]=useState(initialView)
 const [choice,pick]=useState<Choice>('first')
 const [confirm,ask]=useState<Action>()
 const [error,warn]=useState('')
 const [selected,select]=useState(selectedId)
 const active=entries.find(e=>e.id===activeId)
 const selectedVersion=selected?entries.find(e=>e.id===selected)??active:entries.find(e=>e.eventId===currentId&&e.id!==activeId)??active
 const eventId=selectedVersion?.eventId??currentId
 const seen=new Set<string>()
 const latest=entries.filter(e=>{
  if(seen.has(e.eventId))return false
  seen.add(e.eventId)
  return true
 })
 const versions=entries.filter(e=>e.eventId===eventId)
 const first=entries.find(e=>e.eventId===currentId&&e.first)
 const past=eventId!==currentId
 const reset=view==='reset'
 const item=reset?(choice==='default'?null:choice==='first'?first:sample):selectedVersion
 const s=item?.plan??(item===null?{...initial,when:weekAhead()+'T14:00'}:current)
 const same=item?.eventId===currentId
 const expired=start(s)<=Date.now()
 const tooSmall=same&&!closed&&s.limit<ticketCount
 const canRestore=same&&!closed&&!expired&&!tooSmall
 const isActive=!reset&&selectedVersion?.id===activeId&&!closed&&!expired
 const unavailable=reset&&choice==='first'&&!first
 const version=versions.length-versions.findIndex(e=>e.id===selectedVersion?.id)
 const choices={first:'恢复本场初始方案',default:'重置为示例活动',sample:'使用 8 人版示例'}
 const caption=reset?{first:'本场初始方案',default:'默认示例 · 16 人',sample:'原始示例 · 8 人'}[choice]:
  '版本 '+version+' · '+(item?.reason||'活动方案')
 const reason=tooSmall?'本场已有 '+ticketCount+' 人报名，超过此版名额。':same&&closed?'本场已结束。':!same&&item?'这是另一场活动的方案。':''
 const action:Action=canRestore?'restore':reset&&choice==='default'?'reset':'create'
 const actionLabel=canRestore?'恢复此版本':'用此方案新建'
 const creating=confirm==='create'||confirm==='reset'
 function clear(){ask(undefined);warn('')}
 function choose(id:string){select(id);clear()}
 function switchView(next:View){setView(next);clear()}
 function chooseReset(key:Choice){
  pick(key);clear()
  if(key==='first'){
   if(first&&!closed&&first.plan.limit>=ticketCount&&start(first.plan)>Date.now())ask('restore')
  }else ask(key==='default'?'reset':'create')
 }
 function commit(){
  if(!confirm)return
  if(confirm==='forget'){
   if(!past)return
   const problem=forget(eventId)
   if(problem)warn(problem)
   else choose(activeId)
   return
  }
  if(item===undefined||confirm!==action){clear();return}
  warn(restore(item,creating))
 }
 useEffect(()=>{
  dialog.current?.querySelector('.history-version[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
 },[selectedVersion?.id,view])
 const other=latest.find(e=>e.eventId!==currentId)
 return <dialog className="history24" ref={dialog} aria-label="历史记录" onCancel={e=>{
  if(confirm){e.preventDefault();clear()}else close()
 }}>
  <div className="history-bar">
   <h2><History size={22}/>历史记录</h2>
   <div className="history-tabs">{(Object.keys(views) as View[]).map(k=>
    <button key={k} aria-pressed={k===view} onClick={()=>switchView(k)}>{views[k]}</button>)}</div>
   {importButton}<button className="history-close" aria-label="关闭历史记录" onClick={close}><X size={21}/></button>
  </div>
  <div className="history-layout">
   <aside className="history-side">
   {reset?<div className="history-choices">{(Object.keys(choices) as Choice[]).map(k=>
    <button key={k} aria-label={choices[k]} aria-pressed={choice===k} onClick={()=>chooseReset(k)}>
     <b>{choices[k]}</b><span>{k==='first'?(first?'本场首次保存':'未找到初始版本'):k==='default'?'新建 · 16 人':'新建 · 8 人'}</span>
    </button>)}</div>:<>
    <div className="history-picker">
     <label>活动场次 · {latest.length} 场
      <select aria-label="选择活动场次" value={eventId} onChange={e=>choose(latest.find(t=>t.eventId===e.target.value)!.id)}>
       {latest.map(e=><option value={e.eventId} key={e.eventId}>
        {e.eventId===currentId?'本场':e.closed?'已结场':'已归档'} · {e.plan.theme} · {e.plan.when.slice(0,10)} · {e.plan.limit} 人
       </option>)}
      </select>
     </label>
     {!past&&other&&<button className="history-jump" onClick={()=>choose(other.id)}>上一场<span>{other.plan.theme}</span><ChevronRight size={14}/></button>}
     {past&&<button className="history-jump" onClick={()=>choose(activeId)}>返回本场<span>{current.theme}</span><ChevronRight size={14}/></button>}
    </div>
    {view==='plans'?<div className="history-list">{versions.map((e,i)=>
     <button className="history-version" key={e.id} data-id={e.id} aria-pressed={e.id===selectedVersion?.id} onClick={()=>choose(e.id)}>
      <b>版本 {versions.length-i} {e.id===activeId&&<em>当前</em>}{e.first&&<em>初始</em>}</b>
      <span>{e.reason}</span><time>{savedTime(e.savedAt)}</time>
     </button>)}</div>:<div className="history-list">{latest.map(e=>
     <button className="history-version" key={e.id} aria-pressed={e.eventId===eventId} onClick={()=>choose(e.id)}>
      <b>{e.plan.theme}</b><span>{e.eventId===currentId?'本场':'往期'} · {e.plan.when.slice(0,10)}</span>
     </button>)}</div>}
   </>}
   </aside>
   <div className="history-content">
    <div className="history-scroll" key={view+(reset?choice:selectedVersion?.id)}>
     {view==='chat'?<ChatPreview chat={conversation(eventId)} theme={versions[0]?.plan.theme??current.theme}/>:
       unavailable?<p>未找到本场初始方案。可以切换到历史版本，或选择示例活动。</p>:
       <PlanPreview s={s} caption={caption}/>}
    </div>
    <div className="history-foot">
     {confirm?<div className="history-confirm" data-action={confirm} aria-live="polite">
      {confirm==='forget'?<p>删除「{versions[0]?.plan.theme}」的全部 {versions.length} 个版本和已存对话，删除后不可恢复。</p>:
       creating?<p>将以「{s.theme}」新建活动。{expired&&'开场时间顺延到 '+weekAhead()+' '+s.when.slice(11)+'。'}
        当前活动的{closed?'结场小结':'票号、报名邮箱、签到和提醒'}、作品和小结草稿会清除，无法恢复。原方案和已存对话保留在历史中。</p>:
       <p>恢复「{s.theme}」，保留本场报名、签到与对话。{(current.when!==s.when||JSON.stringify(current.extraSessions)!==JSON.stringify(s.extraSessions))&&'将调整开场提醒，请重新导出日历并通知参与者。'}</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="history-buttons"><button onClick={clear}>取消</button>
       <button className="eprimary" data-danger={confirm!=='restore'} onClick={commit}>{actions[confirm]}</button></div>
     </div>:<>
      {view!=='chat'&&!unavailable&&<p>{isActive?(entries.length===1?'目前只有这份方案。可导入以前保存的策划案 TXT 或备份 JSON，也可在「重置」中找回红砖工坊示例。':'这是当前版本。'):canRestore?'恢复将保留本场报名、签到与对话。':
       reason+(expired?'原定时间已过，新活动将安排在 7 天后同一时刻。':'将新建活动，原场报名数据不会转入。')}</p>}
      <div className="history-buttons">
       {!reset&&past&&<button className="history-delete" onClick={()=>ask('forget')}><Trash2 size={15}/>删除此场历史</button>}
       {view!=='chat'&&!unavailable&&!isActive&&<button className="eprimary" onClick={()=>ask(action)}><RotateCcw size={16}/>{actionLabel}</button>}
      </div>
     </>}
    </div>
   </div>
  </div>
 </dialog>
}
