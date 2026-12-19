import type {Conversation} from './eventCloud'
import {useState,useEffect,useRef} from 'react'
import {ArrowDown,ArrowUp,Check,Copy,Download,Pencil,Plus,Trash2,X} from 'lucide-react'
import {plan,timeSpan,shiftSchedule,program,titleTime,channels,type Setup,type Task,validate} from './eventPlan'
import {Assistant} from './PlanningAssistant'
import {PosterGallery} from './PosterGallery'

type Apply=(next:Setup,publicity?:boolean)=>void|string
export type Editor='info'|'prep'|'copy'|number
type Props={s:Setup,apply:Apply,count:number}
export function EditorDialog({s,count,apply,editor,close}:{editor:Editor,close:()=>void}&Props){
 const ref=useRef<HTMLDialogElement>(null)
 const [draft,update]=useState(s)
 const p=plan(s)
 const [warning,warn]=useState('')
 const tasks=program(s)
 const idx=typeof editor==='number'?editor:-1
 const [task,change]=useState<Task>(tasks[idx]??{title:'',role:'主理人',detail:'',mins:10})
 const channel=s.channel??0
 const [body,write]=useState(p.body)
 const [askDelete,confirm]=useState(false)
 useEffect(()=>{ref.current?.showModal()},[])
 function commit(next:Setup){
  const problem=validate(next,count,s)
  if(problem){warn(problem);return}
  const failed=apply(next)
  if(failed){warn(failed);return}
  close()
 }
 function submit(){
   if(idx>=0){
    tasks[idx]={...task,title:task.title.trim(),role:task.role.trim(),detail:task.detail.trim()}
    commit({...s,tasks})
   }else if(editor==='copy'){
     if(!body.trim()){warn('请填写招募正文。');return}
     const messages={...s.messages,[channel]:body.trim()}
     if(body===plan({...s,messages:undefined}).body)delete messages[channel]
     commit({...s,messages})
   }else commit({...shiftSchedule({...draft,when:s.when},draft.when),theme:draft.theme.trim(),venue:draft.venue.trim()})
 }
 const heading=editor==='info'?'编辑活动信息':editor==='prep'?'编辑筹备单':editor==='copy'?'编辑'+channels[channel]+'文案':tasks[idx]?'编辑环节':'添加环节'
 const first=idx===0?0:tasks.slice(0,idx).reduce((n,t)=>n+t.mins,0)
 return <dialog className="studio-modal" ref={ref} onCancel={close}>
 <div className="esection"><h2>{heading}</h2><button aria-label="关闭编辑" onClick={close}><X size={20}/></button></div>
 <form onSubmit={e=>{e.preventDefault();submit()}}>
 {editor==='info'&&<>
 <label>活动主题<input value={draft.theme} maxLength={20} required onChange={e=>update({...draft,theme:e.target.value})}/></label>
 <label>集合地点<input value={draft.venue} maxLength={32} required onChange={e=>update({...draft,venue:e.target.value})}/></label>
 <div className="studio-pair"><label>开始时间（武汉）<input type="datetime-local" value={draft.when} required onChange={e=>update({...draft,when:e.target.value})}/></label>
 <label>人数上限<input type="number" min={1} max={40} value={draft.limit||''} required onChange={e=>update({...draft,limit:Number(e.target.value)})}/></label></div>
 <p>{s.extraSessions?.length?<>修改开始时间会一起平移所有时段。单独改某一天请用「调整日程」。</>:null}保留本场报名与签到。结束时间根据各环节时长自动计算。改期后请重新导出日历并通知参与者。</p>
 </>}
 {editor==='prep'&&<>
 {([['work','活动目标'],['reserve','人手与时间'],['kit','物料清单'],['risk','应急安排']] as const).map(([key,label])=><label key={key}>{label}<textarea required maxLength={240} value={draft[key]??p[key]} onChange={e=>update({...draft,[key]:e.target.value})}/></label>)}
 <div className="studio-pair">{([['unit','每人物料（元）',12],['fixed','公用耗材（元）',60]] as const).map(([k,title,v])=><label key={k}>{title}<input type="number" defaultValue={s[k]??v} required min={0} max={99999} onChange={e=>update({...draft,[k]:Number(e.target.value)})}/></label>)}</div>
 <p>{plan(draft).budget}</p>
 </>}
 {editor==='copy'&&<>
 <label>招募正文<textarea className="copy-field" required value={body} maxLength={1400} onChange={e=>write(e.target.value)}/></label>
 <button type="button" onClick={()=>write(plan({...s,messages:undefined}).body)}>恢复自动文案</button>
 <p>标题、时间、地点和名额会自动附上。手写正文会保留，请自行核对其中的日期和数字。</p>
 </>}
 {idx>=0&&<>
 <label>环节名称<input required maxLength={24} value={task.title} onChange={e=>change({...task,title:e.target.value})}/></label>
 <div className="studio-pair"><label>负责人或岗位<input required maxLength={16} value={task.role} onChange={e=>change({...task,role:e.target.value})}/></label>
 <label>时长（分钟）<input type="number" required min={1} max={1440} value={task.mins||''} onChange={e=>change({...task,mins:Number(e.target.value)})}/></label></div>
 <label>执行说明<textarea required maxLength={240} value={task.detail} onChange={e=>change({...task,origin:undefined,detail:e.target.value})}/></label>
 <p>本环节 {timeSpan(s,first,first+task.mins)}，后续按顺序自动排时。</p>
 {tasks[idx]&&tasks.length>1&&<button type="button" className="danger" onClick={()=>{if(!askDelete)confirm(true);else commit({...s,tasks:tasks.filter((_,i)=>i!==idx)})}}><Trash2 size={14}/>{askDelete?'确认删除此环节':'删除环节'}</button>}
 </>}
 {warning&&<p role="alert">{warning}</p>}
 <div className="modal-controls"><button type="button" onClick={close}>取消</button><button className="eprimary"><Check size={17}/>保存修改</button></div>
 </form></dialog>
}
export function Flow({s,apply,edit,exportPlan,locked}:{s:Setup,apply:Apply,edit:(key:Editor)=>void,exportPlan:()=>void,locked:boolean}){
 const list=plan(s).tasks
 function move(i:number,d:number){
  const tasks=program(s)
  tasks.splice(i+d,0,tasks.splice(i,1)[0]);apply({...s,tasks})
 }
 return <section className="flow">
 <div className="esection"><h2>执行流程</h2><button onClick={exportPlan}><Download size={16}/>导出策划案</button></div>
 <div className="flow-meta"><span>{list.length} 个环节　·　{titleTime(s)}</span>{!locked&&<button onClick={()=>edit(list.length)}><Plus size={15}/>添加环节</button>}</div>
 {list.map((a,i)=><div key={i} className="etask">
 <time>{a.time}<span>{a.mins} 分钟</span></time>
 <div><button className="task-open" disabled={locked} aria-label={'编辑'+a.title} onClick={()=>edit(i)}>{a.title}{!locked&&<Pencil size={14}/>}</button><i>{a.role}</i><p>{a.detail}</p></div>
 {!locked&&<div className="step-sort"><button disabled={!i} aria-label={'上移'+a.title} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button><button aria-label={'下移'+a.title} disabled={i===list.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button></div>}
 </div>)}
 </section>
}
export function Promo({s,apply,count,edit,locked,save,chat}:{chat:Conversation,s:Setup,count:number,apply:Apply,edit:(key:Editor)=>void,locked:boolean,save:(name:string,data:Blob|string)=>void}){
 const [status,message]=useState('')
 const [view,select]=useState({style:s.style??0,channel:s.channel??0})
 const {style,channel}=locked?view:{style:s.style??0,channel:s.channel??0}
 const p=plan({...s,channel})
 function pick(key:'style'|'channel',n:number){
  message('')
  if(locked)select({...view,[key]:n});else apply({...s,[key]:n})
 }
 return <div className="egrid promo-grid">
 <PosterGallery key={JSON.stringify(s)} s={s} style={style} locked={locked} onStyle={n=>pick('style',n)} apply={apply} save={save}/>
 <div className="studio-stack">
 <section className="copy-panel">
 <div className="esection"><h2>招募文案</h2>{!locked&&<button onClick={()=>edit('copy')}><Pencil size={15}/>编辑正文</button>}</div>
 <div className="copy-tabs">{channels.map((ch,i)=><button key={ch} aria-pressed={channel===i} onClick={()=>pick('channel',i)}>{ch}</button>)}</div>
 <p className="ecopy">{p.copy}</p>
 <button className="eprimary" onClick={async()=>{try{await navigator.clipboard.writeText(p.copy);message('已复制，可粘贴到'+channels[channel])}catch{message('浏览器未授权复制，请选中上方文字或保存文案。')}}}><Copy size={16}/>复制文案</button>
 <button className="esecond" onClick={()=>save(channels[channel]+'招募文案.txt',p.copy)}>保存文案</button>
 <p role="status">{status||'宣传材料仅保存在本机，发布前请核对场地和时间。'}</p>
 </section>
 {!locked&&<Assistant key={JSON.stringify(s)} s={s} apply={apply} count={count} chat={chat} marketing/>}
 </div></div>
}

