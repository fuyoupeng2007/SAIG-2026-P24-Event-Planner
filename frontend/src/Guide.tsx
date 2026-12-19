import {useState,useRef,useEffect} from 'react'
import {BookOpen, Mic, ArrowUp, Pause, Headphones, MapPin, Landmark, Library, ChevronRight} from 'lucide-react'
import buildings from '../../shared/heritage_kb.json'
import registry from '../../shared/sources_registry.json'
import {listen,readAloud} from './speech'
import './guide.css'
import './theme.css'
import {ThemeToggle} from './ThemeToggle'
import {DemoGuide} from './DemoGuide'
import {StoryArchivePanel} from './DbPanels'
import {record} from './mandarin'
import library from './tour.json'
import neighborhood from './neighborhood.json'
const nearby=neighborhood as [string,string,string,string[]][]
const areaClips=nearby.map(([question,,zh,source_ids],i)=>({id:'area'+i,zh,source_ids,question}))
const clipUrl=(site:Site,c:Clip)=>'/tour/'+(c.id.startsWith('area')?'':site.id+'-')+c.id+'.mp3'
type Clip={id:string,zh:string,source_ids:string[],question:string}
const tours=library as [string,string,string,string[][]][]
const sources:Record<string,[string,string]>={
 meeting:['武汉市文化和旅游局 · 百年建筑再现峥嵘岁月','https://wlj.wuhan.gov.cn/zwgk_27/zwdt/xydt/202101/t20210125_1616677.shtml'],
 engineer:['武汉文明网 · 探访武汉历史名人故居','https://hbwh.wenming.cn/sense_wh/201606/t20160629_2658101.html'],
 yokohama:['中信建筑设计研究总院 · 汉口横滨正金银行大楼修缮工程','https://design.citic/portal/article/index/id/766.html'],
 ymca:['荆楚网 · 黎黄陂路街头博物馆','https://news.cnhubei.com/xw/wh/201408/t3004716_3.shtml']
}
function clips(site:Site){
 const [title,source,zh,questions]=tours[Number(site.id)-1]
 return [{id:'story',zh,source_ids:[source],question:title},...questions.map(([question,,text,ref],i)=>({id:'q'+i,zh:text,source_ids:[ref||source],question}))]
}
function identify(input:string,site:Site){
 let q=clean(input).replace(/^(请问|请你|能不能|我想知道|你能|能给我|给我|请|可不可以|我想听|你可以|帮我)+/,'')
 const area=nearby.findIndex(([question,pattern])=>clean(question)===q||new RegExp(pattern).test(q))
 if(area>=0)return {site,clip:areaClips[area]}
 const match=buildings.flatMap(b=>[b.zh,...b.aliases].map(clean).filter(alias=>q.includes(alias)).map(alias=>({alias,b}))).sort((a,b)=>b.alias.length-a.alias.length)[0]
 if(match){site=match.b;q=q.replace(match.alias,'')}
 q=q.replace(/^(这座教堂|这栋楼|这座|这栋|这幢|这里|它|这个地方|这个建筑|这家银行|这家工厂|这个房子|老房子|房子|的)+/,'')
 const list=clips(site)
 const exact=list.find(c=>clean(c.question)===q||clean(input)===clean(c.question)||clean(input)===clean(site.zh+c.question))
 if(exact)return {site,clip:exact}
 if(/^(给我|能|可以|想|我想|听听|听|讲讲|讲|说说|说|讲个|讲一个|介绍|来|再|跟我|为我|一下|一段|一个|个|有|些|什么|哪些|好听的|有趣的|背后|历史|老|小|真实的|特别的|关于|这里|它|的|故事|来历|来由|往事|典故|可以吗|吧|呢|吗|啊|嘛|呀|么|呗|咧|讲述|这儿|可以|你知道)+$/.test(q)&&/故事|讲讲|历史|典故|往事|介绍|来历/.test(q))return {site,clip:list[0]}
 if(/沙皇|地道|密道|闹鬼|传说|首位|鬼魂|多少钱|票价|地铁|婚礼|明星|私人|传闻|真的假的|秘密|密室|绯闻|宝藏|开放时间|几点|附近|爆炸|为什么拆|谁住过/.test(q))return
 const i=tours[Number(site.id)-1][3].findIndex(([,pattern])=>new RegExp(pattern).test(q))
 if(i>=0)return {site,clip:list[i+1]}
 if(/^(在什么地方|地址是什么|怎么走|坐落在哪里|在哪个地方|具体位置|地址在哪里|位于哪条街|在哪条街上?|怎么去)(呢|呀|啊|吗)?$/.test(q))return {site,key:'地址在哪'}
 if(/^(是)?(什么时间|哪年|哪一年|什么时候|几几年)(修|修建|建造|建|盖|建成|建好)(起来|成|好)?(的|呢|的呢|的啊)?$/.test(q))return {site,key:'什么时候建成'}
 if(site.id==='01'&&/^(是)?谁(出钱|投资|修|建造|盖|修建|建)(建|造|修建|建造|盖)?的?$/.test(q))return {site,key:'谁建的'}
}


