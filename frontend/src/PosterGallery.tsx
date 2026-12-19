import {useEffect,useRef,useState,type MouseEvent} from 'react'
import {Check,Download,Pencil,RotateCcw,X} from 'lucide-react'
import {poster,posterDefaults,type PosterZone} from './eventPoster'
import {styles,posterFields,posterProblem,type PosterField,type PosterText,type Setup} from './eventPlan'
import './posterGallery.css'

type Props={
 s:Setup,style:number,locked:boolean,onStyle:(n:number)=>void,
 apply:(next:Setup)=>void,save:(name:string,data:Blob|string)=>void
}
type Draft={field:PosterField,values:PosterText}
const keys=Object.keys(posterFields) as PosterField[]

function Preview({s,style,active,select,downloadRef}:Pick<Props,'s'|'style'>&{
 active?:PosterField,select?:(field:PosterField)=>void,downloadRef?:React.RefObject<HTMLCanvasElement|null>
}){
 const local=useRef<HTMLCanvasElement>(null)
 const canvas=downloadRef??local
 const [zones,setZones]=useState<PosterZone[]>([])
 const [hover,setHover]=useState<PosterField>()
 useEffect(()=>{if(canvas.current)setZones(poster(s,canvas.current,style))},[s,style,canvas])
 function hit(e:MouseEvent<HTMLCanvasElement>){
  const box=e.currentTarget.getBoundingClientRect()
  const x=(e.clientX-box.left)*1200/box.width,y=(e.clientY-box.top)*1600/box.height
  // 手机上的小字扩大触摸范围，邻近两行取距离最近的一行。
  let best=10*1200/box.width,field:PosterField|undefined
  for(const z of zones){
   const d=Math.hypot(Math.max(z.x-x,x-z.x-z.w,0),Math.max(z.y-y,y-z.y-z.h,0))
   if(d<best){best=d;field=z.key}
  }
  return field
 }
 return <div className="poster-sheet">
 <canvas ref={canvas} width="1200" height="1600" aria-label={active?'海报文字预览':'活动宣传海报'}
  style={{cursor:select&&hover?'text':'default'}}
  onMouseMove={e=>select&&setHover(hit(e))} onMouseLeave={()=>setHover(undefined)}
  onClick={e=>{const field=hit(e);setHover(undefined);if(field)select?.(field)}}/>
 {select&&zones.map((z,i)=>z.key===(hover??active)&&<span className="poster-outline" key={i}
  style={{left:z.x/12+'%',top:z.y/16+'%',width:z.w/12+'%',height:z.h/16+'%'}}/>)}
 </div>
}

export function PosterGallery({s,style,locked,onStyle,apply,save}:Props){
 const main=useRef<HTMLCanvasElement>(null)
 const strip=useRef<HTMLDivElement>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const input=useRef<HTMLInputElement>(null)
 const [draft,setDraft]=useState<Draft>()
 const defaults=posterDefaults(s,style)
 const fields=keys.filter(k=>k!==(style===2?'header':'seal'))
 const field=draft?.field??'title'
 const values=draft?.values??s.posterText??{}
 const text=values[field]??defaults[field]
 const edits=keys.filter(k=>values[k]!==undefined)
 const invalid=edits.find(k=>posterProblem(k,values[k]!))
 const preview={...s,posterText:{...values}}
 // 有误的文字只留在输入框，避免把敏感内容绘入海报。
 for(const key of edits)if(posterProblem(key,values[key]!))preview.posterText[key]=s.posterText?.[key]??defaults[key]
 useEffect(()=>{
  strip.current?.querySelectorAll('canvas').forEach((el,i)=>{
   el.getContext('2d')!.setTransform(.2,0,0,.2,0,0)
   poster(preview,el,i)
  })
 },[s,draft])
 useEffect(()=>{
  if(draft&&!locked){
   dialog.current?.showModal()
   input.current?.select()
  }
 },[draft?.field,locked])
 function select(key:PosterField){
  if(!locked)setDraft({field:key,values})
 }
 function change(value?:string){
  const next={...values}
  if(value===undefined||value===defaults[field])delete next[field]
  else next[field]=value
  setDraft({field,values:next})
 }
 function close(){dialog.current?.close();setDraft(undefined)}
 function submit(){
  if(invalid){select(invalid);return}
  if(locked||!draft)return
  const next={...s}
  if(edits.length)next.posterText=values
  else delete next.posterText
  apply(next);close()
 }
 function png(){
  // 在点击事件中同步取出当前帧，避免连续切换模板时 Chrome 延迟 toBlob 回调。
  if(!main.current)return
  const binary=atob(main.current.toDataURL('image/png').split(',')[1])
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
  save('江岸活动海报-'+styles[style]+'.png',new Blob([bytes],{type:'image/png'}))
 }
 return <section className="gallery24">
 <div className="esection"><h2>宣传海报</h2>{!locked&&<button className="poster-open" onClick={()=>select('title')}><Pencil size={15}/>编辑海报文字</button>}</div>
 <div className="poster-display">
 <Preview s={preview} style={style} downloadRef={main} select={locked?undefined:select}/>
 </div>
 <div className="poster-hint"><span>{locked?'已结场 · 只读':edits.length?'已自定义 '+edits.length+' 项 · 点击文字可修改':'点击海报上的文字即可修改'}</span><span>1200 × 1600 px</span></div>
 <div ref={strip} className="poster-strip">{styles.map((title,i)=><button key={title} aria-pressed={style===i} onClick={()=>onStyle(i)}><canvas width="240" height="320" aria-hidden="true"/>{title}</button>)}</div>
 <button className="eprimary" onClick={png}><Download size={17}/>下载海报 PNG</button>
 {draft&&!locked&&<dialog className="poster-dialog" aria-label="编辑海报文字" ref={dialog} onCancel={close}>
 <div className="esection"><h2>编辑海报文字</h2><button aria-label="关闭海报编辑" onClick={close}><X size={21}/></button></div>
 <div className="poster-workspace">
 <div className="poster-proof"><Preview s={preview} style={style} active={field} select={select}/></div>
 <form onSubmit={e=>{e.preventDefault();submit()}}>
 <div className="poster-options" aria-label="选择文字">
 {fields.map(k=><button type="button" key={k} aria-pressed={k===field} onClick={()=>select(k)}
  data-custom={values[k]!==undefined}>{posterFields[k][0]}</button>)}
 </div>
 <div className="poster-row"><label htmlFor="poster-text">{posterFields[field][0]}</label>
 <span>{values[field]!==undefined?'自定义':'自动'} · {Array.from(text).length}/{posterFields[field][1]}</span></div>
 <input id="poster-text" ref={input} value={text} onChange={e=>change(e.target.value)}
  aria-invalid={invalid===field} autoComplete="off" spellCheck="false"/>
 {invalid&&<p role="alert">{posterFields[invalid][0]} · {posterProblem(invalid,values[invalid]!)}</p>}
 <div className="poster-row"><button type="button" disabled={values[field]===undefined} onClick={()=>change()}><RotateCcw size={14}/>恢复此项</button>
 <button type="button" disabled={!edits.length} onClick={()=>setDraft({field,values:{}})}>全部恢复自动</button></div>
 <p>点击预览文字或上方选项切换。五版海报共用自定义文字，未改的内容自动更新。报名、提醒和招募文案保持原样。</p>
 <div className="modal-controls"><button type="button" onClick={close}>取消</button>
 <button className="eprimary"><Check size={16}/>保存修改</button></div>
 </form></div></dialog>}
 </section>
}
