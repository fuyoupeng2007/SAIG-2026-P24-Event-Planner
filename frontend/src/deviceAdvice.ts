import {numberText} from './briefSeed'
import {containsContact,plan,dateText,channels,validate,type Setup} from './eventPlan'
import {propose,type Proposal} from './eventAgent'
import {type Conversation,contextRounds} from './eventCloud'
import {studioTask} from './localStudio'

function normalizeVoice(q:string){
 return q.normalize('NFKC').replace(/\s+/g,'').replace(/[一二三四五六七八九十百千万零两〇]+(?=个?人|位|名|分|天|点|元|块|个环节|段|人$)/g,numberText)
   .replace(/(\d+)个人/g,'$1人').replace(/改到|改作|调整成/g,'改为')
}
function revise(q:string){
 if(/建议|先别|不要改|如何|怎么|是否|合适吗|可以吗|为什么|[?？]/.test(q))return '建议'
 if(/文案|宣传语|招募|推文|发朋友圈|写一.*邀请/.test(q))return '宣传文案'
 if(/预案|应急安排/.test(q))return '应急预案'
 if(/物料|材料清单/.test(q))return '物料清单'
 if(/活动目标/.test(q))return '活动目标'
 if(/筹备安排|筹备清单/.test(q))return '筹备安排'
 return '建议'
}
export async function deviceReply(s:Setup,question:string,chat:Conversation,count:number,signal:AbortSignal){
 if(containsContact(question)||/JA24:|[<>]/i.test(question)||question.length>480)throw Error('请用 480 字以内的描述，移除联系方式、票号和特殊标记。')
 const q=normalizeVoice(question)
 const target=revise(q)
 const pack=(answer:string,proposal:Proposal)=>({round:{question,answer,device:true,suggestions:proposal.changes.join('；').slice(0,1480)},proposal})
 const direct=/(?:人数|名额|限额|上限|开场|压缩|延长|改成|改为|增加|加个|移除|加\d|删掉|删除|预算|费用|为期|几分钟|多少钱|提前|推迟|地点|改到|调整为|每人|人均|海报)/.test(q)
 if(direct&&target==='建议'&&!/先别|不要改|建议|如果|怎么|为什么|合适吗|能否|可以吗|是否|[?？]/.test(q)){
   try{
     const proposal=propose(s,q,count)
     const changed=JSON.stringify(proposal.next)!==JSON.stringify(s)
     return pack(changed?'已按你的要求排好，确认预览后再应用。':proposal.changes.join(' '),proposal)
   }catch(e){
     if(!(e instanceof Error)||!/我能帮你|没理解/.test(e.message))throw e
   }
 }
 const p=plan(s)
 const recent=chat.rounds.filter(x=>x.device).slice(-contextRounds).map(x=>x.question.slice(0,75)+' → '+(x.answer+' '+x.suggestions).slice(0,145))
 const request={theme:s.theme,goal:p.work,venue:s.venue,brief:question,target,recent,
   flow:p.tasks.map(t=>t.title+'（'+t.role+'，'+t.mins+' 分钟）').join('，').slice(0,620),
   facts:(dateText(s)+'，上限 '+s.limit+' 人。'+p.budget+' '+p.kit).slice(0,250)}
 const {answer:response}=await studioTask<{answer:string}>('advice',request,signal)
 const answer=response
 if(!answer||containsContact(answer)||/JA24:|[<>]/i.test(answer))throw Error('请换种描述后重试。')
 const next={...s},changes:string[]=[]
 const publicity=target==='宣传文案'
 if(publicity){
   const match=channels.findIndex(c=>question.includes(c))
   const n=match!==-1?match:s.channel??0
   next.channel=n;next.messages={...s.messages,[n]:answer}
   changes.push('更新'+channels[n]+'文案')
 }else if(target!=='建议'){
   const fields={'物料清单':'kit','活动目标':'work','筹备安排':'reserve','应急预案':'risk'} as const
   next[fields[target]]=answer
   changes.push('替换'+target)
 }
 const problem=validate(next,count,s)
 if(problem)throw Error(problem)
 return pack(answer,{next,changes,publicity})
}

