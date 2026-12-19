// The worklet only batches mono PCM for the local recognizer. No microphone playback.
class BriefCapture extends AudioWorkletProcessor {
  constructor(){
    super()
    this.samples=new Float32Array(3200)
    this.used=0
    this.done=false
    this.port.onmessage=()=>{
      this.done=true
      if(this.used)this.port.postMessage(this.samples.slice(0,this.used))
      this.port.postMessage(null)
    }
  }
  process(inputs){
    if(this.done)return false
    const audio=inputs[0]?.[0]
    if(!audio)return true
    for(let i=0;i<audio.length;){
      const size=Math.min(audio.length-i,this.samples.length-this.used)
      this.samples.set(audio.subarray(i,i+size),this.used)
      this.used+=size
      i+=size
      if(this.used===this.samples.length){
        this.port.postMessage(this.samples,[this.samples.buffer])
        this.samples=new Float32Array(3200)
        this.used=0
      }
    }
    return true
  }
}
registerProcessor('event-brief-capture',BriefCapture)
