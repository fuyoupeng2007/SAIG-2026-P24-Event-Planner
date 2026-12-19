import {china,containsContact,fit,validate,type Setup,type Task} from './eventPlan'

type Seed={plan:Setup,kind:string,estimated:boolean,assumptions:string[]}
type Step=[title:string,role:string,detail:string]
type Format={
 kind:string,theme:string,venue:string,seats:number,minutes:number,unit:number,fixed:number,
 work:string,kit:string,reserve:string,risk:string,copy:string,steps:Step[]
}
const dayMs=86400000
const pad=(n:number)=>String(n).padStart(2,'0')
const digits='零一二三四五六七八九'
const units:Record<string,number>={十:10,百:100,千:1000,万:10000}
export function numberText(word:string){
 const normalized=word.replace(/[两俩]/g,'二').replace(/〇/g,'零')
 if(!/[十百千万]/.test(normalized))return Array.from(normalized,c=>digits.indexOf(c)).join('')
 let total=0,section=0,n=0
 for(const c of normalized){
   if(c==='万'){total+=(section+n||1)*10000;section=n=0}
   else if(units[c]){section+=(n||1)*units[c];n=0}
   else n=digits.indexOf(c)
 }
 return String(total+section+n)
}

function clockTime(q:string,after?:number){
 const spoken=q.replace(/(?:周|星期|礼拜)[1-7日天末]/g,' ')
 const clock=spoken.match(/(上午|早上|早晨|凌晨|中午|下午|晚上|晚间|傍晚|明晚|今晚)?(\d{1,2})(?:点(?:钟)?(半|1刻|3刻|\d{1,2}分?)?|:(\d{2}))/)
 if(!clock)return
 let hour=Number(clock[2])
 const part=clock[3]||clock[4]||'0'
 const minute=part==='半'?30:part==='1刻'?15:part==='3刻'?45:parseInt(part)
 if(/晚|下午/.test(clock[1]||'')&&hour<12||clock[1]==='中午'&&hour<6)hour+=12
 if(hour===12&&/凌晨|早上/.test(clock[1]||''))hour=0
 if(!clock[1]&&after!==undefined&&hour<12&&hour*60+minute<=after&&hour*60+minute+720>after)hour+=12
 if(hour<24&&minute<60)return {minutes:hour*60+minute,rest:spoken.slice((clock.index??0)+clock[0].length)}
}

