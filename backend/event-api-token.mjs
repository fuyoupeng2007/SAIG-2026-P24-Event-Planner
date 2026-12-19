import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const dir=fileURLToPath(new URL('../work/event-api/',import.meta.url))
const file=join(dir,'.env.assistant.local')
const args=process.argv.slice(2)
if(args.length>1||args.length===1&&args[0]!=='--rotate'){
  throw Error('用法：node backend/event-api-token.mjs [--rotate]')
}

mkdirSync(dir,{recursive:true,mode:0o700})
// Windows ignores Unix permission bits. Remove inherited read access before creating secrets.
if(process.platform==='win32'){
  const options={windowsHide:true,encoding:'utf8',cwd:dir}
  const sid=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],options).match(/S-1-\d+(?:-\d+)+/)?.[0]
  if(!sid)throw Error('无法确认当前账户，未创建令牌。')
  execFileSync('icacls.exe',[dir.slice(0,-1),'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F'],options)
}
writeFileSync(join(dir,'.gitignore'),"*\n")
const token=()=>randomBytes(32).toString('hex')+'\n'
if(args[0]==='--rotate'){
  const next=join(dir,'.env.'+randomBytes(8).toString('hex')+'.local')
  writeFileSync(next,token(),{flag:'wx',mode:0o600})
  renameSync(next,file)
  console.log('令牌已轮换，旧令牌失效。',file)
}else{
  try{
    writeFileSync(file,token(),{flag:'wx',mode:0o600})
    console.log('已创建本机令牌。',file)
  }catch(e){
    if(e.code!=='EEXIST')throw e
    if(!/^[a-f0-9]{64}$/.test(readFileSync(file,'utf8').trim()))throw Error('令牌文件格式异常，请使用 --rotate 重新生成。')
    console.log('已复用现有令牌。',file)
  }
}
