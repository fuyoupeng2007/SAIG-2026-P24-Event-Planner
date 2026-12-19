export async function studioTask<T>(kind:'plan'|'photos'|'recap'|'advice',values:Record<string,unknown>,signal:AbortSignal):Promise<T>{
 const payload=JSON.stringify({kind,...values})
 // A busy response means no worker started. Never retry an accepted job.
 for(let attempt=0;;attempt++){
 const response=await fetch('/event-local',{method:'POST',headers:{'Content-Type':'application/json','X-Activity-Request':'interactive'},body:payload,signal})
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error('请从本机活动工作台打开此功能。')
 const data=await response.json()
 if(response.status===429&&attempt<12){
   await new Promise<void>((resolve,reject)=>{
     const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},1000)
     function abort(){clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))}
     if(signal.aborted)abort()
     else signal.addEventListener('abort',abort,{once:true})
   })
   continue
 }
 if(!response.ok||!data.ok||kind!==data.kind)throw Error(data.error||'本机处理未完成。')
 return data.result
 }
}
