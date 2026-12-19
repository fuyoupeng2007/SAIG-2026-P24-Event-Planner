export type Task={title:string,role:string,detail:string,mins:number,origin?:number}
export const styles=['街巷日落','江上夜航','青竹月窗','拼贴派对','红砖画报']
export const channels=['社群通知','朋友圈','小红书','公众号']
export const posterFields={
 title:['标题',24],header:['页眉',26],seal:['印章',2],tag:['时长标语',28],
 date:['日期',14],hours:['时间',15],venue:['地点',32],
 fee:['费用',8],seats:['名额',10],signup:['报名说明',16]
} as const
export type PosterField=keyof typeof posterFields
export type PosterText=Partial<Record<PosterField,string>>
export type Setup={theme:string,venue:string,when:string,limit:number,
 extraSessions?:{when:string,tasks:Task[]}[],tasks?:Task[],work?:string,reserve?:string,kit?:string,risk?:string,unit?:number,fixed?:number,
 messages?:Record<number,string>,posterText?:PosterText,style?:number,channel?:number}
export const china=(ms:number)=>new Date(ms+8*3600000).toISOString().slice(0,16)
export const initial:Setup={theme:'江岸红砖拓印工坊',venue:'黎黄陂路街区 · 室内工作坊（拟）',when:china(Date.now()+7*86400000).slice(0,10)+'T14:00',limit:16}

