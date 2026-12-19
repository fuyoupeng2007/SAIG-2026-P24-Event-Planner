import {ReceiptQR} from './EventQR'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Bell,Check,Clock,Ticket,Timer} from 'lucide-react'
import {china,type Setup} from './eventPlan'
import {validEmail} from './eventContact'
import type {Mailbox} from './ReminderTools'
import './registration-guide.css'

type Slot={when:string,minutes:number}
type Entry={code:string,token?:string,confirmation?:string,arrived:boolean,sent:boolean,due:number,demo?:boolean,mail?:{status:string}}
type Props={
  eventId:string
  sendingConfirmation?:boolean
  verificationOnly?:boolean
  s:Setup
  slots:Slot[]
  tickets:Entry[]
  mailbox:Mailbox
  register:(form:HTMLFormElement)=>void
  checkIn:(code:string)=>void
}

const at=(when:string)=>Date.parse(when+':00+08:00')
const dateTime=(ms:number)=>china(ms).replace('T',' ')
function slotText({when,minutes}:Slot){
  const end=china(at(when)+minutes*60000)
  return when.replace('T',' ')+' – '+(when.slice(0,10)===end.slice(0,10)?end.slice(11):end.replace('T',' '))
}

function countdown(ms:number){
  const seconds=Math.ceil(ms/1000)
  if(seconds<=0)return '正在提醒…'
  if(seconds<60)return seconds+' 秒后提醒'
  const days=Math.floor(seconds/86400)
  const clock=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]
    .map(n=>String(n).padStart(2,'0')).join(':')
  return '还剩 '+(days?days+' 天 ':'')+clock
}

function openMailbox(){
  location.hash='#mail'
  const panel=document.querySelector<HTMLDetailsElement>('#qq-setup')
  if(panel){
    panel.open=true
    panel.scrollIntoView({block:'center'})
    panel.querySelector<HTMLInputElement>('#qq-code')?.focus({preventScroll:true})
  }
}

type Challenge={id:string,eventId:string,expires:number,linked?:boolean}
function linkedChallenge():Challenge|undefined{
  const match=/^#code=([a-f0-9-]{36})\.([a-f0-9-]{36})$/i.exec(location.hash)
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
  if(match&&uuid.test(match[1])&&uuid.test(match[2])){
    // Only the server knows when an externally requested code was issued.
    return {id:match[1],eventId:match[2],expires:Infinity,linked:true}
  }
}
function useVerification(eventId:string,email:string,now:number){
  const [challenge,setChallenge]=useState(linkedChallenge)
  const [proof,setProof]=useState('')
  const [otp,setOtp]=useState('')
  const [pending,setPending]=useState<'code'|'verify'>()
  const [error,warn]=useState('')
  const current=useRef<AbortController|null>(null)
  const cooldown=useRef(new Map<string,number>())
  const retry=Math.max(0,Math.ceil(((cooldown.current.get(email)??0)-now)/1000))
  const expired=!!challenge&&now>=challenge.expires

  useEffect(()=>{
    for(const [address,until] of cooldown.current)if(until<=now)cooldown.current.delete(address)
  },[now])
  useEffect(()=>()=>current.current?.abort(),[])

  function leaveLink(){
    if(challenge?.linked&&location.hash.startsWith('#code='))history.replaceState(null,'','#reminders')
  }
  function reset(editingAddress=false){
    current.current?.abort()
    current.current=null
    setPending(undefined);warn('');setOtp('');setProof('')
    if(!editingAddress||!challenge?.linked){leaveLink();setChallenge(undefined)}
  }
  async function request(action:'code'|'verify'){
    if(current.current||!validEmail(email)||proof)return
    if(action==='code'&&retry>0)return
    if(action==='verify'&&(!challenge||expired||otp.length!==6))return
    const ctl=new AbortController()
    current.current=ctl
    setPending(action);warn('')
    const verify=action==='verify'
    if(!verify){leaveLink();setChallenge(undefined);setOtp('')}
    const body=verify?{recipient:email,eventId:challenge!.eventId,challenge:challenge!.id,code:otp}
      :{recipient:email,consent:true,eventId}
    try{
      const response=await fetch('/event-mail/'+action,{
        method:'POST',headers:{'X-Activity-Request':'interactive','Content-Type':'application/json'},
        body:JSON.stringify(body),signal:ctl.signal
      })
      const data=await response.json()
      if(current.current!==ctl||ctl.signal.aborted)return
      const value=verify?data.proof:data.challenge
      if(!response.ok||data.ok!==true||typeof value!=='string'||!value.trim()){
        warn(response.status===429?'操作过于频繁，请稍后再试。':verify?'验证失败，请核对邮箱和验证码是否正确或已过期。':'未能提交验证码邮件，请稍后重试。')
        return
      }
      if(verify){
        leaveLink();setProof(value);setOtp('');setChallenge(undefined)
      }else{
        const sent=Date.now()
        cooldown.current.set(email,sent+60000)
        setChallenge({id:value,eventId,expires:sent+300000})
      }
    }catch{
      if(!ctl.signal.aborted)warn('未收到验证服务的响应，请稍后再试。')
    }finally{
      if(current.current===ctl){current.current=null;setPending(undefined)}
    }
  }
  return {challenge,proof,otp,setOtp,pending,error,retry,expired,request,reset}
}