type Site=typeof buildings[number]
type Lang='zh'|'en'
const refs:Record<string,{zh:string,en:string,url?:string}>={...registry,...Object.fromEntries(Object.entries(sources).map(([id,[zh,url]])=>[id,{zh,en:zh,url}]))}
const clean=(q:string)=>q.toLowerCase().normalize('NFKC').replace(/[?.!，,。？！’'、：:\s–-]/g,'')
const topics=[
 ['address','地址|门牌|位置|在哪儿|在哪里|在哪|位于哪里|怎么去|坐落在哪|哪条路|哪里|where|address|located|location'],
 ['date','建造年代|建于哪年|始建|哪一年建|建成|何时建|什么时候建|哪年建|建造|建于|建的|动工|开工|竣工|年代|多少年|多久|built|construction|completed|howold|date'],
 ['protection','文物保护单位|保护|文保|国保|遗产|优秀历史建筑|万里茶道|heritage|protected|protection|listed|tearoad'],
 ['origin','谁建|谁造|谁出资|谁投资|谁修建|巴诺夫|whobuilt|whocommissioned|banov'],
 ['design','建筑师|设计者|设计|architect|designed|designer'],
 ['style','建筑风格|风格|建筑结构|红砖|style|architecture|structure'],
 ['reuse','现在用途|活化|修缮|改造|现在做什么|现在是什么|restoration|restored|usedfortoday'],
 ['all','介绍|讲讲|说说|故事|历史|来历|概况|history|tellmeabout|story|background']
] as const

function lookup(input:string, active:Site) {
 let q=clean(input)
 const matches=buildings.flatMap(b=>[b.zh,b.en,...b.aliases].map(clean).filter(a=>q.includes(a)).map(a=>({a,b}))).sort((x,y)=>y.a.length-x.a.length)
 const site=matches[0]?.b||active
 if(matches[0]) q=q.replace(matches[0].a,'')
 const found:string[]=[]
 for(const [key,terms] of topics){
   if(key==='date' && /whobuilt|谁建|谁修建/.test(q))continue
   for(const term of terms.split('|')){
     if(q.includes(term)){found.push(key);q=q.replaceAll(term,'')}
   }
 }
 // Reject remaining subject names, unrecognised requests and unsupported combinations.
 const rest=q.replace(/请问|请给我|这幢|原来|位于|武汉市|江岸区|现在|被列为|评为|列为|属于|级|批|建造|落成|建好|多久|到|修建|由|设计的|请|能否|可以|能|告诉我|想知道|说说|一下|这座|这栋|老建筑|建筑|房子|大楼|它|哪一年|哪年|何时|什么时候|什么年代|最初|哪个|哪一批|哪级|哪种|建|成了|时间|哪|一年|年份|年|成|造|时候|等级|级别|列入|的|了|在|是|有|于|谁|被|吗|和|及|呢|啊|什么|为|人|资料|出处|can|could|you|please|tellme|about|this|city|site|building|house|what|when|the|was|who|which|year|how|did|its|is|it|of|in|for|and|by|s/g,'')
 if(rest || (!found.length && !matches.length))return {site,ids:[]}
 const keys=new Set(found.flatMap(k=>k==='protection'&&site.id==='01'?['city','road','province']:[k]))
 if(!keys.size)keys.add('all')
 if([...keys].some(k=>k!=='all'&&!site.facts.some(f=>f.id===k)))return {site,ids:[]}
 return {site,ids:site.facts.filter(f=>keys.size===1&&keys.has('all')||keys.has(f.id)).map(f=>f.id)}
}

export default function Guide(){
 const [lang,setLang]=useState<Lang>('zh')
 const t=(z:string,e:string)=>lang==='zh'?z:e
 const [site,setSite]=useState(buildings[0])
 const [ids,setIds]=useState<string[]|null>(null)
 const [question,setQ]=useState('')
 const [notice,setNotice]=useState('')
 const [playing,setPlaying]=useState(false)
 const [mic,setMic]=useState<{abort:()=>void}>()
 const [special,show]=useState<Clip>()
 const [heard,setHeard]=useState('')
 const [elapsed,setElapsed]=useState(0)
 const [length,setLength]=useState(0)
 const [more,setMore]=useState<'site'|'area'|null>(null)
 const [demo,setDemo]=useState(false)
 const story=clips(site)[0]
 const bar=(v:number)=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(Math.floor(v%60)).padStart(2,'0')
 const audio=useRef<HTMLAudioElement|null>(null)
 const locale=t('zh-CN','en-US')
 const facts=site.facts.filter(f=>!ids||ids.includes(f.id))
 useEffect(()=>{document.title=t('江岸老街 · 听建筑讲故事','Jiang’an · A listening guide');document.documentElement.lang=locale},[locale])
 const stop=()=>{setDemo(false);setElapsed(0);setLength(0);audio.current?.pause();audio.current=null;setPlaying(false);window.speechSynthesis?.cancel();mic?.abort();setNotice('')}
 function choose(b:Site,keys:string[]|null=null){
   stop();setSite(b);setIds(keys);setQ('');show(undefined);setHeard('');setMore(null)
 }
 function ask(q:string,voice=false){
   if(!q.trim())return
   const extra=lang==='zh'?identify(q,site):undefined
   if(extra?.clip){
     choose(extra.site,[]);show(extra.clip);setHeard(q)
     if(voice)startAudio([clipUrl(extra.site,extra.clip)],extra.clip.zh)
     return
   }
   const result=lookup(extra?.key||q,extra?.site||site)
   choose(result.site,result.ids);setHeard(q)
   if(voice)read(result.site,result.site.facts.filter(f=>result.ids.includes(f.id)))
 }
 const failed=()=>setNotice(t('语音不可用，请检查麦克风权限或直接试听。','Speech unavailable. Check microphone access or use text.'))
 function startAudio(paths:string[],text:string,index=0){
   const a=new Audio(paths[index])
   audio.current=a
   setPlaying(true)
   a.onloadedmetadata=()=>{if(audio.current===a)setLength(a.duration)}
   a.ontimeupdate=()=>{if(audio.current===a)setElapsed(a.currentTime)}
   a.onended=()=>{
     if(audio.current!==a)return
     if(index+1<paths.length)startAudio(paths,text,index+1)
     else stop()
   }
   a.play().catch(()=>{if(audio.current===a){stop();readAloud(text,locale,failed)}})
 }
 function read(b:Site,rows:Site['facts']){
   if(!rows.length){
     if(lang==='zh')startAudio(['/tour/unknown.mp3'],'暂无确切资料')
     return
   }
   startAudio(rows.map(f=>lang==='zh'?'/tour/'+b.id+'-'+f.id+'.mp3':'/voices/'+b.id+'-'+f.id+'-en.mp3'),rows.map(f=>f[lang]).join(' '))
 }
 function play(){
   if(special)startAudio([clipUrl(site,special)],special.zh)
   else read(site,facts)
 }
 function preview(){
   stop()
   if(demo&&playing)return
   const opening=site.id==='01'
   choose(site,[]);show(story);setHeard(opening?'巴公房子有什么有趣的故事？':'讲讲这里的故事');setDemo(true)
   startAudio([opening?'/tour/demo.mp3':'/tour/'+site.id+'-story.mp3'],story.zh)
 }
 function speak(){
   stop()
   if(mic)return
   const finish=()=>setMic(undefined)
   if(lang==='zh')setMic(record(q=>ask(q,true),setNotice,finish))
   else setMic(listen(locale,q=>ask(q,true),failed,finish))
 }
 useEffect(()=>()=>{audio.current?.pause()},[])
 useEffect(()=>()=>mic?.abort(),[mic])
 const labels:Record<string,string>={address:t('地点','Location'),date:t('年代','Dates'),origin:t('建造者','Founders'),design:t('设计','Design'),style:t('风格','Style'),reuse:t('新用途','New use'),road:t('茶道','Tea Road')}
 const shortcuts=site.id==='01'?[t('谁建的？','Who built it?'),t('建筑师是谁？','Who designed it?')]:[]
 return <div className="archive">
 <div className="atop"><b><Landmark/> {t('#23 江岸老街故事讲解','#23 Jiang’an Stories')} <em> /  B · 60</em></b>
 <a href="/events">{t('#24 文化活动','#24 Events')}</a><a href="/bagong">{t('#32 住客助手','#32 Bagong')}</a>
 <div className="header-tools">
   <ThemeToggle lang={lang}/>
   <DemoGuide currentTrack="heritage" lang={lang} onQuickAsk={(q)=>ask(q,false)}/>
   <button onClick={()=>{choose(site);setLang(lang==='zh'?'en':'zh')}}>{t('English','中文')}</button>
 </div></div>
 <div className="agroup">
 <div className="arail"><h2><Library size={19}/> {t('建筑索引','Site index')} <small>10</small></h2>
 <div>{buildings.map(b=><button key={b.id} aria-pressed={b===site} onClick={()=>choose(b)}><small>{b.id}</small><span>{b[lang]}</span><ChevronRight size={14}/></button>)}</div>
 </div>
 <div className="areader">
 <div className="ahero">
 <svg viewBox="0 0 330 170" aria-hidden="true">
 <circle cx="226" cy="83" r="74" fill="#e6b673"/>
 {[0,1,2,3].map(i=><g key={i} transform={'translate('+(i*82)+' '+[60,36,50,71][i]+')'} fill="#163f3c" stroke="#f4e4ba" strokeWidth="1.1">
 <path d="M0 160V0H82V160M-3 0L41 -22L85 0ZM10 -4L41 -17L72 -4ZM0 5H82M0 49H82M0 53H82M0 98H82"/>
 {[0,1,2].map(j=><g key={j} transform={'translate('+(8+24*j)+' 12)'}>{[0,45,90].map(y=><path key={y} transform={'translate(0 '+y+')'} d="M0 30V9a8 8 0 0 1 16 0v21ZM8 1V30M0 11H16M-2 33H18"/>)}</g>)}</g>)}
 </svg>
 <div><small>WUHAN &nbsp; / &nbsp; JIANG’AN &nbsp; · &nbsp; {site.id} — 10</small><h1>{site[lang]}</h1><p>{site[lang==='zh'?'en':'zh']}</p></div>
 </div>
  {lang==='zh'&&<div className="tour-player">
 <button className="tour-start" onClick={preview}><Headphones size={20}/>{demo&&playing?'停止试听':site.id==='01'?'试听问答':'听故事'}</button>
 <div><b>{story.question}</b><small>晓晓 · 普通话合成女声{site.id==='01'?'　/　00:33':''}</small></div>
 <div className="tour-wave" aria-hidden="true">{Array.from({length:45},(_,i)=><i key={i} style={{height:6+Math.abs(Math.sin(i*3.9)*Math.cos(i*.2))*29,background:playing&&length&&i/45<elapsed/length?'#a35024':undefined}}/>)}</div>
 </div>}
 <form onSubmit={e=>{e.preventDefault();ask(question)}}>
 <button type="button" className="tour-mic" aria-pressed={!!mic} onClick={speak}><Mic size={19}/>{mic?t('取消','Cancel'):t('语音提问','Speak')}</button>
 <input aria-label={t('问题','Question')} value={question} maxLength={180} onChange={e=>setQ(e.target.value)} placeholder={mic?t('正在听…','Listening…'):t('想听什么故事？','Ask about this building or name another one…')}/>
 <button className="ago"><ArrowUp size={18}/>{t('提问','Ask')}</button></form>
 <div className="achips">{[t('什么时候建成？','When was it built?'),t('地址在哪？','Where is it?'),t('文保等级？','Is it protected?'),...shortcuts].map(q=><button key={q} onClick={()=>ask(q,true)}>{q}</button>)}</div>
 {lang==='zh'&&<div className="tour-more"><button aria-expanded={more==='site'} onClick={()=>setMore(more==='site'?null:'site')}>建筑问答 {more==='site'?'−':'＋'}</button>
 <button aria-expanded={more==='area'} onClick={()=>setMore(more==='area'?null:'area')}>街区问答 {more==='area'?'−':'＋'}</button>
 {more&&<div>{(more==='site'?clips(site).slice(1):areaClips).map(c=><button key={c.id} onClick={()=>ask(c.question,true)}>{c.question}</button>)}</div>}</div>}
 {notice&&<p role="status">{notice}</p>}
 {heard&&<p className="tour-asked">{t('你问','You asked')}　{heard}</p>}
 <div className="aline"><h2>{ids?t('查阅结果','Your answer'):t('街角讲解','Audio tour')}</h2>{ids&&<button onClick={()=>choose(site)}>{t('全部史料','Full record')}</button>}
 {(!!facts.length||special||playing)&&<button className="audio" onClick={()=>{stop();if(!playing)play()}}>{playing?<Pause size={17}/>:<Headphones size={17}/>}{playing?t('停止','Stop')+' '+bar(elapsed)+' / '+bar(length):t('听讲解','Listen')}</button>}</div>
 <div className="arecord" aria-live="polite">
 {special&&<section className="tour-story"><h3>{special.question}</h3><p>{special.zh}</p>
 {special.source_ids.map(id=><a href={refs[id].url} key={id} target="_blank" rel="noreferrer"><BookOpen size={14}/>{refs[id].zh} ↗</a>)}</section>}
 {!special&&!facts.length&&<h3>{t('暂无确切资料','No verified historical record is currently available for this question.')}</h3>}
 {facts.map(f=><div className="afact" key={site.id+f.id}>
 <strong>{f.id==='address'&&<MapPin size={15}/>}{labels[f.id]||t('保护','Listing')}</strong>
 <div>{f[lang]}<details><summary><BookOpen size={14}/>{t('查看出处','View sources')} · {f.source_ids.length}</summary>
 {f.source_ids.map(id=><a key={id} target="_blank" rel="noreferrer" href={refs[id].url}>{refs[id][lang]} ↗</a>)}</details></div></div>)}
 </div>
 <StoryArchivePanel buildingId={site.id} buildingName={site[lang]} lang={lang}/>
 </div></div></div>
}