export function start(s:Setup){return Date.parse(s.when+':00+08:00')}
export function stamp(s:Setup,mins:number){return china(start(s)+mins*60000).slice(11)}
export const day=(s:Setup)=>s.when.slice(0,10).replaceAll('-','.')
export function parts(s:Setup):Setup[]{
 const {extraSessions,...first}=s
 return [first,...(extraSessions??[]).map(x=>({...first,when:x.when,tasks:x.tasks}))]
}
export const slotTimes=(s:Setup)=>parts(s).map(x=>({when:x.when,minutes:duration(x)}))
export const totalMinutes=(s:Setup)=>parts(s).reduce((a,x)=>a+duration(x),0)
export function timeSpan(s:Setup,from:number,to:number,sep='–'){
 const time=(offset:number)=>{
  const local=china(start(s)+offset*60000)
  return (local.slice(0,10)===s.when.slice(0,10)?'':'次日 ')+local.slice(11)
 }
 return time(from)+sep+time(to)
}
export function scheduleInfo(s:Setup){
 const rows=parts(s),last=rows.at(-1)!
 const days=new Set(rows.map(day)).size
 const end=china(start(last)+duration(last)*60000).slice(0,10).replaceAll('-','.')
 const label=(days>1?days+' 天 · ':'')+rows.length+' 个时段'
 return {days,end,label,range:day(s)+(end===day(s)?'':' – '+end)}
}
export function dateText(s:Setup){
 if(!s.extraSessions?.length)return day(s)+'  '+timeSpan(s,0,duration(s),' – ')+'（武汉时间）'
 const {label,range}=scheduleInfo(s)
 return range+' · '+label+'（武汉时间）'
}
export const scheduleText=(s:Setup)=>parts(s).map((x,i)=>'第 '+(i+1)+' 段 · '+day(x)+'  '+timeSpan(x,0,duration(x))).join('\n')
export function shiftSchedule(s:Setup,when:string):Setup{
 const diff=Date.parse(when+':00+08:00')-start(s)
 if(!diff||!Number.isFinite(diff)||!s.extraSessions?.length)return {...s,when}
 return {...s,when,extraSessions:s.extraSessions.map(x=>({...x,when:china(start({...s,when:x.when})+diff)}))}
}
export function replacePart(s:Setup,index:number,edited:Setup):Setup{
 if(!index)return {...s,tasks:edited.tasks}
 return {...s,extraSessions:s.extraSessions?.map((x,i)=>i+1===index?{when:x.when,tasks:program(edited)}:x)}
}
export function retime(s:Setup,times:{when:string,minutes:number,source?:number}[]):Setup{
 const base=parts(s)
 const sessions=times.map(({when,minutes,source},i)=>{
  const part=base[source??0]??base[0]
  if(minutes===duration(part))return {...part,when}
  const tasks=program(part)
  if(minutes<tasks.length){
   if(part.tasks&&tasks.some(t=>t.origin===undefined))throw Error('第 '+(i+1)+' 段有 '+tasks.length+' 个环节，请至少安排同等分钟数，或先精简流程。')
   return {...part,when,tasks:[{title:'主题体验',role:'主理人',mins:minutes,detail:tasks[2]?.detail??tasks[0].detail}]}
  }
  return {...part,when,tasks:fit(part,minutes)}
 })
 const [first,...rest]=sessions
 return rest.length?{...first,extraSessions:rest.map(x=>({when:x.when,tasks:program(x)}))}:first
}
export const marks=['策划案','宣传海报','报名与提醒','活动小结']
function defaults(s:Setup){
 const route=/漫步|漫游|走读|散步|行走/.test(s.theme)
 const photo=/摄影|拍照|影像|光影/.test(s.theme)
 const print=/版画|拓印|印章/.test(s.theme)
 const reading=/诗|朗读|阅读|故事|讲述/.test(s.theme)
 const cooking=/厨房|烹饪|厨艺|家常菜|饺子/.test(s.theme)||s.tasks?.some(t=>t.title==='入场洗手与分桌')
 const exhibition=/摄影展|影展|照片展/.test(s.theme)||s.tasks?.some(t=>t.title==='入场领观展卡')
 const mode=cooking?'烹饪体验':exhibition?'摄影展':route?'街区走读':photo?'街区摄影':print?'纸上拓印':reading?'共读分享':'主题共创'
 const kit=route?'自绘街区路线卡、铅笔、饮用水':photo?'自带手机、构图卡、便携展板':print?'自制仿砖纹理板、薄纸、蜡块、垫板':reading?'自写短篇、书签、便签纸':'卡纸、彩笔、展示夹'
 const work=route?'完成一张沿途观察地图':photo?'用三个取景框记录江岸街巷':print?'把仿砖纹样拓在一张纸上，做成街区明信片':reading?'为老街写一段原创朗读稿':'把身边的江岸元素画成主题卡片'
 const activity=route?'领队带队观察黎黄陂路临街建筑轮廓，队尾清点，全程走人行道，沿原路返回。':photo?'从远景、窗格、光影三种构图中各选一个，避开行人正脸及私人空间。':print?'覆纸压实，用蜡块侧锋轻扫，换色叠印。只用自制板，禁止在老建筑本体拓印。':reading?'每人用一句话描写街角声音，独立写作后两人互读，把观察与史料区分开。':'观察老街门窗、路牌和色彩，围绕主题画一张卡，背面写下创作理由。'
 const tasks=[
   ['签到分组','场务','按匿名票号签到，介绍现场动线与活动安排。'],
   [mode+'示范','主理人','介绍「'+s.theme+'」目标，示范一次，讲解边界与安全。'],
   ['参与者实践','带组员',activity],
   ['作品交流','主理人','每组选一份作品分享，记录自愿展示的作品数量。'],
   ['收尾清点','场务','清点人数与物料，收回废纸，记录改进意见并结束活动。']
 ].map(([title,role,detail],i)=>({title,role,detail,mins:[10,15,40,15,10][i],origin:i}))
 const budget='物料每人 '+(s.unit??12)+' 元 × '+s.limit+' ＋ 公用耗材 '+(s.fixed??60)+' 元，合计 '+(s.limit*(s.unit??12)+(s.fixed??60))+' 元。场地与人力按合作支持估算，发布前确认。'
 const reserve='提前 7 天确认场地、容量与无障碍通道，提前 1 天确认天气并备齐 '+(s.limit+2)+' 份物料。开场前 30 分钟布置，主理人、带组员、场务各 1 名。'
 const risk=route?'先踩线，遇雨或拥挤改在集合点室内按路线卡讲解。':'遇恶劣天气或场地不可用时暂停，提前在原招募渠道公告调整。'
 return {mode,kit,work,tasks,budget,reserve,risk}
}
export function containsContact(text:string){
 const compact=text.normalize('NFKC').replace(/[\s\u200B-\u200D]/g,'')
 return /JA[-–—]?[A-F0-9]{6}|1[3-9]\d{9}|\d{15}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(compact)
}

