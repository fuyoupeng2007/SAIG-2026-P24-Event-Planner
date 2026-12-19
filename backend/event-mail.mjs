import {randomInt,randomUUID,randomBytes,createHmac,timingSafeEqual} from 'node:crypto'
import {execFile} from 'node:child_process'
import {readFileSync, writeFileSync, renameSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {makeCalendar,calendarSessions} from '../shared/eventCalendar.mjs'

const frontend=createRequire(new URL('../frontend/package.json',import.meta.url))
const origin='http://127.0.0.1:3005'
const invalidText=/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029<>@]|票夹|票号|身份证|邮箱|微信号|联系电话|https?:|www\.|(?:JA[-–—]?)[A-F0-9]{6}|1[3-9]\d{9}|\d{15}/iu

const fields=new Set(['requestId','theme','venue','when','minutes','extraSessions','reminderMinutes','recipient','consent','proof','ticketCode'])
function validRecipient(address){
  if(typeof address!=='string'||address.length>254)return false
  const [user,domain,...extra]=address.split('@')
  return !extra.length&&user.length<=64&&/^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/i.test(user)&&
    typeof domain==='string'&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)
}

function validInput(data,confirmation){
  if(!data||typeof data!=='object'||Object.keys(data).some(key=>!fields.has(key)&&!(confirmation&&key==='token')&&!(!confirmation&&key==='entryToken')))return false
  // A request UUID is persisted and used as the calendar UID. It must never be the entry credential.
  const entry=confirmation?data.token:data.entryToken
  // The registration number belongs only in an attendee message with a QR attachment.
  if('ticketCode' in data&&(!entry||typeof data.ticketCode!=='string'||!/^JA-[A-F0-9]{6}$/.test(data.ticketCode)))return false
  if((confirmation||'entryToken' in data)&&(!uuid(entry)||!uuid(data.requestId)||entry.toLowerCase()===data.requestId.toLowerCase()))return false
  if((confirmation||'entryToken' in data||'recipient' in data||'consent' in data||'proof' in data)&&(!validRecipient(data.recipient)||data.consent!==true||typeof data.proof!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(data.proof)))return false
  const {requestId,theme,venue}=data
  if(typeof requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId))return false
  for(const [text,max] of [[theme,20],[venue,32]]){
    if(typeof text!=='string'||!text.trim()||text.length>max||
      invalidText.test(text.normalize('NFKC').replace(/[ \p{Zs}()\-]/gu,'')))return false
  }
  calendarSessions(data)
  return true
}

const sealed=value=>typeof value==='string'&&/^[A-Za-z0-9+/]{80,65536}={0,2}$/.test(value)
const configFile=dir=>resolve(dir,'.env.mail.local')
const validCode=code=>typeof code==='string'&&/^[a-zA-Z0-9]{16}$/.test(code)
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
function readConfig(dir){
  const raw=readFileSync(configFile(dir),'utf8').replace(/^\uFEFF/,'')
  const {provider,target,payload,recipient}=JSON.parse(raw)
  if(provider!=='QQ'||!sealed(target)||(payload!==undefined&&!sealed(payload))||
    typeof recipient!=='string'||!/^[a-z0-9._-]{2}\*{3}[a-z0-9._-]{2}@qq\.com$/.test(recipient))throw Error()
  return {provider,target,payload,recipient}
}
function mailStatus({provider,payload,recipient}){
  return {configured:!!payload,provider,recipient}
}
function unchanged(dir,config){
  const current=readConfig(dir)
  return ['target','payload','recipient'].every(k=>current[k]===config[k])
}
function validateOTP(data,issue){
  if(!data||!validRecipient(data.recipient)||!uuid(data.eventId))return false
  if(issue)return data.consent===true&&Object.keys(data).length===3
  return uuid(data.challenge)&&typeof data.code==='string'&&/^[0-9]{6}$/.test(data.code)&&Object.keys(data).length===4
}
const digest=(key,...parts)=>createHmac('sha256',key).update(JSON.stringify(parts)).digest('hex')
const proofDigest=(config,data)=>digest(data.proof,config.target,data.recipient)
function codeMessage(address,recipient,code){
  return {
    from:address,to:recipient,envelope:{from:address,to:[recipient]},
    subject:'江岸放映室 · 活动报名验证码',
    text:['您好，您正在验证本次活动的报名邮箱。','',
      '报名验证码：'+code,'请在 5 分钟内回到「报名与提醒」输入这 6 位数字。','',
      '验证码只用于本次报名邮箱验证。请勿转发，也不要在聊天中提供。','如非本人操作，请忽略这封邮件。'].join('\n')
  }
}

