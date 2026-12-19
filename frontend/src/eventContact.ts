// One non-exportable key in this browser profile. Only the active ticket holds the ciphertext.
export type SealedValue={iv:number[],bytes:number[]}
export type SealedContact=SealedValue&{mask:string}
const encoder=new TextEncoder()
export function validEmail(value:string){
 if(value.length>254||value.includes('..'))return false
 return /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)
}
async function getKey(create:boolean):Promise<CryptoKey>{
 const candidate=create?await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']):undefined
 return new Promise((resolve,reject)=>{
   const db=indexedDB.open('jiang-an.mail-keys.v1',1)
   db.onupgradeneeded=()=>db.result.createObjectStore('keys')
   db.onerror=db.onblocked=()=>reject(Error('邮件存储不可用'))
   db.onsuccess=()=>{
     const store=db.result.transaction('keys',create?'readwrite':'readonly').objectStore('keys')
     const request=store.get('registration')
     let key:CryptoKey|undefined
     request.onsuccess=()=>{
       key=request.result??candidate
       if(!request.result&&candidate)store.add(candidate,'registration')
     }
     store.transaction.oncomplete=()=>{
       db.result.close()
       if(key)resolve(key)
       else reject(Error('本浏览器缺少报名密钥'))
     }
     store.transaction.onabort=()=>{db.result.close();reject(Error('邮件存储不可用'))}
   }
 })
}
export async function sealValue(value:string,binding:string):Promise<SealedValue>{
 const key=await getKey(true)
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(binding)},key,encoder.encode(value))
 return {iv:Array.from(iv),bytes:Array.from(new Uint8Array(data))}
}
export async function sealContact(email:string,binding:string):Promise<SealedContact>{
 const [alias,domain]=email.split('@')
 return {...await sealValue(email,binding),mask:alias.slice(0,1)+'***'+(alias.length>3?alias.slice(-1):'')+'@'+domain}
}
export async function openValue(value:SealedValue,binding:string){
 const key=await getKey(false)
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(value.iv),additionalData:encoder.encode(binding)},key,new Uint8Array(value.bytes))
 return new TextDecoder().decode(data)
}
export async function openContact(value:SealedContact,binding:string){
 const email=await openValue(value,binding)
 if(!validEmail(email))throw Error('报名邮箱无效')
 return email
}