export function RegistrationGuide({eventId,sendingConfirmation=false,verificationOnly=false,s,slots,tickets,mailbox,register,checkIn}:Props){
  const [time,setTime]=useState('normal')
  const [choice,setChoice]=useState(0)
  const [amount,setAmount]=useState('1')
  const [unit,setUnit]=useState('60')
  const [exact,setExact]=useState('')
  const [now,setNow]=useState(Date.now)
  const agree=useRef<HTMLInputElement>(null)
  const [anonymous,setAnonymous]=useState(false)
  const [email,setEmail]=useState('')
  const [automatic,setAutomatic]=useState(false)
  const [confirmation,confirm]=useState(true)
  const validAddress=validEmail(email)
  const verification=useVerification(eventId,email,now)
  const {challenge,proof,otp,pending,error,retry,expired}=verification
  const needsVerification=mailbox.configured&&!anonymous&&!!email&&!proof
  const canSend=validAddress&&mailbox.configured&&!anonymous&&!!proof
  const emailRequired=!anonymous&&(time!=='demo'||(canSend&&automatic))
  const receipt=useRef<HTMLDivElement>(null)
  const focusTicket=useRef(false)
  const latest=tickets[0]
  const index=slots[choice]?choice:0
  const starts=at(slots[index]?.when??s.when)
  const full=tickets.length>=s.limit
  const closed=now>=at(slots[0]?.when??s.when)
  const stage=!latest?0:latest.arrived?3:latest.sent?2:1

  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[])
  useEffect(()=>{
    if(!latest||!focusTicket.current)return
    focusTicket.current=false
    receipt.current?.focus({preventScroll:true})
    receipt.current?.scrollIntoView({block:'nearest'})
  },[latest?.code])

  function addressChanged(value?:string){
    verification.reset(value!==undefined)
    setEmail(value??'')
    setAutomatic(false);confirm(true)
    if(agree.current)agree.current.checked=false
  }
  useEffect(()=>{
    if(!mailbox.configured){setAutomatic(false);confirm(true)}
  },[mailbox.configured])

  function tryReminder(){
    setTime('demo')
    addressChanged();setAnonymous(false)
    if(agree.current){
      agree.current.focus({preventScroll:true})
      agree.current.scrollIntoView({block:'center'})
    }
  }
  // The parent resets the native form only after a successful registration.
  function afterRegistration(){
    setTime('normal');setChoice(0);setAmount('1');setUnit('60');setExact('')
    addressChanged();setAnonymous(false)
    setNow(Date.now())
    focusTicket.current=true
  }

  const lead=time==='custom'?Number(amount)*Number(unit):30
  const due=time==='exact'?at(exact):starts-lead*60000
  function reminderPreview(){
    if(time==='demo')return automatic?'确认报名后约 5 秒提交邮件，送达时间由邮箱决定。':'确认报名后等 5 秒，看到网页提醒即可签到。'
    if(time==='exact'&&!exact)return '请选择提醒日期和时间，按武汉时间计算。'
    if(time==='custom'&&(!Number.isSafeInteger(Number(amount))||Number(amount)<1))return '请输入正整数。'
    if(time==='custom'&&lead>525600)return '最多提前 365 天提醒。'
    if(!Number.isFinite(due)||!Number.isFinite(new Date(due).getTime()))return '请检查提醒时间。'
    if(time!=='exact'&&due<=now)return '已到预设提醒时间，报名后立即提醒。'
    if(due<=now)return '提醒时间已过，请选择未来的时间。'
    if(due>starts)return '提醒时间不能晚于所选时段的开场时间。'
    return dateTime(due)+' 提醒（武汉时间）'
  }

  const addressFields=<>
      <div className="reg-email-head">
        <label htmlFor="reg-email">报名邮箱 <span aria-hidden="true">{emailRequired?'必填':anonymous?'免填':'选填'}</span></label>
        {!verificationOnly&&<label className="agree"><input type="checkbox" name="anonymous" checked={anonymous}
          onChange={e=>{setAnonymous(e.target.checked);addressChanged()}}/>仅用匿名票号</label>}
      </div>
      <div className="reg-email-row">
      <input id="reg-email" type="email" name="email" aria-label="报名邮箱" value={email} disabled={anonymous}
        required={emailRequired} autoComplete="off" maxLength={254}
        onChange={e=>addressChanged(e.currentTarget.value)} placeholder={anonymous?'仅接收网页提醒':verificationOnly?'填写收件邮箱':'填写报名者的收件邮箱'}/>
      {!verificationOnly&&mailbox.configured&&!anonymous&&!proof&&<button type="button"
        disabled={!validAddress||!!pending||retry>0||closed||full} onClick={()=>void verification.request('code')}>
        {pending==='code'?'正在提交…':retry>0?Math.min(60,retry)+' 秒后重发':challenge?'重新发送':'发送验证码'}
      </button>}
      </div>
      {(mailbox.configured||challenge?.linked||proof)&&!anonymous&&<div className="reg-verification">
        {!verificationOnly&&(closed||full)&&(challenge?.linked||proof)&&<p>本场不可报名，仅核验邮箱。</p>}
        {proof?<p className="reg-verified" role="status"><Check size={15}/>邮箱已验证</p>:
          <p>{challenge?.linked?'请填写收件邮箱和已收到的验证码。':challenge?
            '验证邮件已提交，请查收。验证码仅用于本次报名验证，5 分钟有效。':
            '点击发送即同意接收一封验证邮件。验证码仅用于本次报名，5 分钟有效。'}</p>}
        {challenge&&!proof&&<div className="reg-email-row">
          <input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            aria-label="邮箱验证码" placeholder="6 位验证码" value={otp} disabled={!!pending||expired}
            onChange={e=>verification.setOtp(e.target.value.replace(/\D/g,''))}/>
          <button type="button" disabled={!validAddress||otp.length!==6||!!pending||expired||(!challenge.linked&&(closed||full||verificationOnly))}
            onClick={()=>void verification.request('verify')}>{pending==='verify'?'正在验证…':'验证邮箱'}</button>
        </div>}
        {(expired||error)&&<p role="alert">{expired?'验证码已过期，请重新发送。':error}</p>}
      </div>}
  </>
  if(verificationOnly)return <section className="registration-guide">
    <h2>验证邮箱</h2>
    <p>本场已结场，不可报名，仅核验邮箱。</p>
    {proof?<p role="status"><Check size={15}/> 邮箱已验证，核验成功。</p>:
      challenge?.linked?addressFields:<p>请使用验证码对应的核验链接打开本页。</p>}
  </section>

  return <section className="registration-guide">
    <div className="reg-heading">
      <h2>现场报名表</h2>
      <button type="button" className="reg-demo" disabled={full||closed} onClick={tryReminder}>
        <Timer size={16}/>体验 5 秒提醒
      </button>
    </div>
    <ol className="reg-steps" aria-label="报名流程">
      {['报名领票','网页提醒','到场签到'].map((label,i)=>{
        const done=i===1?latest?.sent:stage>i
        return <li key={label} data-done={done} aria-current={stage===i?'step':undefined}>
          <span>{done?<Check size={14}/>:i+1}</span>{label}
        </li>
      })}
    </ol>

    {latest?<div className="reg-receipt" tabIndex={-1} ref={receipt}
      data-stage={latest.arrived?'done':latest.sent?'reminded':'waiting'}>
      <div className="reg-success">
        <div className="reg-summary">
          <div className="reg-status" role="status"><strong><Check size={16}/>{latest.arrived?'已签到':'报名成功'}</strong>{latest.sent&&!latest.arrived&&<span>已提醒</span>}</div>
          <span>报名编号</span><b>{latest.code}</b>
          {latest.confirmation?<p role="status">{latest.confirmation==='accepted'?'确认邮件已提交，请查收编号和签到二维码。':latest.confirmation==='sending'&&sendingConfirmation?'正在发送报名确认邮件…':'未确认邮件是否送达，请先保存二维码。'}</p>:
            <p>{latest.arrived?'本票已核验。':'请保存二维码，到场时出示。'}</p>}
        </div>
        {latest.token&&!latest.arrived&&<ReceiptQR key={latest.token} token={latest.token}/>}
      </div>
      {latest.arrived?<p>{latest.sent?'签到完成，已走完报名流程。':'已提前签到，网页提醒仍会按计划显示。'}</p>:latest.sent?
        <div className="reg-checkin"><span><Bell size={16}/>收到网页提醒，凭票签到。</span>
          <button type="button" onClick={()=>checkIn(latest.code)}><Check size={15}/>完成签到</button>
        </div>:
        <div className="reg-timer"><Clock size={16}/><time role="timer">{countdown(latest.due-now)}</time>
          {!latest.demo&&<span>{dateTime(latest.due)}（武汉）</span>}
        </div>}
      {latest.mail&&<p>{({queued:'已预约邮件',sending:'邮件提交中，请保持页面打开',accepted:'邮件已提交',unknown:'未确认发送，请核对邮箱'} as Record<string,string>)[latest.mail.status]}</p>}
    </div>:<p className="reg-intro">填写邮箱并验证，勾选同意后点击「确认报名」。报名成功后可查收编号和签到二维码。</p>}

    <form onSubmit={e=>{e.preventDefault();if(!needsVerification&&!pending)register(e.currentTarget)}} onReset={afterRegistration}>
      <p className="reg-policy">{latest?'继续为下一人报名。':'每次登记 1 人，报名后可在票夹下载签到二维码。'}
        {slots.length>1?'一张票覆盖全部时段，首场开始后停止报名。':'仅用匿名票号可免填邮箱。'}
      </p>
      {addressFields}
      <input type="hidden" name="proof" value={proof}/>
      <div hidden={slots.length<2}>
        <label>提醒对应时段（武汉时间）
          <select name="slot" value={index} onChange={e=>setChoice(Number(e.target.value))}>
            {slots.map((slot,i)=><option key={i} value={i}>第 {i+1} 段 · {slotText(slot)}</option>)}
          </select>
        </label>
      </div>
      <label>提醒时间
        <select name="time" value={time} onChange={e=>setTime(e.target.value)}>
          <option value="normal">开场前 30 分钟（不足则立即）</option>
          <option value="demo">报名后 5 秒 · 快速体验</option>
          <option value="custom">自定义提前时间</option>
          <option value="exact">指定日期和时间</option>
        </select>
      </label>
      {time==='custom'&&<div className="reg-offset">
        <label>开场前<input name="amount" type="number" min="1" step="1" required value={amount}
          onChange={e=>setAmount(e.target.value)}/></label>
        <label>单位<select name="unit" value={unit} onChange={e=>setUnit(e.target.value)}>
          <option value="1">分钟</option><option value="60">小时</option><option value="1440">天</option>
        </select></label>
      </div>}
      {time==='exact'&&<label>指定提醒时间（武汉时间）
        <input name="exact" type="datetime-local" value={exact} required onChange={e=>setExact(e.target.value)}/>
      </label>}
      <p className="reg-preview" aria-live="polite"><Bell size={14}/>{reminderPreview()}</p>
      <div className="reg-mail">
        <label className="agree"><input type="checkbox" name="mailConfirmation" disabled={!canSend}
          checked={canSend&&confirmation} onChange={e=>confirm(e.target.checked)}/>报名成功后发确认邮件，含报名编号、签到二维码和日历</label>
        <label className="agree"><input type="checkbox" name="mailReminder" disabled={!canSend}
          checked={canSend&&automatic} onChange={e=>setAutomatic(e.target.checked)}/>到时由主办方自动发邮件，附签到二维码和日历</label>
        <p>管理员 QQ 邮箱 {mailbox.recipient||'未设置'}
          {!mailbox.configured&&<button type="button" onClick={openMailbox}>配置 QQ 邮箱 <ArrowUpRight size={13}/></button>}
        </p>
        <p>{anonymous?'仅接收本机网页提醒。':
          !mailbox.configured?'管理员邮箱未配置，填写邮箱后只能手动发信。':
          !proof?'验证邮箱后默认发送报名确认信，可取消勾选。':
          automatic?'请保持工作台打开。到时将向报名邮箱发送活动提醒。':confirmation?'确认报名后立即发信。定时提醒可另外选择。':
          '主办方可在票夹中点击「准备邮件」手动发信。'}</p>
      </div>
      <label className="agree reg-consent"><input required name="agree" ref={agree} type="checkbox"/>
        {email?'同意主办方为本次活动向报名邮箱发信，结场后清除邮箱和票号。':'同意票号仅用于本场签到与提醒，结场后清除。'}
      </label>
      <button className="eprimary" disabled={full||closed||needsVerification||!!pending}><Ticket size={18}/>{full?'已满额':closed?'已截止':'确认报名'}</button>
      <p className="reg-foot">{time==='demo'?'体验也会占用 1 个名额。未签到时可在票夹取消报名。':'网页提醒在本机显示，关闭后重新打开可补看。'}</p>
    </form>
  </section>
}
