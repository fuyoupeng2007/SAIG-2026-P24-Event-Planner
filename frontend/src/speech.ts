type Recognition = {
  processLocally?:boolean
  lang:string
  onresult:(e:{results:{transcript:string}[][]})=>void
  onerror:()=>void
  onend:()=>void
  start:()=>void
  abort:()=>void
}
type Constructor = new()=>Recognition
const speechWindow = window as Window & {SpeechRecognition?:Constructor,webkitSpeechRecognition?:Constructor}
export function listen(lang:string, set:(value:string)=>void, fail:()=>void, done:()=>void){
  try {
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
    if(!Recognition) throw Error()
    const r = new Recognition()
    if(!('processLocally' in r)) throw Error()
    r.processLocally = true
    if(r.processLocally !== true) throw Error()
    r.lang = lang
    r.onresult = event => set(event.results[0][0].transcript)
    r.onerror = fail
    r.onend = done
    r.start()
    return r
  } catch { fail(); done() }
}
export function readAloud(text:string, lang:string, fail:()=>void) {
  try {
    const synth = window.speechSynthesis
    const voice = synth.getVoices().find(v=>v.localService && v.lang.toLowerCase().startsWith(lang.slice(0,2)))
    if (!voice) throw Error()
    synth.cancel()
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = lang
    speech.voice = voice
    speech.onerror = e => { if(!['canceled','interrupted'].includes(e.error)) fail() }
    synth.speak(speech)
  } catch { fail() }
}
