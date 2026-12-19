import {useEffect,useRef,useState} from 'react'
import {CalendarDays,ChevronDown,Plus,Trash2,Undo2} from 'lucide-react'
import {china} from './eventPlan'
import './schedule-editor.css'

export type SlotTime={when:string,minutes:number,source?:number}
type Props={value:SlotTime[],onChange:(list:SlotTime[])=>void}
const dayMs=86400000
const maxSlots=366
const dateOf=(slot:SlotTime)=>slot.when.slice(0,10)
const startOf=(slot:SlotTime)=>Date.parse(slot.when+':00+08:00')
const endOf=(slot:SlotTime)=>startOf(slot)+60000*slot.minutes

function validStart(slot:SlotTime){
 return typeof slot?.when==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(slot.when)&&
   !slot.when.startsWith('0000-')&&Number.isFinite(startOf(slot))&&china(startOf(slot))===slot.when
}

export function scheduleProblem(value:SlotTime[]):string{
 if(!Array.isArray(value)||!value.length||value.length>maxSlots)return '请安排 1–366 个时段。'
 for(let i=0;i<value.length;i++){
  const slot=value[i],prefix='第 '+(i+1)+' 段'
  if(!validStart(slot))return prefix+'的开始日期或时间无效。'
  if(!Number.isInteger(slot.minutes)||slot.minutes<1||slot.minutes>1440)return prefix+'请填写结束时间，每段为 1 分钟至 24 小时。'
  if(china(endOf(slot)).startsWith('+'))return prefix+'的结束日期超出范围。'
  if(i&&startOf(slot)<startOf(value[i-1]))return prefix+'开始过早，请按开始时间先后排列。'
  if(i&&startOf(slot)<endOf(value[i-1]))return prefix+'与第 '+i+' 段重叠，请检查起止时间和跨夜安排。'
 }
 return ''
}

function durationText(minutes:number){
 const hours=Math.floor(minutes/60),rest=minutes%60
 return [hours?hours+' 小时':'',rest?rest+' 分钟':''].filter(Boolean).join(' ')
}
function clock(time:string){return Number(time.slice(0,2))*60+Number(time.slice(3))}
function span(start:string,end:string){
 if(!start||!end)return 0
 const difference=clock(end)-clock(start)
 return difference>0?difference:difference+1440
}

