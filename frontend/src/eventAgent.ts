import {shiftSchedule,retime,slotTimes,china,start,channels,styles,program,plan,fit,containsContact,titleTime,validate,type Setup,type Task} from './eventPlan'
export type Proposal={next:Setup,changes:string[],publicity:boolean}
const names=['一','二','三','四','五','六','七','八','九','十']
function indexOfStep(text:string,list:Task[]){
 const ord=text.match(/第([一二三四五六七八九十]|\d+)(?:个)?(?:环节|项|步|段)/)
 if(ord)return Number(ord[1])?Number(ord[1])-1:names.indexOf(ord[1])
 return list.findIndex(t=>text.includes(t.title)||['签到','实践','分享','交流','收尾','示范','茶歇'].some(w=>text.includes(w)&&t.title.includes(w)))
}
export function propose(current:Setup,request:string,count:number):Proposal{
 const next={...current},changes:string[]=[]
 let publicity=false
 const unknown:string[]=[]
 if(containsContact(request))throw Error('请不要输入票号、电话或邮箱。')
 const parts=request.normalize('NFKC').trim().split(/[,，。；;\n]|然后|并且|再帮我/).map(v=>v.trim()).filter(Boolean)
 for(const raw of parts){
  const q=raw.replace(/^(?:麻烦|请|帮我|给我|把|将|再|并|顺便|帮忙)+/,'').trim()
  const tasks=program(next)
  const index=indexOfStep(q,tasks)
  const mins=q.match(/(\d+)\s*(?:分钟|分(?:钟)?$)/)
  const capacity=q.match(/(?:人数|名额|上限|限额|规模|限|改成|改为|容纳|开放|招募)\D{0,8}(\d+)\s*(?:人|位|名|个|$)/)
  const clock=q.match(/(上午|下午|晚上|早上)?\s*(\d{1,2})(?::(\d{1,2})|点(半|\d{1,2})?)/)
  const place=q.match(/^(?:集合地点|活动地点|地点|地址|场地|主题|活动名称|活动名|标题|活动主题|活动目标|目标|物料|应急安排|预案)(?:修改为|改成|改为|换成|调整为|设为|定在|设置为|是|:)\s*(.+)$/)
  const price=q.match(/(人均|每人|公共|公用|固定)\D{0,9}(\d+)\s*元?/)
  const channel=channels.findIndex(name=>q.includes(name))
  const style=styles.findIndex(name=>q.includes(name))
  const number=q.match(/第?([一二三四五1-5])(?:版|款|张|号)/)
  const tone=/朋友圈|社群|小红书|公众号|招募|文案|宣传|推文|推广|海报文字|发群|招新|招人/.test(q)
  const span=q.match(/^(?:活动)?(?:为期|改为|办|改成|连续办|安排|排|设为|延长到)\s*([一二三四五六七八九十]|\d+)\s*天$/)
  if(span){
    const n=Number(span[1])||names.indexOf(span[1])+1
    const times=slotTimes(next).map((x,source)=>({...x,source}))
    const days=new Set(times.map(x=>x.when.slice(0,10))).size
    if(n<=days||times.length+n-days>366)throw Error('请在「调整日程」中设置天数，最多合计 366 段。')
    const last=times.at(-1)!
    const base=start({...next,when:last.when.slice(0,10)+next.when.slice(10)})
    for(let i=1;i<=n-days;i++)times.push({...times[0],when:china(base+i*86400000)})
    Object.assign(next,retime(next,times))
    changes.push('活动延长至 '+n+' 天，新增日期沿用首段流程')
  }else if(place){
    const value=place[1].replace(/^[「“"]|[」”"]$/g,'').trim()
    const key=/主题|名称|标题|活动名/.test(q.slice(0,5))?'theme':/目标/.test(q.slice(0,4))?'work':q.startsWith('物料')?'kit':/^(应急|预案)/.test(q)?'risk':'venue'
    next[key]=value
    changes.push(({theme:'主题',venue:'地点',work:'目标',kit:'物料',risk:'预案'})[key]+' → '+value)
  }else if(capacity){
    next.limit=Number(capacity[1]);changes.push('名额 → '+next.limit+' 人')
  }else if(price){
    const per=/每人|人均/.test(price[1])
    next[per?'unit':'fixed']=Number(price[2]);changes.push((per?'每人物料':'公用耗材')+' → '+price[2]+' 元')
  }else if(clock&&/开始|时间|开场|改到|改为|推迟|提前|改成|定在/.test(q)){
    let hour=Number(clock[2])
    if(/下午|晚上/.test(clock[1])&&hour<12)hour+=12
    const minute=Number(clock[3]??(clock[4]==='半'?30:clock[4]||0))
    if(hour>23||minute>59)throw Error('时间超出范围，请使用 24 小时制，如 15:30。')
    Object.assign(next,shiftSchedule(next,next.when.slice(0,11)+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')))
    changes.push('开始时间 → '+next.when.slice(11))
  }else if(/删除|删掉|去掉|移除|取消/.test(q)&&index>=0&&tasks[index]){
    changes.push('移除「'+tasks[index].title+'」');tasks.splice(index,1);next.tasks=tasks
  }else if(index>=0&&tasks[index]&&/负责人|负责|带队|主持/.test(q)&&!mins){
    const role=q.match(/(?:交给|由|改成|换成|改为|设为)(.+?)(?:来?负责|主持|带队|$)/)?.[1]
    if(!role)throw Error('试试“签到由志愿者负责”。')
    tasks[index].role=role;next.tasks=tasks;changes.push(tasks[index].title+' → '+role+'负责')
  }else if(index>=0&&tasks[index]&&/上移|下移|提前一位|后移一位/.test(q)){
    const dest=index+(/上移|提前一位/.test(q)?-1:1)
    if(!tasks[dest])throw Error('这个环节已经在边界了。')
    tasks.splice(dest,0,tasks.splice(index,1)[0]);next.tasks=tasks;changes.push('调整顺序 → 第 '+(dest+1)+' 项为'+tasks[dest].title)
  }else if(/插入|新增|增加|加上|安排|加个|添加|加一|加\s*\d|加场/.test(q)&&(!mins||!/延长|缩短|总时长|增加到/.test(q))&&!(index>=0&&/增加\s*\d+\s*分钟$/.test(q))){
    const known=['茶歇','休息','互动问答','问答','破冰','合影','自由交流','抽奖','讲解','分享','签到'].find(v=>q.includes(v))
    const title=known||q.split(/添加|插入|新增|增加|加上|安排|加个|加/).pop()!.replace(/(\d+\s*分钟|一个|环节|一段|[「」“”]|的)/g,'').trim()
    if(!title)throw Error('请告诉我环节名称，如“增加 10 分钟茶歇”。')
    const minsNew=Number(mins?.[1]||10)
    const pos=/最后|末尾/.test(q)?tasks.length:/开头|最前/.test(q)?0:index>=0&&tasks[index]&&/之前|之后|前加|后加|后插|前插/.test(q)?index+(/之后|后加|后插/.test(q)?1:0):Math.max(0,tasks.length-1)
    const detail=/茶歇|休息/.test(title)?'提醒大家补水、休息，整理桌面并确认下一环节的集合时间。':/互动|问答/.test(title)?'邀请参与者提问，主理人现场回应，记录尚需核实的问题。':/合影/.test(title)?'仅邀请自愿且同意拍摄的参与者合影，不公开发布。':'介绍环节安排，邀请大家自愿参与，结束前留出时间衔接下一项。'
    tasks.splice(pos,0,{title,mins:minsNew,role:/茶歇|休息/.test(title)?'场务':'主理人',detail})
    next.tasks=tasks;changes.push('第 '+(pos+1)+' 项加入「'+title+'」 '+minsNew+' 分钟')
  }else if(mins){
    const n=Number(mins[1])
    if(index>=0&&tasks[index]){
      const t=tasks[index]
      t.mins=/缩短|减少/.test(q)&&!/[到至]/.test(q)?t.mins-n:/延长|增加/.test(q)&&!/[到至]/.test(q)?t.mins+n:n
      changes.push(t.title+' → '+t.mins+' 分钟');next.tasks=tasks
    }else if(/压缩|总时长|全程|活动时长|整个流程|流程.*(?:调整|改|缩)|控制在|时长改/.test(q)){
      next.tasks=fit(next,n);changes.push('按比例重排 '+tasks.length+' 个环节')
    }else unknown.push(raw)
  }else if(/雨|天气|应急|安全预案/.test(q)){
    next.risk='活动前一天查看天气。遇雨先确认室内场地和容量，在原招募渠道告知新安排；无法安全开展时延期，场务负责入口引导。'
    changes.push(next.risk)
  }else if(style>=0||(/海报/.test(q)&&number)){
    next.style=style>=0?style:Number(number![1])?Number(number![1])-1:names.indexOf(number![1])
    publicity=true;changes.push('海报 → '+styles[next.style])
  }else if(tone){
    next.channel=channel<0?0:channel
    const cp=next.channel
    const body=plan({...next,messages:undefined}).body
    const msg=/简短|短一点|精简|一句话/.test(q)?'来江岸，一起'+plan(next).work+'。欢迎零基础参加！':/亲子|孩子/.test(q)?'和孩子一起发现江岸的细节。\\n'+body:/活泼|轻松|有趣/.test(q)?'这次不赶路，一起玩点新花样！\\n'+body:body
    next.messages={...next.messages}
    if(msg===body)delete next.messages[cp]
    else next.messages[cp]=msg
    publicity=true;changes.push('生成'+channels[cp]+'文案')
  }else if(/预算|费用|多少元|多少钱/.test(q))changes.push(plan(next).budget)
  else if(/检查|建议|还有什么|优化/.test(q)){
    changes.push('已排 '+tasks.length+' 项，'+titleTime(next)+'。'+(next.venue.includes('拟')?'集合地点仍标注为拟定，宣传前请先确认。':'请核对场地容量和人员分工。')+(tasks.some(v=>v.mins>30)?'较长的环节可安排一次休息。':''))
  }else unknown.push(raw)
 }
 if(!changes.length)throw Error('我能帮你改流程、算预算和写宣传文案。试试“签到改为 15 分钟，地点改为青岛路 10 号”。')
 if(unknown.length)throw Error('没理解“'+unknown.join('，')+'”，请拆开说。还没有修改。')
 const problem=validate(next,count,current)
 if(problem)throw Error(problem)
 if(titleTime(next)!==titleTime(current))changes.push(titleTime(next))
 if(next.limit!==current.limit||next.unit!==current.unit||next.fixed!==current.fixed)changes.push(plan(next).budget)
 return {next,changes,publicity}
}