function dateAndTime(q:string,notes:string[]){
 const now=Date.now(),today=china(now).slice(0,10)
 const base=Date.parse(today+'T00:00:00Z')
 const weekday=(new Date(base).getUTCDay()+6)%7
 const offset=(n:number)=>new Date(base+n*dayMs).toISOString().slice(0,10)
 const dates=q.match(/(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/)||
   q.match(/(?:(\d{4})年)?(\d{1,2})[月/](\d{1,2})(?:日|号)?/)
 const week=q.match(/(下下|下个?|本|这(?:个)?)?(?:星期|周|礼拜)([1-7日天末])/)
 const relative=q.match(/大后天|后天|明天|明早|明晚|今天|今晚|今早/)
 const later=Number(q.match(/(\d+)天后/)?.[1])||7*Number(q.match(/(\d+)周后/)?.[1])
 let date=''
 if(dates){
   const suffix='-'+pad(Number(dates[2]))+'-'+pad(Number(dates[3]))
   date=(dates[1]||today.slice(0,4))+suffix
   if(!dates[1]&&date<today)date=String(Number(today.slice(0,4))+1)+suffix
 }else if(later>=1&&later<=3650){
   date=offset(later)
 }else if(relative){
   date=offset(relative[0]==='大后天'?3:relative[0]==='后天'?2:relative[0].startsWith('明')?1:0)
 }else if(week){
   const target=week[2]==='末'?6:Number(week[2])||7
   let diff=target-1-weekday
   if(week[1]?.startsWith('下'))diff+=week[1]==='下下'?14:7
   else if(diff<0)diff+=7
   date=offset(diff)
   if(week[2]==='末')notes.push('周末暂选周六，可改为周日。')
 }
 const clock=clockTime(q)
 let time=clock?pad(Math.floor(clock.minutes/60))+':'+pad(clock.minutes%60):''
 if(!time){
   time=/晚|傍晚/.test(q)?'19:00':/上午|早上|明早/.test(q)?'09:00':/中午/.test(q)?'12:00':'14:00'
   notes.push('开场暂定武汉时间 '+time+'。')
 }
 if(!date){date=offset(7);notes.push('日期暂定一周后，可随场地档期调整。')}
 const when=date+'T'+time
 const start=Date.parse(when+':00+08:00')
 if(!Number.isFinite(start)||start<=now||china(start)!==when||date>='9998-01-01'){
   notes.push('原日期已过或无法识别，暂排一周后，请核实。')
   return offset(7)+'T'+time
 }
 return when
}

function duration(q:string,fallback:number,notes:string[]){
 const clock=clockTime(q)
 if(clock&&/^(?:开始)?(?:到|至|[-~–])/.test(clock.rest)){
   const end=clockTime(clock.rest.split(/[,。;]/)[0],clock.minutes)
   if(end){
     const span=(end.minutes-clock.minutes+1440)%1440
     if(span>=6)return span
   }
 }
 const hours=q.match(/(\d+(?:\.\d+)?)(?:个)?(半)?(?:小时|钟头)(半|(\d+)分(?:钟)?)?/)
 const mins=q.match(/(\d+)分钟/)
 const amount=hours?Math.round(Number(hours[1])*60)+(hours[2]||hours[3]==='半'?30:Number(hours[4]||0)):
   /半个?(?:小时|钟头)/.test(q)?30:mins?Number(mins[1]):0
 if(amount>=6&&amount<=1440)return amount
 notes.push('每场先排 '+fallback+' 分钟，六个环节的时长均可调整。')
 return fallback
}

function budget(q:string,format:Format,n:number,notes:string[]){
 const per=q.match(/(?:人均|每人|每位|每个?人)[^\d,。]{0,9}(\d+)(?:元|块)?/)
 const common=q.match(/(?:公用|公共|固定|共用)[^\d,。]{0,8}(\d+)/)
 const all=q.match(/(?:总预算|总经费|经费|总共|预算|总费用)[^\d,。]{0,7}(\d+)(?:元|块)?/)
 const total=all&&!/每人|每位|人均|每个人/.test(all[0])&&(!per||!per[0].includes(all[0]))?Number(all[1]):undefined
 let unit=per?Number(per[1]):format.unit
 let fixed=common?Number(common[1]):format.fixed
 if(total!==undefined&&Number.isSafeInteger(total)&&total<=99999){
   if(!per||unit*n>total)unit=Math.floor(Math.max(0,total-(common?Math.min(fixed,total):Math.floor(total/5)))/n)
   fixed=total-unit*n
 }
 if(unit>99999||fixed>99999){unit=format.unit;fixed=format.fixed;notes.push('原金额超出单项范围，需重新核对。')}
 notes.push('物料费按全程估算为 '+(unit*n+fixed)+' 元，不含场地与人力。按实到人数复核采购量。')
 return {unit,fixed}
}

function clean(value:string|undefined,max:number){
 if(!value)return ''
 const text=value.trim().replace(/[「」“”《》"]/g,'')
 if(containsContact(text)||/票夹|票号|身份证|微信|邮箱|电话|https?:|@|[<>]/i.test(text))return ''
 return text.length<=max?text:''
}
function activityFormat(raw:string):Format{
 const dumplings=/[包抱煲爆][水]?饺|包[角脚绞娇]子|饺子|水饺/.test(raw)
 if(dumplings||/烹[饪任韧认壬调]|[彭朋鹏棚澎蓬][饪任韧认壬]|厨[艺房师]|做[菜饭]|美食|烘焙|料理|学做菜/.test(raw)){
   return {
     kind:'烹饪',theme:dumplings?'邻里厨房 · 一起包饺子':'邻里厨房 · 家常菜共创',venue:'社区共享厨房（拟）',seats:12,minutes:120,unit:18,fixed:36,
     work:dumplings?'练习两种饺子封口，合做一张图解食谱':'把一道家常菜的搭配和步骤做成食谱卡',
     kit:(dumplings?'饺子皮、标明配料的馅料、独立托盘':'分装食材、配料标签、独立餐具')+'、洗手用品、食谱卡、记号笔',
     reserve:'提前确认厨房使用许可、可用操作台和带教人员。按需发放材料，另备空白食谱卡供只观察的人使用。',
     risk:'提前展示配料及过敏原。有疑虑可只观察，不安排试吃。热源和刀具仅由场地方专业人员管理，条件不足时改用纸样演练。',
     copy:dumplings?'一张圆皮能捏出几种花边？带上你家包饺子的小窍门，和邻居换一种包法。第一次尝试也欢迎，可以只观察、画步骤卡。':
       '你最想留住哪一道家常菜？带一个厨房故事来，和邻居交换搭配灵感，画一张回家也看得懂的食谱卡。可以只观察，不必试吃。',
     steps:[
       ['入场洗手与分桌','场务','核对报名人数，指引洗手，按操作台分桌。展示配料表，说明观察席位置。'],
       ['认识食材与操作边界','带教老师','介绍当日材料和分工，示范如何使用独立托盘，说明哪些设备只由场地方操作。'],
       dumplings?['示范包饺子','带教老师','用一张饺子皮示范对折和捏褶两种封口。每桌安排一人记录最容易漏掉的一步。']:
         ['拆解家常菜','带教老师','以一份成品图为例，逐一展示食材卡。请每桌选出主料、配料及一种替代搭配。'],
       dumplings?['分桌练习与互看','带组员','两人搭档，轮流练习封口、观察和画图。把成品交给场地方统一处理，现场不试吃。']:
         ['共创食谱卡','带组员','每桌按顺序摆放食材卡和步骤图，用一句话写明每一步的目的，再与邻桌交换检查。'],
       ['交换厨房窍门','主持人','每桌展示一张步骤卡，说说哪里最难，邀请另一桌补充一种做法。'],
       ['清洁交接','场务','清点托盘和餐具，整理台面，按场地方要求交接食材。提醒带走自己的食谱卡。']
     ]
   }
 }
 if(/摄影.{0,8}(?:展|策划|投稿|作品征集)|影展|照片展|影像展|图片展|相片展|摄像展|摄影/.test(raw)){
   return {
     kind:'摄影展',theme:'街巷光影 · 社区摄影展',venue:'社区文化中心展厅（拟）',seats:24,minutes:120,unit:3,fixed:180,
     work:'策划一条观展路线，围绕三组照片写下观众短评',
     kit:'已授权照片小样、展板、可移胶、展签、编号贴、观众短评卡和铅笔',
     reserve:'提前两周征集原创摄影投稿，每人最多 2 幅，附作品说明和展示授权。策展人核实作者署名、人物肖像许可及展期后再选片，开场前复查展板与通道。',
     risk:'未确认授权的作品不展出，遇撤展要求立即遮挡并交策展人复核。拥挤时分批入场，不默认允许翻拍或线上转载。',
     copy:'同一条街，换个时间就像换了地方。欢迎带着好奇来逛展，选出两张想放在一起的照片，留下一条给作者的短评。投稿请提前确认原创与展示授权。',
     steps:[
       ['入场领观展卡','场务','按实到人数分批入场，发放展区图与短评卡，说明拍摄限制和无障碍路线。'],
       ['策展导读','策展人','从两幅开场作品讲起，说明征集主题、选片标准和三组作品的叙事顺序。'],
       ['核对授权与布展','展务','展示授权清单的空白范例，按编号核对署名展签。在互动展板上用已获授权的小样试排不同顺序。'],
       ['分组参观','导览员','分组沿路线错峰观展。各组找出一对呼应的画面，记下作品编号和构图细节。'],
       ['观众点评与交流','主持人','按作品编号收集短评，先描述画面再说感受。邀请创作者回应，公开引用评论前另行征得同意。'],
       ['收卡与撤展交接','展务','清点照片、展签与短评。按约定展期交接保管或撤展，归还原作并处理到期授权材料。']
     ]
   }
 }
 const reading=/读书|共读|阅读|朗读|诗会/.test(raw)
 return {
   kind:reading?'读书会':'通用',theme:reading?'邻里读书会':'社区主题共创活动',venue:'社区活动室（拟）',seats:16,minutes:90,unit:6,fixed:30,
   work:reading?'读一段文字，交换各自的理解':'完成一张主题作品卡，和邻桌交换改进建议',
   kit:reading?'自备书籍、书签、摘记卡、铅笔':'主题示例卡、空白卡片、彩笔、展示夹',
   reserve:'提前确认场地、座位、照明和无障碍通道。另备两套材料。',
   risk:'场地不可用时提前通知改期。参与者可选择旁听，不强制发言、拍照或公开作品。',
   copy:reading?'带一本想和别人聊聊的书，选一段读给同桌听。欢迎谈谈它和你生活的联系，也可以安静旁听。':'带着一个想法来，不需要准备成品。我们从一个具体例子开始，分组动手做一张主题卡，再交换彼此的建议。',
   steps:[
     ['入场分组','场务','按实到人数分桌，每桌发一份材料，留出旁听席。'],
     [reading?'介绍共读篇目':'主题引入','主持人',reading?'介绍篇目和作者，邀请大家带着一个问题阅读。':'展示一个完成示例，请大家说说最想解决的问题。'],
     [reading?'自主阅读':'收集想法','带组员',reading?'各自选出一个段落，把最有共鸣的一句话记在书签上。':'每人写一个具体想法，轮流说明，找出可以合并的内容。'],
     [reading?'轮读与讨论':'制作主题卡','带组员',reading?'轮流朗读所选片段，比较不同理解，整理一个仍想追问的问题。':'选一个共同主题，在卡片上写下想法、第一步行动和需要的帮助。'],
     ['小组交流','主持人','各组自愿分享一项发现，邻组补充一条建议。'],
     ['整理收尾','场务','回收公用材料，检查随身物品，收集一条改进建议。']
   ]
 }
}

export function briefSeed(text:string):Seed{
 const raw=text.normalize('NFKC').replace(/\s+/g,'')
 const q=raw.replace(/(星期|周|礼拜)([一二三四五六])/g,(_,p,c)=>p+numberText(c))
   .replace(/[零〇一二两俩三四五六七八九十百千万]+/g,numberText)
 const format=activityFormat(raw)
 const assumptions:string[]=[]
 const people=q.match(/(?:(\d+)(?:到|至|[-~]))?(\d+)(?:个)?(?:人|位|名|小朋友|孩子)/)
 const specified=q.match(/(?:人数|名额|规模|上限|招募|邀请)(?:是|为|定为|大约|预计|约|有|控制在|按)?(\d+)/)
 const n=Number(people?.[2]||specified?.[1])
 const estimated=!n||n>40||!!people?.[1]||/人数.{0,6}(?:待定|不定|不确定|没定|不清楚)|(?:预计|大概|大约|约)\d+|\d+个?人(?:左右|上下)/.test(q)
 const limit=n>0?Math.min(40,n):format.seats
 if(estimated)assumptions.push((n>40?'单场上限为 40 人，需另行分批。':'')+'人数暂估 '+limit+' 人，可随确认人数调整。')
 const when=dateAndTime(q,assumptions)
 const minutes=duration(q,format.minutes,assumptions)
 const days=Number(q.match(/(\d+)天(?!后|前|内)/)?.[1]||1)
 const count=days>=1&&days<=366?days:1
 if(days!==count)assumptions.push('天数超出可排范围，先排首日。')
 if(count>1)assumptions.push('暂按连续 '+count+' 天、每天同一时间各安排一场。')
 const explicit=raw.match(/(?:主题|活动名称|名字)(?:叫做?|是|为|定为|:)([^,。;！!?]+)/)?.[1]||raw.match(/[「“《]([^」”》]+)[」”》]/)?.[1]
 const topic=raw.match(/(?:举办|组织|策划|办|搞|做)(?:一个|一场|一次|个|场|次)?(?:为期[^天]{1,5}天的?)?([^,。;！!?]{2,17}?(?:活动|分享会|工作坊|沙龙|比赛|市集|音乐会|体验课|读书会|摄影展))/)?.[1]
 const standalone=raw.match(/(?:^|[,。;])([^,。;]{2,14}?(?:工作坊|活动|分享会|展览|沙龙|比赛|体验课|音乐会|市集))(?=[,。;]|$)/)?.[1]
 const candidate=topic||standalone
 const generic=candidate&&!/^(我想|准备|请帮|打算|想要|下周|本周|这周|周末)/.test(candidate)?candidate:undefined
 const theme=clean(explicit,20)||clean(format.kind==='通用'?generic:undefined,20)||format.theme
 const place=raw.match(/(?:活动地点|集合地点|地点|场地)(?:定在|设在|在|为|是|:)?([^,。;！!?]{2,32})/)?.[1]||
   raw.match(/在([^,。;！!?]{2,32}?)(?:举办|办一|举行|组织|开展|搞一)/)?.[1]
 const venue=clean(place,32)||format.venue
 assumptions.push(venue===format.venue?'地点拟定为'+venue.replace('（拟）','')+'，需确认档期与容量。':'请确认场地许可和容量。')
 const prices=budget(q,format,limit,assumptions)
 const tasks:Task[]=format.steps.map(([title,role,detail],i)=>({title,role,detail,mins:[10,10,20,25,15,10][i]}))
 const plan:Setup={theme,venue,when,limit,tasks,...prices,work:format.work,kit:format.kit,reserve:format.reserve,risk:format.risk,messages:{0:format.copy}}
 plan.tasks=fit(plan,minutes)
 if(count>1){
   const start=Date.parse(when+':00+08:00')
   plan.extraSessions=Array.from({length:count-1},(_,i)=>({when:china(start+(i+1)*dayMs),tasks:plan.tasks!.map(t=>({...t}))}))
 }
 if(validate(plan,0)){
   plan.theme=format.theme
   plan.venue=format.venue
   assumptions.push('部分信息无法安全识别，已暂用示例主题和场地，请核实。')
 }
 return {plan,kind:format.kind,estimated,assumptions}
}