// Each proof permits one confirmation and one reminder. No addresses,
// codes or reversible copies of the proof are written to the grant file.
function grants(dir){
  const path=resolve(dir,'.env.mail-grants.local')
  let entries=[]
  try{entries=JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  entries=entries.filter(r=>r.until>Date.now())
  return {entries,save(){
    writeFileSync(path+'.tmp',JSON.stringify(entries),{mode:0o600})
    renameSync(path+'.tmp',path)
  }}
}

// Use private pipes in both directions. Secrets never enter argv, environment variables or logs.
function dpapi(value,encrypt=false){
  const script='$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Security; '+
    '[Console]::InputEncoding=[Text.UTF8Encoding]::new($false); $bytes=[Console]::In.ReadToEnd(); '+
    (encrypt?
      '$out=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($bytes),$null,"CurrentUser"); [Console]::Write([Convert]::ToBase64String($out))':
      '$out=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($bytes),$null,"CurrentUser"); [Console]::OpenStandardOutput().Write($out,0,$out.Length)')
  return new Promise((ok,fail)=>{
    const exe=resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
    const child=execFile(exe,['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:5000,maxBuffer:65536,encoding:'buffer'},(err,out)=>{
        if(err)return fail(Error())
        ok(out.toString('utf8'))
        out.fill(0)
      })
    child.stdin.on('error',()=>fail(Error()))
    child.stdin.end(value)
  })
}

async function account(config){
  const address=await dpapi(config.target)
  if(!/^[a-z0-9][a-z0-9._-]{3,62}[a-z0-9]@qq\.com$/.test(address)||address.includes('..'))throw Error()
  const [local,domain]=address.split('@')
  if(local.slice(0,2)+'***'+local.slice(-2)+'@'+domain!==config.recipient)throw Error()
  return address
}

async function unlock(config){
  const [address,plain]=await Promise.all([account(config),dpapi(config.payload)])
  const credentials=JSON.parse(plain)
  if(credentials.owner!==address||!validCode(credentials.code))throw Error()
  return {address,settings:{code:credentials.code}}
}
function qqTransport(createTransport,address,{code}){
  return createTransport({
    host:'smtp.qq.com',port:465,secure:true,requireTLS:true,
    tls:{minVersion:'TLSv1.2',rejectUnauthorized:true,servername:'smtp.qq.com'},
    auth:{user:address,pass:code},
    disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false,pool:false,
    dnsTimeout:5000,connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000
  })
}

async function compose(input,from,to,confirmation){
  const {requestId:id,theme,venue,reminderMinutes=30}=input
  const sessions=calendarSessions(input)
  const times=sessions.map(({when,end,minutes},i)=>{
    const localEnd=new Date(end+8*3600000).toISOString().slice(0,16)
    const finish=localEnd.slice(0,10)===when.slice(0,10)?localEnd.slice(11):localEnd.replace('T',' ')
    return (i+1)+'. '+when.replace('T',' ')+' – '+finish+'（'+minutes+' 分钟）'
  })
  const reminder=reminderMinutes===0?'开场时提醒':'提前 '+reminderMinutes+' 分钟提醒'
  const lines=[
    confirmation?'报名成功！请保留此邮件，入场时打开附件 entry-qr.png 出示二维码。':'你好，这是江岸放映室发来的活动提醒。','',
    ...(input.ticketCode?['报名编号：'+input.ticketCode]:[]),
    '活动：'+theme,'地点：'+venue,'日程：共 '+times.length+' 个时段（武汉时间）',...times,'',
    '打开 event.ics 可将全部时段加入日历，每个时段均设置为'+reminder+'。'
  ]
  const attachments=[{filename:'event.ics',contentType:'text/calendar; charset=utf-8',
    content:makeCalendar({id,theme,venue,when:input.when,minutes:input.minutes,extraSessions:input.extraSessions,reminderMinutes})}]
  const entry=confirmation?input.token:input.entryToken
  if(entry){
    if(!confirmation)lines.push('请保留附件 entry-qr.png，入场时向工作人员出示签到二维码。')
    lines.push('二维码是你的个人入场凭证，请妥善保管，不要转发邮件或分享截图。')
    const image=await frontend('qrcode').toBuffer('JA24:'+entry,{
      type:'png',errorCorrectionLevel:'Q',scale:16,margin:4
    })
    attachments.unshift({filename:'entry-qr.png',contentType:'image/png',content:image})
  }
  return {
    from,to,envelope:{from,to:[to]},attachments,
    subject:(confirmation?'报名成功 · ':'活动提醒 · ')+theme,
    text:lines.join('\n')
  }
}

// Persist only UUIDs, timestamps, request category and outcomes. Reserve before sending so a restart cannot replay an uncertain delivery.
function ledger(dir,configure=false){
  const path=resolve(dir,configure?'.env.mail-verifications.local':'.env.mail-requests.local')
  let entries=[]
  try{entries=JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  entries=entries.filter(r=>Date.now()-r.at<86400000)
  return {entries,save(){
    writeFileSync(path+'.tmp',JSON.stringify(entries),{mode:0o600})
    renameSync(path+'.tmp',path)
  }}
}

export function mailPlugin(root,{transport,delay=wait}={}){
  const base=typeof root==='string'?root:fileURLToPath(root)
  const dir=resolve(base,'work/event-mail')
  const load=createRequire(resolve(base,'backend/email24/package.json'))
  const smtp=(address,settings)=>qqTransport(transport??load('nodemailer').createTransport,address,settings)
  let configuring=false,pending=0,tail=Promise.resolve(),credentials
  const challenges=new Map()
  const attempts=[]
  const memoryKey=randomBytes(32)
  // Serialize SMTP transactions, including codes. Only reminders need a cancellation delay.
  async function enqueue(config,signal,submit,instant=false){
    pending++
    const ready=instant?Promise.resolve(true):Promise.resolve().then(()=>delay(5000,undefined,{signal})).then(()=>true,()=>false)
    const previous=tail
    let release
    tail=new Promise(resolve=>{release=resolve})
    try{
      await previous
      if(!await ready)throw Error()
      if(signal.aborted)return
      if(!unchanged(dir,config))throw Error()
      if(!credentials||credentials.payload!==config.payload||credentials.target!==config.target||credentials.recipient!==config.recipient){
        credentials={...config,result:unlock(config)}
      }
      const {address,settings}=await credentials.result
      if(signal.aborted)return
      if(!unchanged(dir,config))throw Error()
      await submit(address,settings)
    }finally{
      if(--pending===0)credentials=undefined
      release()
    }
  }
  function install(server){
    server.middlewares.use('/event-mail',async(req,res)=>{
      function respond(status,data){
        if(res.destroyed||res.writableEnded)return
        res.writeHead(status,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
        res.end(JSON.stringify(data))
      }
      const error=(status,message)=>respond(status,{error:message})
      const accepted=()=>respond(200,{ok:true,status:'accepted'})
      const h=req.headers
      const configure=req.url==='/configure'
      const issue=req.url==='/code'
      const check=req.url==='/verify'
      const confirmation=req.url==='/confirmation'
      if((!configure&&!issue&&!check&&!confirmation&&req.url!=='/')||h.host!=='127.0.0.1:3005'||req.socket.remoteAddress!=='127.0.0.1'||
        h['sec-fetch-site']!=='same-origin'||(h.origin!==undefined&&h.origin!==origin)){
        return error(403,'请从本机活动工作台操作。')
      }
      if(req.method==='GET'&&req.url==='/'){
        try{
          return respond(200,mailStatus(readConfig(dir)))
        }catch{return respond(200,{configured:false,provider:'QQ'})}
      }
      if(req.method!=='POST'||h.origin!==origin||h['x-activity-request']!=='interactive'||
        !/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type']??'')||h['content-encoding']){
        return error(403,'请在工作台手动选择邮件提醒。')
      }
      let input
      try{
        let body=''
        req.setEncoding('utf8')
        for await(const chunk of req.iterator({destroyOnReturn:false})){
          body+=chunk
          if(body.length>(configure?32768:2048+365*64)){req.resume();return error(413,'活动信息过长。')}
        }
        input=JSON.parse(body)
        // Only actual additional sessions receive extra room. Keep the original limit on other bodies.
        const count=Array.isArray(input?.extraSessions)?input.extraSessions.length:0
        if(!configure&&body.length>2048+count*64)return error(413,'活动信息过长。')
        if(configure){
          if(!input||Object.keys(input).length!==1||!validCode(input.code))throw Error()
        }else if(issue||check){
          if(!validateOTP(input,issue))throw Error()
        }else if(!validInput(input,confirmation))throw Error()
      }catch{return error(400,configure?'请填写 16 位 QQ 邮箱授权码。':issue||check?'请检查报名邮箱与验证码。':'请核对活动信息、已验证邮箱和提醒授权。')}
      if(res.destroyed)return
      let config
      try{config=readConfig(dir)}catch{return error(503,'请先在本机预设管理员 QQ 邮箱。')}
      if(configure){
        if(configuring||pending)return error(429,'正在处理邮件请求，请稍候。')
        configuring=true
        let mailer
        try{
          const attempts=ledger(dir,true)
          if(attempts.entries.filter(r=>Date.now()-r.at<600000).length>=3){
            return error(429,'10 分钟内最多验证 3 次，请稍后再试。')
          }
          attempts.entries.push({at:Date.now()})
          attempts.save()
          const address=await account(config)
          if(res.destroyed)return
          mailer=smtp(address,input)
          if(await mailer.verify()!==true)throw Error()
          const payload=await dpapi(JSON.stringify({owner:address,...input}),true)
          if(res.destroyed)return
          if(!sealed(payload)||!unchanged(dir,config))throw Error()
          const file=configFile(dir)
          writeFileSync(file+'.tmp',JSON.stringify({...config,payload}),{mode:0o600})
          renameSync(file+'.tmp',file)
          respond(200,{ok:true,...mailStatus({...config,payload})})
        }catch(e){
          error(502,e?.code==='EAUTH'?'未通过认证，请核对管理员 QQ 邮箱及 SMTP 授权码。':
            '无法连接 QQ 邮箱，请检查网络和 SMTP 服务。原配置未更改。')
        }finally{
          configuring=false
          mailer?.close()
        }
        return
      }
      if(!config.payload)return error(503,'请先验证管理员的 QQ 邮箱授权码。')
      if(configuring)return error(429,'正在验证管理员邮箱，请稍候。')
      if(issue||check){
        const now=Date.now()
        for(const [id,row] of challenges)if(row.expires<=now)challenges.delete(id)
        while(attempts.length&&now-attempts[0].at>=600000)attempts.shift()
        const key=digest(memoryKey,config.target,input.recipient.toLowerCase())
        const binding=digest(memoryKey,config.target,input.eventId,input.recipient)
        if(check){
          const row=challenges.get(input.challenge)
          if(!row||row.binding!==binding)return error(400,'验证码已失效或邮箱不匹配，请重新获取。')
          const candidate=digest(memoryKey,input.challenge,input.code)
          if(!timingSafeEqual(Buffer.from(row.hash,'hex'),Buffer.from(candidate,'hex'))){
            if(++row.failures>=5)challenges.delete(input.challenge)
            return error(400,row.failures>=5?'验证码已失效，请重新获取。':'验证码不正确，请核对邮件。')
          }
          challenges.delete(input.challenge)
          try{
            const proof=randomBytes(32).toString('base64url')
            const file=grants(dir)
            file.entries.push({hash:proofDigest(config,{...input,proof}),until:now+400*86400000})
            file.save()
            return respond(200,{ok:true,proof})
          }catch{return error(503,'无法保存验证结果，请稍后重试。')}
        }
        if(attempts.length>=40||attempts.some(x=>x.key===key&&now-x.at<60000))
          return error(429,'发送过于频繁，同一邮箱请间隔 60 秒再试。')
        attempts.push({key,at:now})
        const challenge=randomUUID()
        const ctl=new AbortController()
        const cancel=()=>ctl.abort()
        res.once('close',cancel)
        try{
          await enqueue(config,ctl.signal,async(address,settings)=>{
            if(res.destroyed)return
            const code=String(randomInt(100000,1000000))
            const mailer=smtp(address,settings)
            try{
              const result=await mailer.sendMail(codeMessage(address,input.recipient,code))
              if(result.accepted?.length!==1||result.accepted[0]!==input.recipient)throw Error()
              for(const [id,row] of challenges)if(row.key===key)challenges.delete(id)
              challenges.set(challenge,{key,binding,expires:Date.now()+300000,failures:0,hash:digest(memoryKey,challenge,code)})
              respond(200,{ok:true,challenge})
            }finally{mailer.close()}
          },true)
        }catch(e){
          if(!ctl.signal.aborted)error(502,e?.code==='EAUTH'?'管理员邮箱授权已失效。':'验证码未确认提交，请稍后检查收件箱。')
        }finally{res.off('close',cancel)}
        return
      }
      try{
        const history=ledger(dir)
        const attendee=!!input.recipient
        const grant=attendee?proofDigest(config,input):undefined
        const sameKind=r=>!!r.confirmation===confirmation
        const previous=history.entries.find(r=>sameKind(r)&&r.id===input.requestId)
        if(previous){
          if(previous.grant!==grant)return error(409,'该邮件请求编号已使用。')
          return previous.accepted?accepted():error(409,'本次邮件已受理或已停止，不会重复提交。')
        }
        const recent=history.entries.filter(r=>sameKind(r)&&Date.now()-r.at<600000&&!!r.attendee===attendee)
        if(recent.length>=(attendee?40:3)){
          return error(429,confirmation?'10 分钟内最多提交 40 封报名确认邮件。':
            attendee?'10 分钟内最多提交 40 封报名提醒。':'10 分钟内最多提交 3 封主办方测试邮件。')
        }
        if(attendee){
          const used=()=>error(409,'这份邮箱验证已用于此类邮件。')
          if(history.entries.some(row=>sameKind(row)&&row.grant===grant))return used()
          const file=grants(dir)
          const index=file.entries.findIndex(item=>item.hash===grant)
          if(index<0)return error(403,'报名邮箱未通过验证，请重新验证。')
          // Older records contain only hash and until. Missing flags mean unused.
          const item=file.entries[index]
          const purpose=confirmation?'confirmed':'reminded'
          if(item[purpose])return used()
          item[purpose]=true
          if(item.confirmed&&item.reminded)file.entries.splice(index,1)
          file.save()
        }
        history.entries.push({id:input.requestId,at:Date.now(),attendee,confirmation,accepted:false,grant})
        history.save()
      }catch{return error(503,'本机提醒记录不可用，本次未发送。')}
      const ctl=new AbortController()
      const cancel=()=>ctl.abort()
      res.once('close',cancel)
      let submitting=false
      try{
        await enqueue(config,ctl.signal,async(address,settings)=>{
          if(res.destroyed)return
          const to=input.recipient??address
          const message=await compose(input,address,to,confirmation)
          if(res.destroyed||ctl.signal.aborted)return
          if(!unchanged(dir,config))throw Error()
          const mailer=smtp(address,settings)
          try{
            submitting=true
            const result=await mailer.sendMail(message)
            if(result.accepted?.length!==1||result.accepted[0]!==to)throw Error()
            // Other reservations may have been written while this message was waiting.
            const history=ledger(dir)
            history.entries.find(r=>r.id===input.requestId&&!!r.confirmation===confirmation).accepted=true
            history.save()
            accepted()
          }finally{mailer.close()}
        },confirmation)
      }catch(e){
        if(!ctl.signal.aborted){
          if(!submitting)return error(503,'无法准备邮件，请检查主办方邮箱与附件配置。本次未发送。')
          error(502,e?.code==='EAUTH'?'QQ 邮箱认证失败，请重新验证授权码。':
            '暂时无法确认邮件是否已提交，请检查管理员发件记录。不会自动重发。')
        }
      }finally{
        ctl.abort()
        res.off('close',cancel)
      }
    })
  }
  return {name:'jiang-an-event-mail',configureServer:install,configurePreviewServer:install}
}
