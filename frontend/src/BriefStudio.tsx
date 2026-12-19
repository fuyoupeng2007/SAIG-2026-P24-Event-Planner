import {useEffect,useRef,useState} from 'react'
import {AudioLines,Camera,ChefHat,ShieldCheck,Sparkles,Undo2} from 'lucide-react'
import {VoiceBrief} from './VoiceBrief'
import {briefSeed} from './briefSeed'
import {studioTask} from './localStudio'
import {containsContact,duration,parts,plan,shiftSchedule,validate,type Setup} from './eventPlan'
import './local-studio.css'

type Author={name:string,goal:string,kit:string,demo:string,show:string,practice:string,make:string,exchange:string,share:string,invite:string}
type Seed=ReturnType<typeof briefSeed>
type Preview={base:Seed,polished?:Setup}
function compose(base:Seed,a:Author,brief:string):Setup {
 const s=base.plan
 const keepName=/活动名称|名字|主题(?:叫|是|为|定)|[「“《]/.test(brief)
 const stages:Record<number,[string,string]>={2:[a.demo,a.show],3:[a.practice,a.make],4:[a.exchange,a.share]}
 const tasks=s.tasks!.map((step,i)=>{
   const item=stages[i]
   if(!item)return step
   const [title,detail]=item
   if(detail.length<15||title.length>14||/包括$|以及$|[{}\[\]]/.test(detail)||base.kind==='烹饪'&&/试吃|品尝|开火/.test(detail))return step
   const instructions=detail.replace(/^主持人(?=现场|示范|讲解)/,step.role).replace(/[。！]$/,'')+'。'
   return {...step,title,detail:base.kind==='烹饪'&&i===3?instructions+'热源和刀具由专业人员管理，另设观察席。':instructions}
 })
 const cleanKit=a.kit.length>=8&&!/[{}\[\]:"\d]/.test(a.kit)&&a.kit.includes('、')
 const proposal={...s,theme:keepName?s.theme:a.name,work:a.goal.length>=9?a.goal:s.work,kit:!cleanKit?s.kit:a.kit+(base.kind==='烹饪'?'、配料标签、洗手用品、独立托盘':''),tasks,
   extraSessions:s.extraSessions?.map(row=>({...row,tasks:tasks.map(x=>({...x}))})),messages:{0:a.invite.length>=30?a.invite:s.messages![0]}}
 if(validate(proposal,0))throw Error('本机生成的方案需进一步校对，已保留基础草案。')
 return proposal
}
const samples=[
  ['烹饪体验 · 人数未定','想办一场烹饪主题的活动，人数还没定，教大家一起包饺子，帮我安排流程和物料。'],
  ['摄影展','为期三天的社区摄影展，主题是街巷光影，安排作品征集、布展和观众互动。']
]
export function BriefStudio({hasRecords,adopt}:{hasRecords:boolean,adopt:(s:Setup)=>string}){
 const [idea,change]=useState('')
 const [preview,show]=useState<Preview>()
 const [draft,edit]=useState<Setup>()
 const [polish,select]=useState(false)
 const [busy,wait]=useState(false)
 const [error,warn]=useState('')
 const [agree,consent]=useState(false)
 const controller=useRef<AbortController|null>(null)
 useEffect(()=>()=>controller.current?.abort(),[])
 function stop(){controller.current?.abort();wait(false)}
 function discard(){stop();edit(undefined);show(undefined);warn('');consent(false)}
 async function propose(value:string){
   const text=value.trim()
   change(text);discard()
   if(!text||text.length>480||containsContact(text)||/[<>]|JA24:/i.test(text)){warn('请说一句活动想法，限 480 字。请去掉联系方式、票号和特殊标记。');return}
   const base=briefSeed(text)
   const s=base.plan
   show({base});edit(s);select(false);wait(true)
   const ctl=new AbortController()
   controller.current=ctl
   try {
     const a=await studioTask<Author>('plan',{brief:text,topic:base.kind,theme:s.theme,limit:s.limit,days:parts(s).length,minutes:duration(s)},ctl.signal)
     if(ctl.signal.aborted)return
     const polished=compose(base,a,text)
     show({base,polished});select(true)
     edit(current=>current&&{...current,theme:current.theme===s.theme?polished.theme:current.theme,work:polished.work,kit:polished.kit,
       messages:polished.messages,tasks:polished.tasks,extraSessions:current.extraSessions?.map((row,i)=>({...row,tasks:polished.extraSessions![i].tasks}))})
   }catch(e){if(!ctl.signal.aborted)warn(e instanceof Error?e.message:'本机写作未完成，可使用基础草案。')}
   finally{if(!ctl.signal.aborted)wait(false)}
 }
 function toggle(){
   if(!preview?.polished||!draft)return
   const alt=polish?preview.base.plan:preview.polished
   const from=polish?preview.polished:preview.base.plan
   edit({...draft,theme:draft.theme===from.theme?alt.theme:draft.theme,work:alt.work,kit:alt.kit,messages:alt.messages,
     tasks:alt.tasks,extraSessions:draft.extraSessions?.map((row,i)=>({...row,tasks:alt.extraSessions![i].tasks}))})
   select(!polish)
 }
 const p=draft&&plan(draft)
 const problem=draft?validate(draft,0):''
 return <section className="brief-studio" id="voice">
   <div className="bs-row">
     <div><h2><AudioLines size={23}/>说说你想办的活动</h2><span className="ls-local"><ShieldCheck size={14}/>本机策划 · 无需密钥</span></div>
     <div className="bs-samples">{samples.map(([name,text],i)=><button key={name} disabled={busy} onClick={()=>propose(text)}>{i?<Camera size={15}/>:<ChefHat size={15}/>}{name}</button>)}</div>
   </div>
   <textarea aria-label="活动想法" rows={2} maxLength={480} value={idea} disabled={busy} onChange={e=>change(e.target.value)} placeholder="比如，想办一场烹饪体验，还不知道有多少人。请帮我排好流程、分工和物料。"/>
   <div className="bs-row bs-actions">
     <VoiceBrief disabled={busy} onText={propose}/>
     {busy?<button className="esecond" onClick={stop}>停止细化</button>:<button className="eprimary" onClick={()=>propose(idea)}><Sparkles size={17}/>{draft?'重新生成':'生成策划案'}</button>}
   </div>
   {error&&<p className="ls-error" role="alert">{error}</p>}
   {preview&&draft&&p&&<div className="bs-preview">
     <div className="bs-row"><h3 role="status">{busy?'基础草案已就绪 · 本机正在细化流程…':polish?'本机策划稿':'基础草案'}<span>仅预览</span></h3>
       {preview.polished&&<button onClick={toggle}><Undo2 size={15}/>{polish?'查看基础草案':'查看本机策划稿'}</button>}</div>
     <div className="bs-fields">
       <label>活动名称<input aria-label="草案活动名称" maxLength={20} value={draft.theme} onChange={e=>edit({...draft,theme:e.target.value})}/></label>
       <label>人数上限{preview.base.estimated?'（暂估）':''}<input aria-label="草案人数上限" type="number" min={1} max={40} value={draft.limit||''} onChange={e=>edit({...draft,limit:Number(e.target.value)})}/></label>
       <label>开场时间 · 武汉<input aria-label="草案开场时间" type="datetime-local" value={draft.when} onChange={e=>{if(e.target.value)edit(shiftSchedule(draft,e.target.value))}}/></label>
       <label>集合地点<input aria-label="草案地点" maxLength={32} value={draft.venue} onChange={e=>edit({...draft,venue:e.target.value})}/></label>
     </div>
     <p className="bs-stats">{parts(draft).length} 天 · 每天 {duration(draft)} 分钟　/　物料预算约 <strong>¥{(draft.unit??0)*draft.limit+(draft.fixed??0)}</strong>　<span>每人 ¥{draft.unit} + 公用 ¥{draft.fixed}</span></p>
     <details><summary>查看初始估算与待确认项</summary>{preview.base.assumptions.map(x=><p key={x}>{x}</p>)}</details>
     <p><b>活动目标　</b>{p.work}</p>
     <ol>{p.tasks.map((t,i)=><li key={i}><time>{t.time}</time><strong>{t.title} · {t.role}</strong><span>{t.detail}</span></li>)}</ol>
     <p><b>准备物料　</b>{p.kit}</p><p><b>提前安排　</b>{p.reserve}</p><p><b>现场预案　</b>{p.risk}</p>
     <p><b>招募文案　</b>{p.body}</p>
     {problem&&<p role="alert" className="ls-error">{problem}</p>}
     {hasRecords&&<label className="agree"><input type="checkbox" checked={agree} onChange={e=>consent(e.target.checked)}/>同意新建，清除原活动的报名、票号、提醒、作品和小结。原方案与对话保留在历史记录。</label>}
     <div className="bs-accept"><button className="eprimary" disabled={!!problem||(hasRecords&&!agree)} onClick={()=>{stop();warn(adopt(draft))}}>{busy?'直接采用基础草案':'采用方案'}</button>
     <button className="esecond" onClick={discard}>放弃草案</button><span>采用后可继续修改每天的流程、分工和预算。</span></div>
   </div>}
 </section>
}

