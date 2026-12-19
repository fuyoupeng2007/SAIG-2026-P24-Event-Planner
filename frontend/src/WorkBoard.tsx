import {useEffect,useRef,useState} from 'react'
import {ImagePlus,Images,ShieldCheck,Sparkles,Trash2} from 'lucide-react'
import {initial,containsContact,plan,type Setup} from './eventPlan'
import {studioTask} from './localStudio'
import './local-studio.css'

type Analysis={action?:string,actionUncertain?:boolean,subject:string,alternatives:string[],tone:string,layout:string,caption:string,uncertain:boolean}
type Photo=Analysis&{id:string,thumb:string,sample:boolean,edited?:boolean}
type Report={headline:string,overview:string,curation:string,next:string}
export type Exhibit={photos:Photo[],notes:string,report?:Report,source?:'local'|'draft'|'edited',stale?:boolean}
const empty:Exhibit={photos:[],notes:''}
const titles:Record<keyof Report,string>={headline:'小结标题',overview:'活动回顾',curation:'作品观察与展陈',next:'下一次怎么做'}
const keys=Object.keys(titles) as (keyof Report)[]
const examples=['scene1.jpg','scene2.jpg','scene3.jpg']
const sources=[
 ['Jean Marc Bonnel','photographer-taking-photos-in-the-wilderness-18841240'],
 ['Tahir Xəlfəquliyev','man-observing-photo-exhibition-in-art-gallery-33511452'],
 ['Matheus Bertelli','audience-and-speaker-during-presentation-18999478']
]
function privateText(s:string){return containsContact(s)||/JA24:|[<>]/i.test(s)}
export function exhibitText(data?:Exhibit,includeCaptions=true){
 if(!data)return []
 return [...(data.report?keys.map(k=>titles[k]+' · '+data.report![k]):[]),...(includeCaptions?data.photos:[]).map((p,i)=>'作品 '+(i+1)+(p.sample?'（示例）':'')+' · '+p.subject+'　'+p.caption)]
}
async function imageData(file:Blob){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('请选用 12 MB 以内的 JPEG、PNG 或 WebP 图片。')
 const image=await createImageBitmap(file)
 try{
   if(!image.width||!image.height||image.width*image.height>60000000)throw Error('照片尺寸过大，请先缩小到 6000 万像素以内。')
   function jpeg(length:number,quality:number){
     const canvas=document.createElement('canvas')
     const scale=Math.min(1,length/Math.max(image.width,image.height))
     canvas.width=Math.max(1,Math.round(image.width*scale))
     canvas.height=Math.max(1,Math.round(image.height*scale))
     const ctx=canvas.getContext('2d')!
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
     ctx.drawImage(image,0,0,canvas.width,canvas.height)
     return canvas.toDataURL('image/jpeg',quality)
   }
   const thumb=jpeg(320,.74)
   return {thumb:thumb.length<=65000?thumb:jpeg(230,.58),data:jpeg(960,.82).split(',')[1]}
 }finally{image.close()}
}
function outline(s:Setup,data:Exhibit):Report{
 const p=data.photos
 const observations=p.filter(a=>a.caption.trim()).slice(0,3).map(a=>a.caption).join(' ')
 const featured=p.slice(0,3).map(a=>a.subject).join('、')
 return {headline:s.theme+' · 现场手记',overview:observations||data.notes||'本次活动围绕「'+plan(s).work+'」展开。',
   curation:p.length?'可从'+featured+'入手，'+(p.length>1?'并置不同画幅，邀请观众比较色调和主体的关系。':'突出主体与环境的关系。')+'首幅画面为'+p[0].layout+'，'+p[0].tone+'。':'建议补充现场作品，记录材料、构图和创作过程。',
   next:p.length?'下次在入口设置作品导览卡，请观众用一句话记录最先注意到的细节。':'为作品分享预留时间，用匿名反馈卡记录需要调整的环节。'}
}
// Keep the small writer's creative suggestions separate from observations.
function reviewed(input:Exhibit,result:Report):Report{
 const {photos,notes}=input
 const raw=notes+' '+photos.map(x=>x.caption).join(' ')
 const invented=(text:string)=>/证书|颁奖|授予|奖品|赠品|优胜|获奖|免费赠|福利|报销|承诺|报名链接|奖金|荣誉|主办方将|联系主办/.test(text)||
    (/热烈|踊跃|满意|成功举办|广受好评|一致好评|圆满|积极参与|热情高涨|反响|专注|笑容|受益匪浅/.test(text)&&!raw.includes(text))
 const safe={...result}
 const observations=photos.map(x=>x.caption.replace(/[。！；\s]+$/g,'')).filter(Boolean)
 if(photos.length){
   const main=observations.slice(0,4)
   const onlyActions=main.every(x=>x.startsWith('有人'))
   const line=onlyActions&&main.length>1?main.slice(0,-1).join('，')+'，还'+main[main.length-1]:main.join('。')
   const label=photos.every(x=>x.sample)?'这些示例照片来自不同场合。':''
   safe.overview=(label+line+'。'+(notes?'现场记录写道「'+notes+'」':'')).slice(0,380)
   if(safe.overview.length>=380)safe.overview=label+main[0]+'。其余描述见作品记录。'
 }else if(invented(safe.overview))safe.overview=notes||'尚未补充现场记录。'
 if(invented(safe.headline))safe.headline='活动影像手记'
 const first=photos[0],second=photos.find(x=>x.tone!==first?.tone)
 if((first&&second&&first.tone!==second.tone)||invented(safe.curation)||/分享证书|隔开摆放.*放在一起/.test(safe.curation)){
   safe.curation=first&&second?'「'+first.subject+'」'+first.tone+'。「'+second.subject+'」'+second.tone+'。可以把两幅作品并列展示，让观众比较光线和色彩如何改变观看感受。':'可按作品主题编排展示顺序，为每张照片配一条简短说明。'
 }
 if(invented(safe.next)||safe.next.length<22||/增加互动|增强.*参与感/.test(safe.next)){
   safe.next=first&&second?'请观众在「'+first.subject+'」和「'+second.subject+'」中各选一个细节，写下“我第一眼看到了什么”，把两条便签贴在对应照片旁。':'请观众选出最想再看一次的画面，写下一句理由，留给创作者参考。'
 }
 return safe
}
type Props={onBusy?:(busy:boolean)=>void,demo?:boolean,autoLoad?:boolean,s:Setup,total:number,here:number,exhibit?:Exhibit,closed:boolean,update:(data:Exhibit)=>void}
export function WorkBoard({onBusy,demo=false,autoLoad=false,s,total,here,exhibit,closed,update}:Props){
 const data=exhibit??empty
 const {photos,report}=data
 const [auto,automatic]=useState(true)
 const [busy,working]=useState('')
 const [error,warn]=useState('')
 const [hover,drag]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 const job=useRef<AbortController|null>(null)
 const head=useRef<HTMLDivElement>(null)
 const latest=useRef(data)
 latest.current=data
 useEffect(()=>{
   onBusy?.(!!busy)
   return ()=>onBusy?.(false)
 },[busy,onBusy])
 useEffect(()=>{
   const timer=autoLoad?setTimeout(()=>void add(),0):undefined
   return ()=>{clearTimeout(timer);job.current?.abort()}
 },[])
 function stop(){job.current?.abort();working('')}
 function change(d:Partial<Exhibit>){
   warn('')
   update({...data,...d,stale:!!report})
 }
 function correct(id:string,d:Partial<Photo>){
   const list=photos.map(p=>p.id===id?{...p,...d,edited:true}:p)
   change({photos:list})
 }
 async function add(files?:File[]){
   if(busy||closed||files?.length===0)return
   warn('')
   if(photos.length+(files?.length??3)>12){warn('本场最多识别 12 幅代表作，请减少本次选择的数量。');return}
   const ctl=new AbortController()
   job.current=ctl;working('正在本机识别画面与色彩…')
   try{
     const src=files??await Promise.all(examples.map(async name=>(await fetch('/events24/'+name,{signal:ctl.signal})).blob()))
     const images:Awaited<ReturnType<typeof imageData>>[]=[]
     for(const source of src){
       if(ctl.signal.aborted)return
       images.push(await imageData(source))
     }
     const result=await studioTask<Analysis[]>('photos',{photos:images.map(x=>x.data)},ctl.signal)
     if(ctl.signal.aborted)return
     if(latest.current!==data)throw Error('作品已在另一页面修改，请核对后重新添加。')
     const added=result.map((a,i)=>({...a,id:crypto.randomUUID(),thumb:images[i].thumb,sample:!files,
       caption:a.action&&!a.actionUncertain?a.action+'。':a.uncertain?'画面主体待确认。':a.caption}))
     const next={...data,photos:photos.concat(added),stale:!!report}
     if(!invalid&&data.source!=='edited'&&auto)await generate(next)
     else update(next)
   }catch(e){if(!ctl.signal.aborted)warn(e instanceof Error&&e.name!=='InvalidStateError'?e.message:'图片无法读取，请更换文件后重试。')}
   finally{if(!ctl.signal.aborted&&job.current===ctl)working('')}
 }
 const invalid=photos.some(p=>!p.subject.trim()||!p.caption.trim())?'请为每幅作品补齐主体与说明。':
  privateText([data.notes,...photos.flatMap(p=>[p.caption,p.subject]),...Object.values(report??{})].join(' '))?'请删除联系方式、票号或特殊标记。':''
 async function generate(input=data){
   if(closed||busy||invalid)return
   const ctl=new AbortController()
   job.current=ctl;working('本机正在撰写小结…');warn('')
   const base={...input,report:input.report??outline(s,input),source:input.source??'draft' as const}
   update(base)
   if(input===data)requestAnimationFrame(()=>head.current?.scrollIntoView({behavior:'smooth',block:'nearest'}))
   try{
     const result=await studioTask<Report>('recap',{theme:s.theme,goal:plan(s).work,notes:input.notes,total,arrivals:here,works:input.photos.length,
       photos:input.photos.map(p=>((p.sample?'示例图 · ':'')+p.caption+' · '+(p.uncertain&&!p.edited?'':p.subject+' · ')+p.tone+' · '+p.layout).slice(0,200))},ctl.signal)
     if(ctl.signal.aborted)return
     if(latest.current!==base&&latest.current!==data)throw Error('现场记录已有更新，请核对后重试。')
     update({...input,report:reviewed(input,result),source:'local',stale:false})
   }catch(e){if(!ctl.signal.aborted)warn(e instanceof Error?e.message:'本机写作未完成。已保留草稿。')}
   finally{if(!ctl.signal.aborted&&job.current===ctl)working('')}
 }
 if(closed&&!photos.length)return null
 return <div className={'work-board'+(!closed?' wb-editing':'')}>
   <div className="bs-row wb-title"><h3>{closed?'现场作品集':'图片识别与自动小结'}</h3>
     <span className="ls-local"><ShieldCheck size={15}/>本机识别 · 仅保存缩略图和文字</span></div>
   {!closed&&<>
     <div className="wb-progress"><strong role="status">已识别 {photos.length} 张图片</strong>
       {photos.length>0&&<span>其中 {photos.filter(p=>p.action&&!p.actionUncertain).length} 张识别出动作</span>}

     </div>
     {report&&<div className="demo-lead"><h3>{report.headline}</h3><p>{report.overview}</p><a href="#recap" onClick={e=>{e.preventDefault();head.current?.scrollIntoView({behavior:'smooth'})}}>查看并编辑完整小结 ↓</a></div>}
     <div className={'wb-drop'+(hover?' is-hover':'')} onDragOver={e=>{e.preventDefault();drag(true)}} onDragLeave={()=>drag(false)}
       onDrop={e=>{e.preventDefault();drag(false);void add(Array.from(e.dataTransfer.files))}}>
       <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" aria-label="选择作品文件" ref={file} disabled={!!busy}
         onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void add(files)}}/>
       <div><h3>上传或拖入活动照片</h3><p>最多 12 张，每张不超过 12 MB。支持 JPG、PNG、WebP。</p></div>
       <div className="wb-tools"><button className="eprimary" disabled={!!busy||photos.length>=12} onClick={()=>file.current?.click()}><ImagePlus size={17}/>上传照片</button>
         {!demo&&<button className="esecond" disabled={!!busy||photos.length>9||photos.some(p=>p.sample)} onClick={()=>add()}><Images size={17}/>载入示例作品</button>}</div>
     </div>
     <div className="bs-row wb-auto"><label className="agree"><input type="checkbox" disabled={!!busy} checked={auto} onChange={e=>automatic(e.target.checked)}/>上传后自动写小结</label>
     {busy?<span role="status">{busy}<button className="esecond" onClick={stop}>停止</button></span>:<span>{data.source==='edited'?'保留了手动编辑的内容。如需替换，请点重新撰写。':'请核实画面描述。请只上传已获授权的照片。'}</span>}</div>
     {photos.some(p=>p.sample)&&<p className="wb-credits">示例照片取自不同场合，仅供演示。Pexels 影像作者　{sources.map(([name,path])=><a key={path} target="_blank" rel="noreferrer" href={'https://www.pexels.com/photo/'+path+'/'}>{name}</a>)}</p>}

   </>}
   {!!photos.length&&<div className="wb-gallery">{photos.map((p,i)=><article key={p.id}>
     <div className="wb-frame"><img src={p.thumb} alt={p.subject}/><span>{p.sample?'示例 ':''}{String(i+1).padStart(2,'0')}</span></div>
     <div className="wb-caption">
       {closed?<><strong>{p.subject}</strong><p>{p.caption}</p></>:<><div className="demo-print"><b>{p.subject}</b><p>{p.caption}</p></div>
         <div className="bs-row"><span>{p.edited?'已校订':p.uncertain?'主体待核对':'本机识别'}</span><button disabled={!!busy} aria-label={'移除作品 '+(i+1)} onClick={()=>change({photos:photos.filter(x=>x.id!==p.id)})}><Trash2 size={15}/>移除</button></div>
         <input aria-label={'作品主体 '+(i+1)} value={p.subject} disabled={!!busy} maxLength={32} onChange={e=>{
           const subject=e.target.value
           correct(p.id,{subject,caption:p.subject&&p.caption.includes(p.subject)?p.caption.replace(p.subject,()=>subject):p.caption})
         }}/>
         <div className="wb-meta">{p.layout} · {p.tone}</div>
         <label className="wb-observation">{p.action&&!p.actionUncertain?'画面里在做什么':'画面说明 · 可补充动作'}<textarea rows={2} aria-label={'作品说明 '+(i+1)} disabled={!!busy} maxLength={135} value={p.caption} onChange={e=>correct(p.id,{caption:e.target.value})}/></label>
       </>}
     </div>
   </article>)}</div>}
   {!closed&&<>
     <label className="wb-notes">现场观察（选填）<textarea rows={2} aria-label="小结现场观察" maxLength={180} disabled={!!busy} value={data.notes}
       onChange={e=>change({notes:e.target.value})} placeholder="例如，观众在夜景组前停留较久，建议给作者交流多留十分钟。请勿填写个人信息。"/></label>
     <div className="bs-row"><button className="eprimary" disabled={!!busy||!!invalid} onClick={()=>generate()}><Sparkles size={17}/>{report?'重新撰写小结':'生成小结草稿'}</button>
       {busy?<span>{busy}</span>:<span>{report?'重新撰写成功后会替换下方文字。':'草稿可编辑，生成后仍可补充图片。'}</span>}</div>
     {(invalid||error)&&<p role="alert" className="ls-error">{invalid||error}</p>}
     {report&&<div className="wb-report" ref={head}>
       <div className="bs-row"><h3 role="status">{data.source==='local'?'本机小结 · 待审阅':data.source==='edited'?'已编辑小结':'基础草稿'}</h3>
         <span>{data.stale?'素材已变更，请同步修订或重新撰写。':'请核对照片描述和现场事实。'}</span></div>
       <div className="wb-report-actions"><button disabled={!!busy||!!invalid} className="esecond" onClick={()=>{
         const blob=new Blob([exhibitText(data).join('\n\n')],{type:'text/plain;charset=utf-8'})
         const url=URL.createObjectURL(blob),a=document.createElement('a')
         a.href=url;a.download='图片活动小结.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
       }}>下载小结文字</button><button disabled={!!busy||!!invalid} className="esecond" onClick={()=>window.print()}>打印图文小结</button></div>
       {keys.map((k,i)=><label key={k}>{titles[k]}<textarea aria-label={titles[k]} rows={i?3:1} maxLength={i?380:64} value={report[k]} disabled={!!busy}
         onChange={e=>update({...data,report:{...report,[k]:e.target.value},source:'edited'})}/></label>)}
       <div className="demo-print">{keys.map(k=><p key={k}><b>{titles[k]}　</b>{report[k]}</p>)}</div>
     </div>}
   </>}
 </div>
}


