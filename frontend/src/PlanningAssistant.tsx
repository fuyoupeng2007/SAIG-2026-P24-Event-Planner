import {deviceReply} from './deviceAdvice'
import {VoiceBrief} from './VoiceBrief'
import {useState,useEffect,useRef} from 'react'
import {ArrowUpRight,ChevronDown,Send,Sparkles} from 'lucide-react'
import {plan,type Setup} from './eventPlan'
import {propose,type Proposal} from './eventAgent'
import {
 contextRounds,conversationKey,generate,recentHistory,refreshConversation,retainedRounds,saveConversation,type Conversation
} from './eventCloud'
import './planningAssistant.css'

type Props={s:Setup,count:number,apply:(next:Setup,publicity?:boolean)=>void}
const plain=(text:string)=>text.replace(/\*\*(.+?)\*\*/g,'$1')

export function Assistant({s,count,apply,marketing=false,chat}:Props&{marketing?:boolean,chat:Conversation}){
 const [local,toggle]=useState(chat.local)
 const [device,onDevice]=useState(chat.device)
 const [query,write]=useState('')
 const [answer,preview]=useState<Proposal>()
 const [error,warn]=useState('')
 const [reply,say]=useState('')
 const [pending,setPending]=useState(false)
 const [question,asked]=useState('')
 const [{completed,rounds},setPast]=useState({completed:chat.completed,rounds:chat.rounds})
 const current=useRef<AbortController|null>(null)
 const [seconds,elapsed]=useState(0)
 useEffect(()=>{
   function sync(){
     if(refreshConversation(chat)){
       current.current?.abort()
       clearResult();renderChat()
     }
   }
   function changed(e:StorageEvent){if(e.key===conversationKey(chat.id)||e.key===null)sync()}
   sync()
   window.addEventListener('storage',changed)
   window.addEventListener('pageshow',sync)
   return ()=>{
     current.current?.abort()
     window.removeEventListener('storage',changed)
     window.removeEventListener('pageshow',sync)
   }
 },[chat])
 useEffect(()=>{
  if(!pending)return
  const timer=setInterval(()=>elapsed(n=>n+1),1000)
  return ()=>clearInterval(timer)
 },[pending])
 function clearResult(){warn('');preview(undefined);say('');asked('')}
 function renderChat(){
   toggle(chat.local);onDevice(chat.device)
   setPast({completed:chat.completed,rounds:chat.rounds})
 }
 function persist(){
   const saved=saveConversation(chat)
   renderChat()
   if(!saved){
     clearResult()
     warn('对话已在其他标签页更新，请核对后重试。')
   }
   return saved
 }
 function switchMode(i:number){
   const on=i===1,offline=i===0
   if(on===local&&offline===device)return
   clearResult();write('');chat.local=on;chat.device=offline;persist()
 }
 function reset(){
   clearResult();write('')
   chat.completed=0
   chat.rounds=[]
   if(persist()&&chat.volatile)warn('无法确认已清除浏览器中的旧记录，请检查本地存储权限。')
 }
 const hints=device?marketing?['写一段朋友圈宣传文案','拟一段招募文案','想三个展览标题']:['怎么布置现场？','写一段招募文案','写一份物料清单']:local?marketing?['写一段朋友圈文案','做一版小红书宣传','换成青竹月窗海报']:['加 10 分钟茶歇','压缩到 60 分钟','写朋友圈文案','检查方案']:marketing?['写一版有画面感的朋友圈招募，突出体验细节，不超过120字。','帮我写一篇小红书笔记，标题有悬念，正文自然一点。']:['让孩子也能投入其中，帮我改成亲子互动，保持总时长。','如果忽然下雨，怎样让活动照常进行？','写一条有老街气息的朋友圈招募。']
 async function ask(q:string){
   if(!q.trim()||current.current)return
   clearResult()
   if(refreshConversation(chat)){
     renderChat()
     warn('对话已在其他标签页更新，请核对后重试。')
     return
   }
   if(local){
     write(q)
     try{preview(propose(s,q,count))}catch(e){warn((e as Error).message)}
     return
   }
   const ctl=new AbortController()
   current.current=ctl
   elapsed(0);setPending(true);asked(q);write('')
   try{
    const result=device?await deviceReply(s,q,chat,count,ctl.signal):await generate(s,q,recentHistory(chat),count,ctl.signal)
    if(ctl.signal.aborted)return
    chat.rounds=[...chat.rounds,result.round].slice(-retainedRounds)
    chat.completed++
    if(!persist()){write(q);return}
    say(plain(result.round.answer))
    if(result.proposal.changes.length||result.proposal.publicity)preview(result.proposal)
   }catch(e){
    asked('');write(q);warn(ctl.signal.aborted?'已停止，没有更改活动。':(e as Error).message)
   }finally{current.current=null;setPending(false)}
 }
 const changed=answer&&JSON.stringify(s)!==JSON.stringify(answer.next)
 return <section className="eagent">
 <div className="agent-title"><span><Sparkles size={19}/></span><b>策划助手</b>
 <div className="brain-mode">{['本机 AI','本地规则','Codex'].map((m,i)=><button key={m} disabled={pending} aria-pressed={i===0?device:i===1?local:!local&&!device} onClick={()=>switchMode(i)}>{m}</button>)}</div></div>
 {device?<p className="brain-note">在这台电脑上继续策划。可以请助手建议流程、起草文案。修改需你确认。</p>:local?<p>快速改参数和套用模板，预览后再决定。本地操作不计轮数。</p>:<p className="brain-note">可选联网对话 · GPT-6.3 Astra · High　使用本机 Codex 订阅<br/>发送方案、提问和最近 {contextRounds} 轮 Codex 对话，不含票夹。请勿填写个人信息。</p>}
 <div className="brain-log round-log">
   <div className="round-tools">
     <span className="round-count" role="status">本场已完成 <strong>{completed}</strong> 轮</span>
     {completed>0&&<button disabled={pending} onClick={reset}>清空对话</button>}
   </div>
   {!chat.volatile&&<p className="round-storage">本浏览器按活动保留最近 {retainedRounds} 轮，可点「清空对话」删除本场记录。</p>}
   {completed>0&&<details>
     <summary>最近 {rounds.length} 轮对话<ChevronDown size={15}/></summary>
     <div className="round-list">
       {rounds.slice().reverse().map(({question,answer,suggestions,device:offline},i)=>
         <details key={completed-i}>
           <summary><b>第 {completed-i} 轮</b><span>{offline?'本机 · ':''}{question}</span><ChevronDown size={15}/></summary>
           <p><b>我　</b>{question}</p>
           <p><b>助手　</b>{plain(answer)}</p>
           {suggestions&&<p><b>建议摘要　</b>{suggestions}</p>}
         </details>)}
     </div>
   </details>}
 </div>
 {chat.volatile&&<p role="alert">{chat.sessionOnly?'浏览器无法长期保存对话，目前只保存在此标签页。':'浏览器无法保存对话，刷新后记录可能丢失。'}</p>}
 {question&&<p className="brain-question">{question}</p>}
 {pending&&<div className="brain-wait" role="status">第 {completed+1} 轮正在构思 · {seconds} 秒<button onClick={()=>current.current?.abort()}>停止生成</button></div>}
 {reply&&<p className="brain-reply">{reply}</p>}
 {error&&<p role="alert">{error}</p>}
 {answer&&<div className="agent-preview" aria-live="polite">
 {answer.changes.map((v,i)=><p key={i}>{v}</p>)}
 {answer.publicity&&<p className="preview-body">{plan(answer.next).copy}</p>}
 {changed&&<button className="eprimary" onClick={()=>apply(answer.next,answer.publicity)}>应用修改<ArrowUpRight size={16}/></button>}
 {!changed&&answer.publicity&&<button className="eprimary" onClick={()=>apply(answer.next,true)}>查看宣传海报</button>}
 <button className="agent-close" onClick={()=>{clearResult();write('')}}>{changed?'放弃':'关闭建议'}</button></div>}
 {device&&<VoiceBrief followUp disabled={pending} onText={q=>void ask(q)}/>}
 <form onSubmit={e=>{e.preventDefault();ask(query)}}>
 <textarea value={query} disabled={pending} aria-label="告诉策划助手" maxLength={local?240:device?480:800} placeholder={device?'比如，帮我写一段招募文案':local?'人数改为 20 人，签到改为 15 分钟':completed?`第 ${completed+1} 轮，继续追问或细化上一版…`:marketing?'告诉我想吸引谁、用什么语气…':'孩子们坐不住，有什么更好玩的办法？'} onChange={e=>{write(e.target.value);warn('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();ask(query)}}}/>
 <button aria-label="发送给助手" disabled={!query.trim()||pending}><Send size={17}/></button></form>
 {!pending&&<div className="agent-chips">{hints.map((h,i)=><button key={h} onClick={()=>local?ask(h):write(h)}>{local||device?h:(marketing?['朋友圈招募','小红书笔记']:['亲子互动','雨天预案','宣传文案'])[i]}</button>)}</div>}
 </section>
}