export function ScheduleEditor({value,onChange}:Props){
 const first=value[0]
 const days=Array.from(new Set(value.map(dateOf)))
 const count=days.length
 const [amount,setAmount]=useState<string>()
 const [pending,ask]=useState<'repeat'|'shorten'>()
 const [note,report]=useState('')
 const [undo,remember]=useState<{before:SlotTime[],after:SlotTime[]}>()
 const picker=useRef<HTMLInputElement>(null)
 const target=Number(amount??count)
 const problem=scheduleProblem(value)
 const outOfOrder=value.every(validStart)&&value.some((s,i)=>i>0&&startOf(s)<startOf(value[i-1]))
 const firstOnDay=(i:number)=>i===0||dateOf(value[i])!==dateOf(value[i-1])
 const total=durationText(value.reduce((sum,s)=>sum+s.minutes,0))
 useEffect(()=>{
  picker.current?.setCustomValidity(pending?'请先确认或取消批量调整。':target!==count?'请先点击「设置天数」或取消天数调整。':'')
 },[target,count,pending])

 function cancel(){setAmount(undefined);ask(undefined);report('')}
 function update(next:SlotTime[],bulk=false){
  cancel()
  remember(bulk?{before:value,after:next}:undefined)
  onChange(next)
 }
 function patch(i:number,fields:Partial<SlotTime>){
  update(value.map((s,k)=>k===i?{...s,...fields}:s))
 }
 function batch(next:SlotTime[]){
  const issue=scheduleProblem(next)
  if(issue){report('未更改日程。'+issue);ask(undefined);return}
  update(next,true)
 }
 function resize(n:number){
  cancel()
  if(!Number.isInteger(n)||n<1||n>maxSlots){report('活动天数请输入 1–366 的整数。');return}
  if(n===count)return
  if(n<count){setAmount(String(n));ask('shorten');return}
  if(problem){report('请先修正已有时段。');return}
  if(value.length+n-count>maxSlots){report('每天可安排多个时段，合计最多 366 段。');return}
  const last=value[value.length-1]
  const base=Date.parse(dateOf(last)+'T'+first.when.slice(11)+':00+08:00')
  const more=Array.from({length:n-count},(_,i)=>({...first,when:china(base+(i+1)*dayMs)}))
  batch([...value,...more])
 }
 function confirm(){
  if(pending==='shorten'){
   const keep=new Set(days.slice(0,target))
   batch(value.filter(s=>keep.has(dateOf(s))))
  }else if(pending==='repeat'){
   batch(value.map((s,i)=>firstOnDay(i)?{...s,when:dateOf(s)+first.when.slice(10),minutes:first.minutes}:s))
  }
 }
 function skip(i:number){
  batch(value.map((s,k)=>k<i?s:{...s,when:china(startOf(s)+dayMs)}))
 }
 function insert(i:number){
  const s=value[i],end=endOf(s)
  const midnight=Date.parse(dateOf(s)+'T00:00:00+08:00')+dayMs
  const next=value[i+1]?startOf(value[i+1]):Infinity
  const available=(Math.min(midnight,next)-end)/60000
  if(available<1){report('这段之后当天没有空位，请先提前结束时间或加一天。');return}
  // 留出一小时休息。空档较短时优先放下完整时段。
  const rest=Math.min(60,Math.max(0,available-s.minutes))
  const extra={...s,when:china(end+rest*60000),minutes:Math.min(s.minutes,available-rest)}
  batch([...value.slice(0,i+1),extra,...value.slice(i+1)])
 }

 return <div className="schedule-editor">
  <div className="schedule-head">
   <b><CalendarDays size={17}/>活动日程</b>
   <span aria-live="polite">{count} 天 · {value.length} 段{!problem&&' · 共 '+total}</span>
  </div>
  <div className="schedule-tools">
   <label>为期<input type="number" ref={picker} aria-label="活动天数" min={1} max={maxSlots} step={1}
    value={amount??count} onChange={e=>{ask(undefined);report('');setAmount(e.target.value)}}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();resize(target)}}}/>天</label>
   <button type="button" onClick={()=>resize(target)}>设置天数</button>
   {amount!==undefined&&target!==count?pending?null:<button type="button" onClick={cancel}>取消调整</button>:
    <button type="button" className="schedule-three" onClick={()=>resize(3)}>一键排 3 天</button>}
   <button type="button" disabled={!!problem||value.length>=maxSlots} onClick={()=>resize(count+1)}><Plus size={14}/>加一天</button>
   {count>1&&<button type="button" disabled={!value.every(validStart)||!first.minutes}
    onClick={()=>{cancel();ask('repeat')}}>统一每天首段时间</button>}
  </div>
  {pending&&<div className="schedule-question" role="status">
   {pending==='shorten'?'只保留前 '+target+' 天，后面 '+(count-target)+' 天的全部时段将被移除。':
     '将每天第一段改成 '+first.when.slice(11)+' 至 '+(first.minutes+clock(first.when.slice(11))>=1440?'次日 ':'')+china(endOf(first)).slice(11)+'。其余时段保留。'}
   <div><button type="button" onClick={cancel}>取消调整</button><button type="button" onClick={confirm}>{pending==='shorten'?'确认缩短':'确认统一'}</button></div>
  </div>}
  <details className="schedule-guide">
   <summary>如何安排跨夜、午休和休息日<ChevronDown size={14}/></summary>
   <p>按开始日期计算天数。增加天数会在末尾续排，每个新增日沿用第一段时间。已有时段保持不变。</p>
   <p>修改开始时间会保留时长。结束早于开始表示跨到次日，起止时刻相同为 24 小时。</p>
   <p>午休可用「加时段」拆为上午和下午。点「跳过这天」，这天和之后的安排一起顺延一天。</p>
  </details>
  <div className="schedule-rows">
   {value.map((s,i)=>{
    const number=i+1,day=days.indexOf(dateOf(s))+1
    const valid=validStart(s)&&Number.isInteger(s.minutes)&&s.minutes>=1&&s.minutes<=1440
    const end=valid?china(endOf(s)):''
    const overnight=end&&dateOf(s)!==end.slice(0,10)
    return <div key={i} className="schedule-row">
     <div className="schedule-row-head"><b>第 {day} 天 · 第 {number} 段</b>
      {valid&&<span>{durationText(s.minutes)}</span>}
      {firstOnDay(i)&&<button type="button" aria-label={'跳过第 '+day+' 天'} disabled={!!problem} onClick={()=>skip(i)}>跳过这天</button>}
     </div>
     <div className="schedule-times">
      <label>{i===0?'开始时间（武汉）':'第 '+number+' 段开始时间'}
       <input type="datetime-local" name={!i?'when':undefined} required value={s.when}
         onChange={e=>patch(i,{when:e.target.value})}/>
      </label>
      <label>结束时间{overnight&&<em>次日</em>}
       <input type="time" aria-label={'第 '+number+' 段结束时间'} value={end.slice(11)} required disabled={!validStart(s)}
        onChange={e=>patch(i,{minutes:span(s.when.slice(11),e.target.value)})}/>
      </label>
      <div className="schedule-actions">
       <button type="button" aria-label={'第 '+number+' 段后加时段'} disabled={!!problem||value.length>=maxSlots} onClick={()=>insert(i)}><Plus size={14}/>加时段</button>
       {value.length>1&&<button type="button" aria-label={'删除第 '+number+' 段'} onClick={()=>update(value.filter((_,k)=>k!==i),true)}><Trash2 size={15}/>删除</button>}
      </div>
     </div>
    </div>
   })}
  </div>
  {value.some(slot=>slot.minutes>0&&slot.minutes<5)&&<p>少于 5 分钟的时段将使用单个主题体验环节。已有自定义流程需先精简。</p>}
  {(problem||note)&&<p role="alert">{problem||note}</p>}
  <div className="schedule-bottom">
   {outOfOrder&&<button type="button" onClick={()=>update([...value].sort((a,b)=>startOf(a)-startOf(b)),true)}>按开始时间排序</button>}
   {undo?.after===value&&<button type="button" onClick={()=>update(undo.before)}><Undo2 size={14}/>撤销排期操作</button>}
  </div>
 </div>
}
