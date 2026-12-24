import { button, el, input, modal, note, UserError } from './ui.js'

const encoder = new TextEncoder()
const random = length => crypto.getRandomValues(new Uint8Array(length))
const failure = () => new UserError('Wrong password or damaged encrypted data. No data was replaced.')

export function safeParse(text) {
  return JSON.parse(text,(key,value) => {
    if (['__proto__','constructor','prototype'].includes(key)) throw new UserError('Unsupported data property.')
    return value
  })
}
export function newSalt() { return random(16) }
export async function derive(password,salt) {
  if (!(salt instanceof Uint8Array) || salt.length!==16) throw failure()
  const secret=encoder.encode(password)
  try {
    const base=await crypto.subtle.importKey('raw',secret,'PBKDF2',false,['deriveKey'])
    return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
      base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  } finally { secret.fill(0) }
}

// Authenticate both the payload and its intended position. Keys never leave the current session.
export async function seal(key,bytes,context) {
  const iv=random(12)
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(context)},key,bytes)
  return new Blob([iv,data])
}
export async function unseal(key,blob,context) {
  try {
    const bytes=new Uint8Array(await blob.arrayBuffer())
    return await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),
      additionalData:encoder.encode(context)},key,bytes.subarray(12))
  } catch { throw failure() }
}
export async function pack(key,context,value) {
  if (!key) return value
  const {blobs,blob,thumb,cover,bytes,...metadata}=value
  const fields=[]
  for (const [name,data] of Object.entries({blob,thumb,cover,bytes})) if (data) fields.push([name,data])
  for (const [id,data] of blobs??[]) fields.push(['asset:'+id,data])
  const header={metadata,map:!!blobs,parts:fields.map(([name,data]) => [name,data.type??'',data.size??data.byteLength])}
  const json=encoder.encode(JSON.stringify(header))
  const prefix=new DataView(new ArrayBuffer(4))
  prefix.setUint32(0,json.length)
  const source=new Blob([prefix,json,...fields.map(([,data]) => data)])
  if (source.size>512*1024*1024) throw new UserError('This record exceeds the encrypted size limit.')
  safeParse(new TextDecoder().decode(json))
  const chunks=[]
  for (let i=0;i<source.size;i+=block) {
    const data=await source.slice(i,i+block).arrayBuffer()
    chunks.push(await seal(key,data,context+':'+i+':'+source.size))
  }
  return {size:source.size,chunks}
}
const block=4*1024*1024
export async function unpack(key,context,value) {
  if (!key) return value
  const {size,chunks}=value
  if (!Number.isSafeInteger(size) || size<4 || size>512*1024*1024 ||
      !Array.isArray(chunks) || chunks.length!==Math.ceil(size/block)) throw failure()
  const decoded=[]
  for (const [n,data] of chunks.entries()) {
    if (!(data instanceof Blob) || data.size!==Math.min(size-n*block,block)+28) throw failure()
    decoded.push(await unseal(key,data,context+':'+n*block+':'+size))
  }
  const source=new Blob(decoded)
  const length=new DataView(decoded[0]).getUint32(0)
  let offset=4+length
  const {metadata,map,parts}=safeParse(await source.slice(4,offset).text())
  if (map) metadata.blobs=new Map()
  for (const [name,type,n] of parts) {
    const data=source.slice(offset,offset+n,type)
    if (name.startsWith('asset:')) metadata.blobs.set(name.slice(6),data)
    else if (name==='bytes') metadata.bytes=await data.arrayBuffer()
    else metadata[name]=data
    offset+=n
  }
  if (offset!==source.size) throw failure()
  return metadata
}

export function askKey(title,salt,verify,creating=false,required=false) {
  return new Promise((resolve,reject) => {
    if (!globalThis.crypto?.subtle) {
      reject(new UserError('Encryption requires Web Crypto over HTTPS.'))
      return
    }
    const m=modal(title,required)
    m.dialog.classList.add('settings')
    const field=input('Password','','password')
    const confirm=input('Repeat password','','password')
    field.autocomplete=creating?'new-password':'current-password'
    confirm.autocomplete='new-password'
    field.maxLength=confirm.maxLength=512
    const message=note('')
    message.setAttribute('role','alert')
    m.body.append(el('label','stack','Password',field))
    if (creating) m.body.append(el('label','stack','Repeat password',confirm),
      note('Use at least 12 characters. A forgotten password cannot be recovered. Keep a separate backup.'))
    m.body.append(message)
    const ok=button(creating?'Continue':'Unlock',async () => {
      if (!field.value || (creating && (field.value.length<12 || field.value!==confirm.value))) {
        message.textContent='Check the password length and make sure both entries match.'
        return
      }
      ok.disabled=true
      try {
        const key=await derive(field.value,salt)
        if (verify) await verify(key)
        if (m.dialog.open) { resolve(key); m.close() }
      } catch (error) {
        message.textContent='Couldn’t unlock. Check your password and the encrypted data.'
      } finally { field.value=confirm.value=''; ok.disabled=false }
    },'primary')
    if (required) {
      m.dialog.classList.add('unlock')
      m.head.lastChild.remove()
      m.dialog.oncancel=event => event.preventDefault()
    }
    m.dialog.addEventListener('close',() => {
      field.value=confirm.value=''
      reject(new DOMException('Canceled','AbortError'))
    },{once:true})
    m.foot.append(ok)
    for (const f of [field,confirm]) f.onkeydown=event => {
      if (event.key==='Enter' && !event.isComposing) ok.click()
    }
    field.focus()
  })
}
