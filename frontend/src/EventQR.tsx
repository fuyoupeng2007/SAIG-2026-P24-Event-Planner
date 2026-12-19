import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Camera,Check,Copy,Download,QrCode,ScanLine,Upload,X} from 'lucide-react'
import './event-qr.css'

const tag='JA24:'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type ScannerProps={
  lookup:(token:string)=>{code:string,arrived:boolean}|undefined
  checkIn:(code:string)=>void
}

function QRDialog({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{dialog.current?.showModal()},[])
  return <dialog ref={dialog} className="event-qr" aria-label={title} onClose={close}>
    <div className="qr-heading">
      <h2>{title}</h2>
      <button type="button" aria-label="关闭" onClick={()=>dialog.current?.close()}><X size={20}/></button>
    </div>
    {children}
  </dialog>
}

export function TicketQR({token}:{token:string}){
  const [open,setOpen]=useState(false)
  return <>
    <button type="button" onClick={()=>setOpen(true)}><QrCode size={15}/>报名二维码</button>
    {open&&<TicketImage key={token} token={token} close={()=>setOpen(false)}/>}
  </>
}

function useTicketImage(token:string){
  const [png,setPng]=useState('')
  const [failed,fail]=useState(false)
  const text=uuid.test(token)?tag+token:''
  useEffect(()=>{
    if(!text)return
    let active=true
    import('qrcode').then(qr=>qr.default.toDataURL(text,{margin:4,scale:16,errorCorrectionLevel:'Q'}))
      .then(url=>{if(active)setPng(url)})
      .catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[text])
  return {text,png,failed}
}

export function ReceiptQR({token}:{token:string}){
  const {png,failed,text}=useTicketImage(token)
  if(!text||failed)return <span>请在票夹中查看入场凭证。</span>
  return png?<a className="reg-qr-link" href={png} download="报名二维码.png" aria-label="保存签到二维码">
    <img className="reg-success-qr" src={png} alt="签到二维码"/>保存二维码
  </a>:<span role="status">正在生成签到二维码…</span>
}

function TicketImage({token,close}:{token:string,close:()=>void}){
  const [message,notify]=useState('')
  const field=useRef<HTMLInputElement>(null)
  const {text,png,failed}=useTicketImage(token)

  async function copy(){
    try{await navigator.clipboard.writeText(text);notify('已复制核验串。')}
    catch{field.current?.select();notify('请复制上方已选中的核验串。')}
  }

  return <QRDialog title="报名二维码" close={close}>
    {!text?<p role="alert">此票没有有效的核验串，请在票夹核对票号。</p>:<>
      <p>到场时向工作人员出示。持码人可凭此签到，请勿公开分享。</p>
      {png?<img className="qr-ticket-image" src={png} alt="报名签到二维码"/>:
        failed?<p role="alert">二维码生成失败，可复制核验串签到。</p>:!message&&<p role="status">正在生成二维码…</p>}
      <label>核验串<input ref={field} readOnly value={text} onFocus={e=>e.currentTarget.select()}/></label>
      <div className="qr-actions">
        {png&&<a className="qr-primary" href={png} download="报名二维码.png"><Download size={16}/>下载二维码</a>}
        <button type="button" onClick={copy}><Copy size={16}/>复制核验串</button>
      </div>
      <p role="status">{message||'码内仅有随机核验串，无邮箱、票号或活动信息。'}</p>
    </>}
  </QRDialog>
}

export function CheckinScanner(props:ScannerProps){
  const [open,setOpen]=useState(false)
  return <>
    <button type="button" className="qr-open" onClick={()=>setOpen(true)}><ScanLine size={17}/>扫码核验</button>
    {open&&<Scanner {...props} close={()=>setOpen(false)}/>}
  </>
}

type Decoder=typeof import('jsqr')['default']
function decode(reader:Decoder,canvas:HTMLCanvasElement,source:ImageBitmap|HTMLVideoElement,width:number,height:number,limit:number){
  const scale=Math.min(1,limit/Math.max(width,height))
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  ctx.drawImage(source,0,0,w,h)
  const pixels=ctx.getImageData(0,0,w,h)
  return reader(pixels.data,w,h,{inversionAttempts:'dontInvert'})?.data
}

function Scanner({lookup,checkIn,close}:ScannerProps&{close:()=>void}){
  const [text,setText]=useState('')
  const [token,setToken]=useState('')
  const [confirmed,mark]=useState(false)
  const [notice,notify]=useState('')
  const [camera,setCamera]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const video=useRef<HTMLVideoElement>(null)
  const stream=useRef<MediaStream|null>(null)
  const timer=useRef<number|undefined>(undefined)
  const generation=useRef(0)
  const ticket=token?lookup(token):undefined

  // Ignore late file decodes and permission responses after switching sources.
  function release(){
    generation.current++
    window.clearTimeout(timer.current)
    stream.current?.getTracks().forEach(t=>t.stop())
    stream.current=null
    if(video.current)video.current.srcObject=null
  }
  function stop(){
    release()
    setCamera(false)
    notify('')
  }
  useEffect(()=>{
    const pause=()=>{if(document.hidden)stop()}
    document.addEventListener('visibilitychange',pause)
    return ()=>{document.removeEventListener('visibilitychange',pause);release()}
  },[])

  function reset(){
    stop();mark(false);setToken('');setText('')
    return generation.current
  }
  function inspect(raw:string){
    reset()
    const value=raw.trim()
    const id=value.slice(tag.length)
    if(!value.startsWith(tag)||!uuid.test(id)){
      notify('核验串无效，请使用报名二维码或完整核验串。')
      return
    }
    setToken(id)
  }
  function confirm(){
    const current=lookup(token)
    if(confirmed||!current||current.arrived||current.code!==ticket?.code)return
    mark(true)
    checkIn(current.code)
  }

  async function readImage(image:File){
    const id=reset()
    if(!['image/jpeg','image/png','image/webp'].includes(image.type)||image.size>10*1024*1024){
      notify('请选择不超过 10 MB 的 PNG、JPG 或 WebP 图片。')
      return
    }
    notify('正在本机识别…')
    try{
      const {default:reader}=await import('jsqr')
      if(id!==generation.current)return
      const bitmap=await createImageBitmap(image)
      try{
        if(id!==generation.current)return
        const value=decode(reader,document.createElement('canvas'),bitmap,bitmap.width,bitmap.height,1440)
        if(value)inspect(value)
        else notify('未识别到二维码，请使用清晰的原图。')
      }finally{bitmap.close()}
    }catch{if(id===generation.current)notify('图片无法读取，请换一张或粘贴核验串。')}
  }

  async function startCamera(){
    const id=reset()
    setCamera(true)
    notify('请允许摄像头访问，再将二维码置于画面中。')
    function fail(){
      if(id!==generation.current)return
      stop()
      notify('无法使用摄像头，请检查权限或上传二维码图片。')
    }
    try{
      const {default:reader}=await import('jsqr')
      if(id!==generation.current)return
      const source=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}})
      const player=video.current
      if(id!==generation.current||!player){
        source.getTracks().forEach(t=>t.stop())
        return
      }
      stream.current=source
      source.getVideoTracks()[0]?.addEventListener('ended',fail,{once:true})
      player.srcObject=source
      await player.play()
      if(id!==generation.current)return
      notify('请让二维码完整入镜，识别后会自动关闭摄像头。')
      const canvas=document.createElement('canvas')
      const scan=()=>{
        if(id!==generation.current)return
        try{
          if(player.readyState>=2&&player.videoWidth&&player.videoHeight){
            const value=decode(reader,canvas,player,player.videoWidth,player.videoHeight,720)
            if(value){inspect(value);return}
          }
          timer.current=window.setTimeout(scan,250)
        }catch{fail()}
      }
      scan()
    }catch{fail()}
  }

  return <QRDialog title="扫码核验" close={close}>
    <p>摄像头和图片仅在本机识别。请核对本场票号后再签到。</p>
    <div className="qr-actions">
      <button type="button" className="qr-primary" onClick={camera?stop:startCamera}>
        <Camera size={16}/>{camera?'关闭摄像头':'开启摄像头'}
      </button>
      <button type="button" onClick={()=>{reset();file.current?.click()}}><Upload size={16}/>上传二维码图片</button>
      <input ref={file} hidden type="file" aria-label="二维码图片" accept="image/png,image/jpeg,image/webp"
        onChange={e=>{
          const selected=e.target.files?.[0]
          e.target.value=''
          if(selected)void readImage(selected)
        }}/>
    </div>
    <video ref={video} hidden={!camera} muted playsInline aria-label="摄像头预览"/>
    <form onSubmit={e=>{e.preventDefault();inspect(text)}}>
      <label>粘贴核验串<input value={text} autoComplete="off" maxLength={128} spellCheck={false}
        placeholder="JA24:…" onChange={e=>{const value=e.target.value;reset();setText(value)}}/></label>
      <button type="submit" disabled={!text.trim()}>核验</button>
    </form>
    {notice&&<p role="status">{notice}</p>}
    {token&&<div className="qr-result" role="status" data-valid={!!ticket}>
      {!ticket?'本场没有这张票，请检查活动是否正确或报名是否已取消。':<>
        <b>票号 {ticket.code}</b>
        {ticket.arrived?<p>{confirmed?'签到成功。':'此票已签到，无需重复操作。'}</p>:
          <button type="button" className="qr-primary" disabled={confirmed} onClick={confirm}><Check size={16}/>确认签到</button>}
      </>}
    </div>}
  </QRDialog>
}
