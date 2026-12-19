type Rec = {
  on:(name:string,cb:(m:{result:{text?:string,partial?:string}})=>void)=>void
  acceptWaveform:(audio:AudioBuffer)=>void
  retrieveFinalResult:()=>void
  remove:()=>void
}
type Model = {KaldiRecognizer:new (rate:number)=>Rec}
declare global {interface Window {Vosk?:{createModel:(url:string,level:number)=>Promise<Model>}}}
let ready:Promise<Model>|undefined
function load(){
  if(!ready)ready=new Promise<Model>((resolve,reject)=>{
    const init=()=>window.Vosk?.createModel('/tour/mandarin.tar.gz',-1).then(resolve,reject)
    if(window.Vosk){init();return}
    const js=document.createElement('script')
    js.src='/tour/vosk.js';js.onload=init;js.onerror=reject
    document.head.appendChild(js)
  }).catch(e=>{ready=undefined;throw e})
  return ready
}
export function record(onText:(q:string)=>void,status:(text:string)=>void,done:()=>void){
  const ctx=new AudioContext({sampleRate:16000})
  let stream:MediaStream|undefined, rec:Rec|undefined, node:ScriptProcessorNode|undefined
  let closed=false,partial='',timer=0
  function abort(){
    if(closed)return
    closed=true
    clearTimeout(timer)
    if(node){node.disconnect();node.onaudioprocess=null}
    stream?.getTracks().forEach(t=>t.stop())
    rec?.remove()
    void ctx.close()
    done()
  }
  function finish(q:string){
    if(closed)return
    abort()
    if(q)onText(q.replace(/\s/g,'').replace(/(?:八|巴|把|拔|吧|爸|叭|坝|扒|罢)(?:公|工|宫|功|供|攻|红|洪|宏|共|弓|贡)(?=房子|房屋|公寓|邸)/g,'巴公').replace(/房子有啥/,'房子有什么'))
    else status('没有听清，请靠近麦克风再说一次。')
  }
  status('正在准备本地语音识别…')
  timer=window.setTimeout(()=>{abort();status('准备时间过长，请重试或直接试听。')},25000)
  void (async()=>{
    try{
      await ctx.resume()
      const model=await load()
      if(closed)return
      status('请允许本页使用麦克风')
      const input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}})
      if(closed){input.getTracks().forEach(t=>t.stop());return}
      stream=input
      rec=new model.KaldiRecognizer(ctx.sampleRate)
      rec.on('partialresult',m=>{
        if(!closed&&m.result.partial){partial=m.result.partial;status('正在听 · '+partial.replace(/\s/g,''))}
      })
      rec.on('result',m=>{if(m.result.text)finish(m.result.text)})
      node=ctx.createScriptProcessor(4096,1,1)
      node.onaudioprocess=e=>{if(!closed)rec?.acceptWaveform(e.inputBuffer)}
      ctx.createMediaStreamSource(input).connect(node)
      node.connect(ctx.destination)
      status('正在听，请说出问题，停顿后自动回答。')
      clearTimeout(timer)
      timer=window.setTimeout(()=>{
        rec?.retrieveFinalResult()
        timer=window.setTimeout(()=>finish(partial),700)
      },13000)
    }catch(e){
      if(!closed){abort();status(e instanceof DOMException&&e.name==='NotAllowedError'?'未获麦克风权限，可点「试听问答」或输入文字。':'无法启用麦克风，请检查设备或直接试听。')}
    }
  })()
  return {abort}
}
