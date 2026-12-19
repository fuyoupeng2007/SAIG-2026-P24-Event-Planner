import {useEffect, useRef, useState} from 'react'
import {Braces, Clipboard, Download, RefreshCw, X} from 'lucide-react'
import {publicPlan} from './eventCloud'
import {containsContact, type Setup} from './eventPlan'
import './activity-api.css'

const base = 'http://127.0.0.1:3005/api/v1/events'
const endpoint = base + '/assistant'
const question = '请为这场活动想两个适合亲子参与的环节，先不修改流程。'
const sample = {question,activity:{theme:'江岸红砖拓印工坊'}}
const script = [
  "$token = (Get-Content -LiteralPath '.\\work\\event-api\\.env.assistant.local' -Raw).Trim()",
  "$json = @'",
  JSON.stringify(sample, null, 2),
  "'@",
  "$headers = @{ Authorization = \"Bearer $token\" }",
  "$body = [Text.Encoding]::UTF8.GetBytes($json)",
  "$response = Invoke-RestMethod -Method Post -Uri '"+endpoint+"' -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 135",
  "$response.answer",
].join('\n')

type Status = 'loading'|'unreachable'|'busy'|'unconfigured'|'ready'
const statusText: Record<Status,string> = {
  loading:'正在检查本机接口', unreachable:'本机接口未连接', busy:'正在处理其他请求',
  unconfigured:'等待配置令牌', ready:'本机接口已就绪',
}
type Props = {s:Setup,close:()=>void,download:(name:string,data:string,type:string)=>void}

export function ActivityApi({s,close,download}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [state,setState]=useState<Status>('loading')
  const [attempt,refresh]=useState(0)
  const [message,setMessage]=useState('')
  const [isScript,setScript]=useState(false)
  useEffect(()=>{dialog.current?.showModal()},[])
  useEffect(()=>{
    const ctl=new AbortController()
    setState('loading')
    fetch(base+'/health',{signal:ctl.signal,cache:'no-store'}).then(async res=>{
      const info=await res.json()
      if(!ctl.signal.aborted)setState(!res.ok||!info.ok?'unreachable':!info.tokenConfigured?'unconfigured':info.busy?'busy':'ready')
    }).catch(()=>{if(!ctl.signal.aborted)setState('unreachable')})
    return ()=>ctl.abort()
  },[attempt])

  async function copy(value:string,subject:string) {
    try{await navigator.clipboard.writeText(value);setMessage('已复制'+subject)}
    catch{setMessage('浏览器未允许复制，可直接选中文字。')}
  }
  function exportActivity(){
    const data=JSON.stringify({question,activity:publicPlan(s)},null,2)
    if(containsContact(data)){setMessage('请先移除方案中的联系方式和票号。');return}
    download('活动策划请求.json',data,'application/json;charset=utf-8')
    setMessage('已导出本场方案，不含报名、签到和对话记录。')
  }
  return <dialog ref={dialog} className="activity-api" aria-labelledby="api-title" onCancel={close}>
    <div className="api-top"><h2 id="api-title"><Braces size={23}/>策划助手 API</h2>
      <button onClick={close} aria-label="关闭接口说明"><X size={20}/></button>
    </div>
    <div className="api-status">
      <span data-state={state} role="status">{statusText[state]}</span>
      <button onClick={()=>refresh(n=>n+1)} disabled={state==='loading'}><RefreshCw size={14}/>重新检查</button>
    </div>
    <p>本机程序可以提交策划问题，获取回答和修改建议。请求不会直接改动工作台，也不会发布活动。</p>
    <div className="api-endpoint"><b>POST</b><code>{endpoint}</code>
      <button aria-label="复制接口地址" title="复制接口地址" onClick={()=>copy(endpoint,'接口地址')}><Clipboard size={16}/></button>
    </div>
    <div className="api-tabs">
      <button aria-pressed={!isScript} onClick={()=>setScript(false)}>请求示例</button>
      <button aria-pressed={isScript} onClick={()=>setScript(true)}>PowerShell 调用</button>
      <button onClick={()=>copy(isScript?script:JSON.stringify(sample,null,2),isScript?'调用脚本':'请求示例')}><Clipboard size={14}/>复制</button>
    </div>
    <pre tabIndex={0}>{isScript?script:JSON.stringify(sample,null,2)}</pre>
    {isScript?<p>在工程根目录执行。脚本从本机令牌文件读取凭据，发送示例问题时会使用 Codex 订阅额度。</p>:
    <p>使用 <code>Authorization: Bearer &lt;令牌&gt;</code> 和 <code>application/json</code>。需要追问时可传入最近三轮 <code>history</code>。回复包含 <code>answer</code>、<code>changes</code> 和 <code>tasks</code>。</p>}
    <details>
      <summary>查看令牌位置和运行条件</summary>
      <p>在工程根目录运行 <code>node backend/event-api-token.mjs</code> 初始化令牌。文件位于 <code>work/event-api/.env.assistant.local</code>，仅供本机程序读取。请勿把令牌放进网页、对话或截图。</p>
      <p>需要保持本机服务运行、Codex 以 ChatGPT 登录且订阅有可用额度。接口检查不调用模型。请勿提交报名信息。</p>
    </details>
    <div className="api-actions">
      <button className="eprimary" onClick={exportActivity}><Download size={16}/>导出本场请求 JSON</button>
      <a href={base+'/openapi.json'} target="_blank" rel="noreferrer">查看 OpenAPI 文档</a>
    </div>
    {message&&<p className="api-note" role="status">{message}</p>}
  </dialog>
}