export function duration(s:Setup){return s.tasks?.reduce((n,t)=>n+t.mins,0)??90}
export function program(s:Setup):Task[]{
 const d=defaults(s)
 return (s.tasks??d.tasks).map(t=>({...t,detail:t.origin===undefined?t.detail:d.tasks[t.origin].detail}))
}
export function plan(s:Setup){
 const d=defaults(s)
 const work=s.work||d.work, kit=s.kit||d.kit,reserve=s.reserve||d.reserve,risk=s.risk||d.risk
 let offset=0
 const tasks=program(s).map(t=>{
   const begin=offset;offset+=t.mins
   return {...t,time:timeSpan(s,begin,offset)}
 })
 const minutes=totalMinutes(s)
 const channel=s.channel??0
 const bodies=[
   '在江岸，花 '+minutes+' 分钟'+work+'。欢迎初次参加的街坊和游客，材料现场备好。',
   '想约你一起逛江岸。留出 '+minutes+' 分钟，我们一起'+work+'。第一次来也没关系，带上好奇心就好。',
   '江岸街头的 '+minutes+' 分钟体验｜新手也能参加\n这次的小目标是'+work+'。\n现场准备了'+kit+'。\n#武汉活动 #江岸老街 #城市漫游',
   '从街巷里发现江岸\n\n这次活动，我们邀请街坊和游客一起'+work+'。\n\n活动安排\n'+(s.extraSessions?.length?'各时段详见下方日程。':tasks.map(t=>t.time+'　'+t.title).join('\n'))+'\n\n现场物料\n'+kit+'。'
 ]
 const body=s.messages?.[channel]??bodies[channel]
 const copy=['「'+s.theme+'」',body,dateText(s),...(s.extraSessions?.length?[scheduleText(s)]:[]),s.venue,'免费 · 限 '+s.limit+' 人 · 请到主办方现场报名台领取匿名票号。'].join('\n')
 return {...d,work,kit,reserve,risk,tasks,body,copy}
}
export function posterProblem(field:PosterField,value:string){
 const [name,max]=posterFields[field]
 if(containsContact(value.normalize('NFKC').replace(/[-‐‑–—()]/g,'')))return '为保护隐私，请移除票号、手机号和邮箱。'
 if(!value.trim()||Array.from(value).length>max||/[\r\n]/.test(value))return name+'请填写 1–'+max+' 字，限单行。'
 return ''
}
export function validate(s:Setup,count:number,previous?:Setup){
 if(!s.theme.trim()||!s.venue.trim()||s.theme.length>20||s.venue.length>32)return '主题需为 1–20 字，地点需为 1–32 字。'
 if(!Number.isInteger(s.limit)||s.limit<1||s.limit>40)return '人数上限为 1–40 人。'
 if(s.limit<count)return '已有 '+count+' 人报名，不能将上限调到更低。'
 if(!Number.isFinite(start(s))||s.when!==previous?.when&&start(s)<=Date.now())return '请选择未来的开始时间。'
 const rows=parts(s)
 if(rows.length>366)return '每场最多安排 366 个时段。'
 let end=0
 for(const [i,row] of rows.entries()){
   if(!Number.isFinite(start(row))||china(start(row))!==row.when||row.when.startsWith('0000-'))return '请检查第 '+(i+1)+' 段日期。'
   if(start(row)<end)return '第 '+(i+1)+' 段与前一段重叠，请调整日程或缩短环节。'
   const list=program(row)
   if(!list.length||list.length>24)return '每个时段请保留 1–24 个环节。'
   if(list.some(t=>!t.title.trim()||t.title.length>24||!t.role.trim()||t.role.length>16||!t.detail.trim()||t.detail.length>240||!Number.isInteger(t.mins)||t.mins<1||t.mins>1440))return '请检查环节名称、分工、说明和分钟数，每段至少 1 分钟。'
   if(duration(row)>1440)return '每个时段最长 24 小时。请在调整日程中增加时段。'
   end=start(row)+duration(row)*60000
   if(china(end).startsWith('+'))return '结束日期超出范围。'
 }
 if([s.unit??12,s.fixed??60].some(n=>!Number.isInteger(n)||n<0||n>99999))return '费用请输入 0–99999 的整数。'
 for(const key of Object.keys(s.posterText??{}) as PosterField[]){
   const value=s.posterText?.[key]
   if(!Object.hasOwn(posterFields,key)||typeof value!=='string')return '海报文字格式不正确。'
   const problem=posterProblem(key,value)
   if(problem)return problem
 }
 if(containsContact(JSON.stringify(s)))return '为保护隐私，请移除票号、手机号和邮箱。'
 return ''
}
export function fit(s:Setup,total:number){
 const tasks=program(s)
 if(!Number.isInteger(total)||total<tasks.length||total>1440)throw Error('总时长应为 '+tasks.length+'–1440 分钟。')
 const extra=total-tasks.length
 let sum=0,last=0
 return tasks.map(t=>{
   sum+=t.mins
   const next=Math.round(sum*extra/duration(s))
   const mins=1+next-last;last=next
   return {...t,mins}
 })
}
export const titleTime=(s:Setup)=>timeSpan(s,0,duration(s))+' · '+duration(s)+' 分钟'

