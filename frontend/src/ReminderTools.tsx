import {useEffect,useRef,useState} from 'react'
import {CalendarPlus,Check,Download,Mail,RefreshCw,Send,Timer,WifiOff} from 'lucide-react'
import {dateText,slotTimes,scheduleText,type Setup} from './eventPlan'
import {makeCalendar} from '../../shared/eventCalendar.mjs'
import './reminder-tools.css'

export type Mailbox={configured:boolean,recipient?:string}
type Props={onMailbox:(m:Mailbox)=>void,s:Setup,id:string,registered:boolean,download:(name:string,data:string,type:string)=>void}
type MailState='loading'|'offline'|'setup'|'ready'
type Phase='idle'|'confirm'|'demo'|'pending'|'demoDone'|'accepted'|'cancelled'|'error'
const defaultError='未确认发送结果。请先核对收件箱和发件记录，避免重复发送。'
const masked=(address:unknown)=>typeof address==='string'&&address.includes('*')?address:''
function calendarData(s:Setup,lead=30){
 const [first,...rest]=slotTimes(s)
 return {theme:s.theme,venue:s.venue,...first,...(rest.length?{extraSessions:rest}:{}),...(lead===30?{}:{reminderMinutes:lead})}
}
export async function submitQQ(s:Setup,requestId:string,signal:AbortSignal,lead=30,recipient?:string,proof?:string,entryToken?:string){
 const response=await fetch('/event-mail',{method:'POST',signal,
  headers:{'Content-Type':'application/json','X-Activity-Request':'interactive'},
  body:JSON.stringify({requestId,...calendarData(s,lead),...(recipient!==undefined?{recipient,consent:true,proof,entryToken}:{})})})
 const result=await response.json()
 if(response.ok&&result.ok===true&&result.status==='accepted')return ''
 return typeof result.error==='string'?result.error:defaultError
}
export function ReminderTools({s,id,registered,download,onMailbox}:Props){
 const {theme,venue}=s
 const [lead,setLead]=useState(30)
 const event=calendarData(s,lead)
 const [service,configure]=useState<MailState>('loading')
 const [recipient,setRecipient]=useState('')
 const [connecting,connect]=useState(false)
 const [feedback,report]=useState('')
 const [editing,edit]=useState(false)
 const settings=useRef<HTMLDetailsElement>(null)
 const code=useRef<HTMLInputElement>(null)
 const verifying=useRef<AbortController|null>(null)
 function setup(){
   if(!settings.current)return
   settings.current.open=true
   settings.current.scrollIntoView({block:'center'})
   code.current?.focus({preventScroll:true})
 }
 useEffect(()=>{
   const open=()=>{if(location.hash==='#mail')setup()}
   if(service==='setup'||service==='ready')open()
   window.addEventListener('hashchange',open)
   return ()=>window.removeEventListener('hashchange',open)
 },[service])
 async function authorize(test=false){
   if(!code.current||verifying.current||connecting||pending||phase==='confirm')return
   const value=code.current.value.trim()
   code.current.value=''
   if(!/^[a-zA-Z0-9]{16}$/.test(value)){report('请填写 16 位 QQ 邮箱 SMTP 授权码。请勿输入登录密码。');return}
   const ctl=new AbortController()
   verifying.current=ctl
   connect(true);report('')
   try{
     const response=await fetch('/event-mail/configure',{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-Activity-Request':'interactive'},
       body:JSON.stringify({code:value})})
     const data=await response.json()
     if(ctl.signal.aborted)return
     if(response.ok&&data.ok===true&&data.configured===true&&data.provider==='QQ'){
       const address=masked(data.recipient)||recipient
       configure('ready');setRecipient(address);onMailbox({configured:true,recipient:address})
       report(test?'已验证并保存，请在下方确认测试邮件。':'已验证并保存，未发信。')
       edit(false)
       if(test)stage('confirm')
     }else report(response.status===429?'验证过于频繁，请稍后再试。':'未通过验证。请检查管理员 QQ 邮箱是否已开启 SMTP 服务，并核对授权码。')
   }catch{if(!ctl.signal.aborted)report('没有收到验证结果，请检查本机服务后刷新状态。')}
   finally{verifying.current=null;connect(false)}
 }
 const [attempt,check]=useState(0)
 const [phase,stage]=useState<Phase>('idle')
 const [seconds,count]=useState(5)
 const [problem,warn]=useState('')
 const [downloaded,showHelp]=useState(false)
 const request=useRef<AbortController|null>(null)
 const deadline=useRef(0)
 const pending=phase==='pending'||phase==='demo'
 const real=phase==='pending'
 useEffect(()=>{
   const ctl=new AbortController()
   configure('loading')
   fetch('/event-mail',{signal:ctl.signal,cache:'no-store'}).then(async r=>{
    if(!r.ok)throw Error()
    const body=await r.json()
    if(ctl.signal.aborted)return
    if(typeof body.configured!=='boolean'||body.provider!=='QQ')throw Error()
    configure(body.configured?'ready':'setup')
    const address=masked(body.recipient)
    setRecipient(address)
    onMailbox({configured:body.configured,recipient:address})
   }).catch(()=>{if(!ctl.signal.aborted){configure('offline');setRecipient('');onMailbox({configured:false})}})
   return ()=>ctl.abort()
 },[attempt,onMailbox])
 useEffect(()=>()=>{verifying.current?.abort();request.current?.abort()},[])
 useEffect(()=>{
   if(!pending)return
   const update=()=>{
     const remain=Math.max(0,Math.ceil((deadline.current-Date.now())/1000))
     count(remain)
     if(!remain&&phase==='demo')stage('demoDone')
   }
   const timer=setInterval(update,100)
   return ()=>clearInterval(timer)
 },[phase,pending])
 function exportCalendar(){
   download('活动提醒.ics',makeCalendar({id,...event}),'text/calendar;charset=utf-8')
   showHelp(true)
 }
 function cancel(){
   request.current?.abort()
   request.current=null
   report('');stage('cancelled')
 }
 async function send(demo:boolean){
   if(pending||connecting||request.current)return
   if(!demo&&(service!=='ready'||phase!=='confirm'))return
   warn('');count(5);deadline.current=Date.now()+5000
   if(demo){stage('demo');return}
   report('');stage('pending')
   const ctl=new AbortController()
   request.current=ctl
   try{
     const error=await submitQQ(s,crypto.randomUUID(),ctl.signal,lead)
     if(!ctl.signal.aborted){
       report('')
       if(!error)stage('accepted')
       else{warn(error);stage('error')}
     }
   }catch{if(!ctl.signal.aborted){warn(defaultError);stage('error')}}
   finally{if(request.current===ctl)request.current=null}
 }
 return <section className="reminder-tools">
  <div className="tools-heading"><CalendarPlus size={21}/><h2>加入我的日历</h2></div>
  <p>{dateText(s)}<br/>{venue}</p>
  {!!s.extraSessions?.length&&<details className="calendar-slots"><summary>查看全部 {1+s.extraSessions.length} 段</summary><p style={{whiteSpace:'pre-line'}}>{scheduleText(s)}</p></details>}
  <label className="calendar-lead">每段日历提醒<select value={lead} onChange={e=>{setLead(Number(e.target.value));showHelp(false)}}>
   {[[0,'开场时'],[5,'提前 5 分钟'],[15,'提前 15 分钟'],[30,'提前 30 分钟'],[60,'提前 1 小时'],[1440,'提前 1 天'],[2880,'提前 2 天'],[10080,'提前 1 周']].map(([n,label])=><option key={n} value={n}>{label}</option>)}
  </select></label>
  <div className="calendar-row">
   <button className="eprimary" onClick={exportCalendar}><Download size={16}/>导出日历提醒</button>
  </div>
  <p className="tools-helper">{downloaded?'打开下载的 .ics 文件，选择要导入的日历并保存。':'通用 .ics 文件包含全部时段。导入后请在日历中打开通知，改期后请重新导入。'}</p>
  <div className="mail-top">
    <div className="tools-heading"><Mail size={20}/><h2>邮件提醒</h2></div>
    <button className="check-mail" title="重新检查邮箱配置" aria-label="重新检查邮箱配置" disabled={connecting||pending||phase==='confirm'||service==='loading'} onClick={()=>{stage('idle');report('');check(v=>v+1)}}><RefreshCw size={13}/>{service==='loading'?'检查中':service==='ready'?'已授权':service==='setup'?'待授权':'未连接'}</button>
  </div>
  {recipient&&<div className="qq-recipient">管理员邮箱 <strong>{recipient}</strong></div>}
  <p className="tools-helper">测试邮件只发给管理员，附活动日历。{!registered&&'测试无需报名。'}</p>
  {(service==='setup'||service==='ready')&&<details id="qq-setup" ref={settings} className="mail-setup">
    <summary>{service==='ready'?'管理 QQ 邮箱':'配置邮箱'}</summary>
    {!recipient?<p>请先在本机预设管理员 QQ 邮箱。</p>:
     service==='ready'&&!editing?<p>已保存管理员 QQ 邮箱授权。<button type="button" disabled={connecting||pending||phase==='confirm'} onClick={()=>{edit(true);report('')}}>更新授权码</button></p>:<>
     <p>用管理员账号登录 <a href="https://mail.qq.com/" target="_blank" rel="noopener noreferrer">QQ 邮箱网页版</a>，在设置中开启 SMTP 服务并生成授权码。</p>
     <form autoComplete="off" onSubmit={e=>{e.preventDefault();void authorize()}}>
       <label htmlFor="qq-code">QQ 邮箱 SMTP 授权码
         <input id="qq-code" ref={code} placeholder="16 位授权码" type="password" autoComplete="new-password" maxLength={32} required disabled={connecting||pending} spellCheck={false}/>
       </label>
       <p className="qq-note">请勿填写登录密码。验证并保存不会发信，测试邮件需另行确认。</p>
       <div className="qq-actions">
        <button type="submit" className="qq-save" disabled={connecting||pending||phase==='confirm'}>{connecting?'验证中…':'验证并保存'}</button>
        <button type="button" className="qq-auth" onClick={()=>void authorize(true)} disabled={connecting||pending||phase==='confirm'||phase==='accepted'}><Send size={15}/>验证并发测试邮件</button>
       </div>
     </form>
     </>}
     {feedback&&<p className="qq-feedback" role="status">{feedback}</p>}
  </details>}
  {service==='offline'&&<p className="mail-warning"><WifiOff size={16}/>无法连接本机邮件服务，仍可导出日历或预览提醒。</p>}
  {service!=='ready'&&<p className="tools-helper">未授权也能报名。在票夹点「准备邮件」，可复制草稿到 QQ 邮箱手动发送。</p>}
  {phase==='confirm'?<div className="mail-confirm">
    <b>确认向管理员 {recipient} 发送 1 封测试邮件？</b>
    <p>「{theme}」 · 5 秒后提交发送。等待期间请保持本页打开。</p>
    <div className="mail-actions"><button className="eprimary" onClick={()=>send(false)}><Send size={15}/>确认发给本人</button><button onClick={()=>{stage('idle');report('')}}>取消</button></div>
  </div>:pending?<div className="mail-countdown">
    <strong>{seconds||'…'}</strong>
    <div><b>{real?seconds?'秒后提交邮件':'正在提交邮件':'仅预览 · 不报名、不发邮件'}</b>
    <span>{real?'保持报名页打开，收件时间由邮箱决定。':'5 秒后在此显示提醒。'}</span></div>
    {seconds>0&&<button onClick={cancel}>{real?'取消发送':'取消预览'}</button>}
  </div>:<div className="mail-actions">
    {service==='ready'&&<button className="eprimary" disabled={connecting||phase==='accepted'} onClick={()=>stage('confirm')}><Mail size={16}/>发送测试邮件</button>}
    <button className="demo-reminder" disabled={connecting} onClick={()=>send(true)}><Timer size={16}/>仅预览提醒（不报名）</button>
    {service!=='ready'&&<span>仅在本页显示，不发邮件</span>}
  </div>}
  <div role="status" className="mail-result" data-phase={phase}>
   {phase==='demoDone'&&<><b>预览完成 · 未报名，未发送邮件</b><p>活动提醒 · {theme}<br/>{dateText(s)}<br/>{venue}</p></>}
   {phase==='accepted'&&<><b><Check size={16}/>已提交给邮件服务器</b><p>请在管理员邮箱中查收测试邮件和日历附件。若未看到，可检查垃圾邮件。</p></>}
   {phase==='cancelled'&&'已取消倒计时。'}
   {phase==='error'&&problem}
  </div>
 </section>
}
