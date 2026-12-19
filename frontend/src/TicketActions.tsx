import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Copy,Download} from 'lucide-react'
import {makeCalendar} from '../../shared/eventCalendar.mjs'
import {dateText,parts,scheduleText,slotTimes,type Setup} from './eventPlan'
import {openContact,type SealedContact} from './eventContact'

type DraftProps={
 s:Setup,eventId:string,code:string,contact:SealedContact,sender?:string,lead?:number,
 automatic?:string,close:()=>void,download:(name:string,data:string,type:string)=>void
}
export function TicketDraft({s,eventId,code,contact,sender,lead,automatic,close,download}:DraftProps){
 const ref=useRef<HTMLDialogElement>(null)
 const [email,show]=useState('')
 const [status,report]=useState('')
 const [subject,title]=useState('活动提醒 · '+s.theme)
 const [body,write]=useState(['你好，感谢报名「'+s.theme+'」！','',dateText(s),...(s.extraSessions?.length?[scheduleText(s)]:[]),'集合地点 · '+s.venue,'','请在签到时出示报名票号。期待与你见面！','活动主办方'].join('\n'))
 useEffect(()=>{
   ref.current?.showModal()
   let active=true
   openContact(contact,eventId+code).then(address=>{if(active)show(address)}).catch(()=>{if(active)report('无法读取报名邮箱。请使用原报名浏览器和配置。')})
   return ()=>{active=false}
 },[eventId,code])
 async function copy(label:string,text:string){
   try{await navigator.clipboard.writeText(text);report('已复制'+label+'，请粘贴到 QQ 邮箱写信页。')}
   catch{report('未获剪贴板权限，请在上方选中文字复制。')}
 }
 function calendar(){
   const [first,...extraSessions]=slotTimes(s)
   download('活动提醒.ics',makeCalendar({...first,extraSessions,id:eventId,theme:s.theme,venue:s.venue,reminderMinutes:lead}),'text/calendar;charset=utf-8')
 }
 return <dialog className="ticket-draft" ref={ref} onCancel={close}>
   <div className="esection"><h2>准备邮件</h2><button onClick={close}>关闭</button></div>
   <p>用管理员{sender?' '+sender+' ':''}账号登录 QQ 邮箱，点「写信」，依次粘贴收件人、主题和正文。需要日历时，下载后作为附件添加。</p>
   {automatic&&<p role="alert">{automatic==='queued'?'已预约自动发送。若要改用手动方式，请先取消邮件提醒。':automatic==='accepted'?'已提交过邮件，请勿重复发送。':'请先检查自动发送结果，避免重复发信。'}</p>}
   <label>报名邮箱<input readOnly value={email} autoComplete="off"/></label>
   <label>邮件主题<input value={subject} onChange={e=>title(e.target.value)}/></label>
   <label>提醒正文<textarea rows={6} value={body} onChange={e=>write(e.target.value)}/></label>
   <div className="draft-buttons">{[['收件人',email],['主题',subject],['正文',body]].map(([key,value])=><button key={key} disabled={!value} onClick={()=>copy(key,value)}><Copy size={14}/>复制{key}</button>)}
    <button onClick={calendar}><Download size={14}/>下载日历</button>
   </div>
   <p role="status">{status||'此处修改只用于本次手动发信。关闭后不保留草稿。'}</p>
   <a href="https://mail.qq.com/" className="eprimary" target="_blank" rel="noopener noreferrer">打开 QQ 邮箱 <ArrowUpRight size={16}/></a>
   <p>请在 QQ 邮箱中核对后点发送。打开网页不会自动发信。</p>
 </dialog>
}

export function ChangeReminder({s,slot,lead,close,save}:{s:Setup,slot:number,lead:number,close:()=>void,save:(slot:number,minutes:number)=>string}){
 const ref=useRef<HTMLDialogElement>(null)
 const [error,warn]=useState('')
 useEffect(()=>{ref.current?.showModal()},[])
 return <dialog ref={ref} onCancel={close}>
  <h2>调整提醒</h2>
  <form onSubmit={e=>{
   e.preventDefault()
   const data=new FormData(e.currentTarget)
   const error=save(Number(data.get('newSlot')),Number(data.get('newLead')))
   if(error)warn(error)
   else close()
  }}>
   <label>提醒对应时段<select name="newSlot" defaultValue={slot}>{parts(s).map((x,i)=><option key={i} value={i}>第 {i+1} 段 · {dateText(x)}</option>)}</select></label>
   <label>提前分钟数<input name="newLead" type="number" min={0} max={525600} defaultValue={lead} required/></label>
   <p>将替换原提醒时间，0 表示开场时提醒。如果已预约邮件，它也将同步调整。</p>
   {error&&<p role="alert">{error}</p>}
   <button className="eprimary">保存提醒</button><button type="button" className="esecond" onClick={close}>取消</button>
  </form>
 </dialog>
}