const showcase:Setup={...initial,theme:'从取景到观展 · 摄影活动',work:'依据画面记录与摄影有关的动作和场景。'}
export function PhotoDemo(){
 const [data,setData]=useState<Exhibit>()
 const [version,rerun]=useState(0)
 const [mode,modeTo]=useState<'loading'|'sample'|'fresh'|'empty'>('loading')
 useEffect(()=>{
   const ctl=new AbortController()
   fetch('/events24/album.json',{signal:ctl.signal,cache:'no-store'}).then(async r=>{
     if(!r.ok)throw Error()
     const album=await r.json() as Exhibit
     if(!ctl.signal.aborted){setData(album);modeTo('sample')}
   }).catch(()=>{if(!ctl.signal.aborted)modeTo('fresh')})
   return ()=>ctl.abort()
 },[])
 return <div className="photo-example">
    <div className="bs-row demo-nav"><p>摄影示例 · 这里的操作不会修改本场小结。</p>
     {mode!=='loading'&&<div><button className="esecond" onClick={()=>{setData(undefined);modeTo('empty')}}>清空演示</button>
     <button className="eprimary" onClick={()=>{setData(undefined);modeTo('fresh');rerun(x=>x+1)}}>重新识别三张示例</button></div>}</div>
    {mode==='loading'?<p role="status">正在读取本机样例…</p>:<WorkBoard key={mode+version} demo autoLoad={mode==='fresh'} s={showcase} total={0} here={0}
       closed={false} exhibit={data} update={setData}/>}
 </div>
}
