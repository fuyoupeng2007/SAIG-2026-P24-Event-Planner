import {useEffect,useRef,useState} from 'react'
import {AudioLines,Check,Mic,Upload,X} from 'lucide-react'
import './voice-brief.css'

type Model=Awaited<ReturnType<NonNullable<Window['Vosk']>['createModel']>>
type Rec=InstanceType<Model['KaldiRecognizer']>
type Phase='idle'|'preparing'|'recording'|'finishing'|'importing'
type Props={onText:(text:string)=>void,disabled:boolean,followUp?:boolean}
const rate=16000
let loading:Promise<Model>|undefined
function localModel(){
  if(!loading)loading=new Promise<Model>((resolve,reject)=>{
    function start(){
      if(!window.Vosk){reject();return}
      window.Vosk.createModel('/tour/mandarin.tar.gz',-1).then(resolve,reject)
    }
    if(window.Vosk){start();return}
    const script=document.createElement('script')
    script.src='/tour/vosk.js'
    script.onload=start
    script.onerror=reject
    document.head.appendChild(script)
  }).catch(e=>{loading=undefined;throw e})
  return loading
}

export function VoiceBrief({onText,disabled,followUp=false}:Props){
  const [phase,setPhase]=useState<Phase>('idle')
  const [draft,show]=useState('')
  const [problem,warn]=useState('')
  const [ready,setReady]=useState(false)
  const fileInput=useRef<HTMLInputElement>(null)
  const active=useRef<{stop:()=>void,cancel:()=>void}|null>(null)
  const submit=useRef(onText)
  useEffect(()=>{submit.current=onText},[onText])
  useEffect(()=>{if(disabled)active.current?.cancel()},[disabled])
  useEffect(()=>()=>active.current?.cancel(),[])

  function begin(file?:File){
    if(active.current||disabled)return
    warn('');show('');setReady(false)
    setPhase(file?'importing':'preparing')
    let ctx:AudioContext|undefined,stream:MediaStream|undefined,node:AudioWorkletNode|undefined
    let rec:Rec|undefined,closed=false,end=false,flushing=false,inFlight=false
    let watchdog=0
    const chunks:Float32Array[]=[]
    const phrases:string[]=[]
    function releaseMic(){
      if(node){node.port.close();node.disconnect();node=undefined}
      stream?.getTracks().forEach(t=>t.stop())
      stream=undefined
      if(ctx){void ctx.close();ctx=undefined}
    }
    function cancel(){
      if(closed)return
      closed=true
      clearTimeout(watchdog)
      releaseMic()
      chunks.length=0
      rec?.remove()
      active.current=null
      setPhase('idle');show('')
    }
    function fail(message:string){
      if(closed)return
      cancel();warn(message)
    }
    function timeout(){
      clearTimeout(watchdog)
      watchdog=window.setTimeout(()=>fail('本机识别等待过久，请重试或直接输入文字。'),60000)
    }

    // One result or partial result acknowledges each PCM block in the bundled Vosk worker.
    // Queue the final flush only after the last block, including the worklet's trailing samples.
    function pump(){
      if(!rec||closed||inFlight||flushing)return
      const chunk=chunks.shift()
      if(!chunk&&!end){clearTimeout(watchdog);return}
      timeout()
      if(!chunk){flushing=true;rec.retrieveFinalResult();return}
      inFlight=true
      const audio=new AudioBuffer({length:chunk.length,sampleRate:rate,numberOfChannels:1})
      audio.getChannelData(0).set(chunk)
      rec.acceptWaveform(audio)
    }
    function result(text:string,final:boolean){
      if(closed)return
      const words=text.replace(/\s+/g,'').trim()
      if(final&&words)phrases.push(words)
      if(flushing&&final){
        const complete=phrases.join('，')
        if(!complete){fail('没有听清内容。请靠近麦克风说话，或换一段清晰的中文录音。');return}
        cancel()
        submit.current(complete)
        return
      }
      show((final||!words?phrases:[...phrases,words]).join('，'))
      inFlight=false
      pump()
    }
    function stop(){
      if(closed||!node||end)return
      setPhase('finishing')
      timeout()
      node.port.postMessage('stop')
    }
    active.current={stop,cancel}
    timeout()
    void localModel().then(model=>{
      if(closed)return
      rec=new model.KaldiRecognizer(rate)
      rec.on('partialresult',m=>result(m.result.partial??'',false))
      rec.on('result',m=>result(m.result.text??'',true))
      rec.on('error',()=>fail('本机中文识别中断，请重试。'))
      setReady(true)
      pump()
    }).catch(()=>fail('中文语音模型加载失败，请确认本机工作台运行正常后重试。'))

    async function microphone(){
      if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode){
        fail('此浏览器无法录音，请在本机 Chrome 中打开工作台，或导入录音。');return
      }
      try{
        ctx=new AudioContext({sampleRate:rate})
        await ctx.resume()
        if(closed)return
        await ctx.audioWorklet.addModule('/event-voice/capture.js')
        if(closed)return
        const input=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
        if(closed){input.getTracks().forEach(t=>t.stop());return}
        stream=input
        const capture=new AudioWorkletNode(ctx,'event-brief-capture',{channelCount:1,channelCountMode:'explicit'})
        node=capture
        capture.port.onmessage=({data})=>{
          if(closed)return
          if(data===null){end=true;releaseMic()}
          else chunks.push(data)
          pump()
        }
        capture.onprocessorerror=()=>fail('录音中断，请重试或导入录音。')
        input.getAudioTracks()[0].onended=()=>fail('麦克风已断开，请检查后重新录音。')
        ctx.createMediaStreamSource(input).connect(capture)
        capture.connect(ctx.destination)
        setPhase('recording')
      }catch(e){
        fail(e instanceof DOMException&&e.name==='NotAllowedError'?
          '麦克风未获授权。请在地址栏的「网站设置」中允许使用麦克风，或导入录音。':
          '无法打开麦克风，请检查设备和系统权限，或导入录音。')
      }
    }
    async function decode(file:File){
      try{
        const audio=await new OfflineAudioContext(1,1,rate).decodeAudioData(await file.arrayBuffer())
        if(closed)return
        const mono=audio.getChannelData(0)
        if(audio.numberOfChannels>1){
          for(let i=1;i<audio.numberOfChannels;i++){
            const channel=audio.getChannelData(i)
            for(let j=0;j<mono.length;j++)mono[j]+=channel[j]
          }
          for(let j=0;j<mono.length;j++)mono[j]/=audio.numberOfChannels
        }
        for(let i=0;i<mono.length;i+=8000)chunks.push(mono.subarray(i,i+8000))
        end=true
        pump()
      }catch{fail('无法读取这段录音，请选择浏览器支持的音频，例如 WAV 或 MP3。')}
    }
    if(file)void decode(file)
    else void microphone()
  }

  const status=phase==='preparing'?'请允许本页使用麦克风。':
    phase==='recording'?(ready?'正在听，可以停顿。说完后点「说完了」。':'正在录音，正在加载本机中文模型。'):
    phase==='finishing'?'正在整理最后一段…':
    phase==='importing'?(ready?'正在本机转写录音…':'正在准备本机中文识别…'):
    '本机转写，录音不上传。完成后将文字交给策划助手。'
  return <div className={followUp?'voice-brief voice-follow':'voice-brief'} data-phase={phase}>
    <div className="voice-actions">
      {phase==='idle'?<>
        <button type="button" className="voice-start" onClick={()=>begin()} disabled={disabled}><Mic size={18}/>{followUp?'语音追问':'语音输入'}</button>
        {!followUp&&<button type="button" className="voice-import" onClick={()=>fileInput.current?.click()} disabled={disabled}><Upload size={16}/>导入录音</button>}
      </>:<>
        {phase==='recording'&&<button type="button" className="voice-stop" onClick={()=>active.current?.stop()}><Check size={18}/>说完了</button>}
        <button type="button" className="voice-cancel" onClick={()=>active.current?.cancel()}><X size={16}/>取消</button>
      </>}
      <input type="file" accept="audio/*,.m4a,.wav,.mp3,.webm" hidden aria-label={followUp?'追问录音文件':'本地录音文件'} ref={fileInput} disabled={disabled||phase!=='idle'}
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)begin(file)}}/>
    </div>
    {problem?<div role="alert">{problem}</div>:(!followUp||phase!=='idle')&&<div role="status">{phase!=='idle'&&<AudioLines size={15}/>}{status}</div>}
    {draft&&<div className="voice-draft">{draft}</div>}
  </div>
}
