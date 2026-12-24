import { UserError, report } from './ui.js'
import { names, stores, path, policyValid, emptySizes, recordBytes, total, atomic, readStore,
  compare, openDatabase } from './db-engine.js'
import { askKey, pack, unpack } from './vault.js'
import { enter, exclusive } from './session.js'
import { scan, indexUpdates } from './catalog.js'
import { inspectRecord, inspectSticker, inspectControl, validKey } from './records.js'
export { recordBytes, total, policyValid } from './db-engine.js'

let channel
try { channel=new BroadcastChannel('freestyle:'+path) } catch { channel=null }
const lock='freestyle-restore:'+path
let db,state,key=null
export const status=() => structuredClone(state)
export const encrypted=() => !!state?.salt
const control=() => readStore(db,'control',s => s.get('library'))
const read=(snapshot,name,action) => readStore(db,snapshot.prefix+name,action,snapshot)
const alternate=s => s.prefix?'':'next-'
export const keys=name => read(state,name,s => s.getAllKeys())
const obsolete=() => new UserError('Library replaced in another window. Save a copy of unsaved edits and reload.')
function changed(next,notify=true) {
  if (!notify && state && state.epoch!==next.epoch) throw obsolete()
  if (state && state.epoch===next.epoch && state.version>next.version) return
  state=next
  if (notify) channel?.postMessage('changed')
  window.dispatchEvent(new Event('librarychange'))
}
async function metadata(raw,k=key) {
  if (!!raw.salt!==!!k) throw obsolete()
  const settings=await unpack(k,'settings:'+raw.epoch+':'+raw.version,raw.settings)
  return inspectControl({...raw,settings})
}
async function encodeMeta(next,k) {
  inspectControl(next)
  return {...next,settings:await pack(k,'settings:'+next.epoch+':'+next.version,next.settings)}
}
async function current() {
  const raw=await control()
  if (raw.epoch!==state.epoch) throw obsolete()
  return metadata(raw)
}
if (channel) channel.onmessage=event => {
  if ((encrypted() && !key) || event.origin!==location.origin || event.data!=='changed' || !state) return
  current().then(next => changed(next,false)).catch(report)
}

function clearUnused(snapshot) {
  const list=stores.map(n => alternate(snapshot)+n)
  return atomic(db,snapshot,list,store => { for (const name of list) store(name).clear() },{cleanup:true})
}
export async function connect() {
  await enter()
  db=await openDatabase()
  const raw=await control()
  if (raw.salt && (!(raw.salt instanceof Uint8Array) || raw.salt.length!==16)) {
    throw new UserError('Invalid library encryption settings. The saved library was left in place.')
  }
  if (raw.salt) key=await askKey('Unlock Freestyle',raw.salt,k => metadata(raw,k),false,true)
  changed(await metadata(raw),false)
  if (navigator.locks) await navigator.locks.request(lock,{ifAvailable:true},async held => {
    if (held) await clearUnused(state)
  }).catch(() => console.warn('Temporary library cleanup deferred.'))
}
export async function unchanged(snapshot) { compare(snapshot,await control()) }

async function diskID(name,id,k) {
  if (!k || name!=='numbers') return id
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))
  return [...new Uint8Array(hash)].join('-')
}
async function encode(name,record,k) {
  await inspectRecord(name,record)
  if (!k) return record
  const id=await diskID(name,record.id,k)
  return {id,sealed:await pack(k,name+':'+id,record)}
}
async function decode(name,raw,k) {
  if (!raw) return undefined
  if (raw.sealed && !k) throw obsolete()
  const record=k?await unpack(k,name+':'+raw.id,raw.sealed):raw
  if (raw.id!==await diskID(name,record.id,k)) throw new UserError('Stored record identifier mismatch.')
  await inspectRecord(name,record)
  return record
}
export async function get(name,id,snapshot=state) {
  validKey(name,id)
  const disk=await diskID(name,id,key)
  const raw=await read(snapshot,name,s => s.get(disk))
  return decode(name,raw,key)
}
export async function all(name) {
  const snapshot=state
  const records=await read(snapshot,name,s => s.getAll())
  const result=[]
  for (const record of records) result.push(await decode(name,record,key))
  return result
}
async function assetRow(name,record,k) {
  const kind=name==='fonts'?'font':'sticker'
  const id=kind+':'+record.id
  const data=kind==='font'?{label:record.title}:{label:record.name,thumb:record.thumb}
  return {id,[kind]:1,title:await pack(k,id,data)}
}
export async function stickerDirectory() {
  const rows=await read(state,'catalog',s => s.index('sticker').getAll())
  const result=[]
  for (const row of rows) {
    const id=row.id.slice(8)
    validKey('stickers',id)
    const {label:name,thumb}=await unpack(key,'sticker:'+id,row.title)
    await inspectSticker({id,name,thumb,category:'Mine'})
    result.push({id,name,thumb,category:'Mine'})
  }
  return result
}
export async function fontDirectory() {
  const rows=await read(state,'catalog',s => s.index('font').getAll())
  const result=new Map()
  for (const row of rows) {
    const id=row.id.slice(5)
    validKey('fonts',id)
    const {label}=await unpack(key,'font:'+id,row.title)
    if (typeof label!=='string' || !label.trim() || label.length>256 || result.has(label)) {
      throw new UserError('Invalid font directory.')
    }
    result.set(label,id)
  }
  return result
}
export async function projectPage(sort,page=1) {
  const snapshot=state
  const index=sort==='Name'?'rank':sort==='Recently created'?'created':sort==='Trash'?'deleted':'modified'
  const result=await scan(db,snapshot.prefix,index,page)
  const items=[]
  let unreadable=0
  for (const id of result.ids) {
    try {
      const item=await get('projects',id,snapshot)
      if (item && !!item.deleted===(index==='deleted')) items.push(item)
      else unreadable++
    } catch (error) {
      if (!(error instanceof UserError)) throw error
      unreadable++
    }
  }
  if (unreadable) {
    const raw=await control()
    if (raw.epoch!==snapshot.epoch) throw obsolete()
  }
  return {...result,items,unreadable}
}
export async function trashBytes() {
  return new Promise((resolve,reject) => {
    const tx=db.transaction(state.prefix+'catalog')
    const cursor=tx.objectStore(state.prefix+'catalog').index('deleted').openCursor()
    let n=0
    cursor.onsuccess=() => {
      const c=cursor.result
      if (c) {
        if (!Number.isSafeInteger(c.value.bytes) || c.value.bytes<0) { tx.abort(); return }
        n+=c.value.bytes
        c.continue()
      }
    }
    tx.oncomplete=() => resolve(n)
    tx.onabort=() => reject(tx.error)
  })
}
export async function expired() {
  return (await scan(db,state.prefix,'expires',1,IDBKeyRange.upperBound(Date.now()))).ids
}
export class LimitError extends UserError {
  constructor() {
    super('Storage limit reached. Free space or increase the limit in Storage & Backup, then retry.')
    window.dispatchEvent(new Event('capacityblocked'))
  }
}


let tail=Promise.resolve()
export function serial(work) {
  const result=tail.then(() => navigator.locks ? navigator.locks.request('freestyle-write:'+path,work) : work())
  tail=result.catch(() => undefined)
  return result
}
export function settled() { return tail }

// One logical change, including its byte counters and catalog, commits atomically across all stores.
export function update(work) {
  return serial(async () => {
    const snapshot=await current(),next=structuredClone(snapshot)
    const changes=[],listings=[]
    const fetch=(name,id) => get(name,id,snapshot)
    const queue=(op,name,id,value,old) => changes.push({op,name,id,value,old})
    const result=await work({
      get:fetch,add:(name,v) => queue('add',name,v.id,v),
      put:(name,v,old) => queue('put',name,v.id,v,old),
      remove:(name,old) => queue('delete',name,old.id,null,old)
    },next)
    if (!changes.length && JSON.stringify(next)===JSON.stringify(snapshot)) {
      if (snapshot.version>state.version) changed(snapshot,false)
      return result
    }
    for (const item of changes) {
      const {name,id,value,old}=item
      next.sizes[name]+=recordBytes(name,value)-recordBytes(name,old)
      item.raw=value?await encode(name,value,key):await diskID(name,id,key)
      if (name==='projects') {
        const row=old?await read(snapshot,'catalog',s => s.get(id)):null
        const document=value?.deleted?changes.find(c => c.name==='documents' && c.id===id)?.value:null
        listings.push({id,info:value,old,row,bytes:recordBytes(name,value)+recordBytes('documents',document)})
      }
    }
    const catalog=await indexUpdates(listings,key,() => read(snapshot,'catalog',s => s.getAll()))
    for (const item of changes) if (['fonts','stickers'].includes(item.name)) {
      const kind=item.name==='fonts'?'font':'sticker'
      catalog.set(kind+':'+item.id,item.value?await assetRow(item.name,item.value,key):null)
    }
    const policyBytes=data => {
      const {backupAt,lockAfter,remind,...settings}=data.settings
      return total({...data,settings})
    }
    if (next.policy.enabled && total(next)>next.policy.limit && policyBytes(next)>policyBytes(snapshot)) {
      throw new LimitError()
    }
    next.version++
    const encoded=await encodeMeta(next,key)
    const storeName=name => snapshot.prefix+name
    await atomic(db,snapshot,[storeName('catalog'),...changes.map(c => storeName(c.name))],(store,meta) => {
      for (const {name,op,raw} of changes) store(storeName(name))[op](raw)
      const index=store(storeName('catalog'))
      for (const [id,row] of catalog) if (row) index.put(row); else index.delete(id)
      meta.put(encoded,'library')
    })
    changed(next)
    return result
  })
}
export function savePolicy(policy) {
  if (!policyValid(policy)) throw new UserError('Enter a positive limit and a threshold from 1 to 95%.')
  return update((_,next) => { next.policy=policy })
}
const pendingSettings = new Map()
export function setting(key, fallback) {
  const entry = pendingSettings.get(key)
  return (entry ? entry.value : state?.settings[key]) ?? fallback
}
export function saveSettings(values) {
  const changes = structuredClone(values)
  const previousSets = setting('sets',[])
  const entries = Object.entries(changes).map(([key,value]) => {
    const entry = { value }
    pendingSettings.set(key,entry)
    return [key,entry]
  })
  return update((_,next) => {
    if (Object.hasOwn(changes,'sets') && JSON.stringify(next.settings.sets??[])!==JSON.stringify(previousSets)) {
      throw new UserError('Palettes changed in another tab. Try again.')
    }
    if (entries.every(([k,v]) => JSON.stringify(next.settings[k])===JSON.stringify(v.value))) return
    Object.assign(next.settings,changes)
  }).finally(() => {
    for (const [k,v] of entries) if (pendingSettings.get(k) === v) pendingSettings.delete(k)
  })
}
export function remember(key,value) {
  saveSettings({ [key]:value }).catch(report)
}

// Staged stores stay inaccessible until an atomic pointer switch. A quota error, conflict or
// cancellation leaves the previous generation live. Conversion never changes project identities.
export async function stageLibrary(snapshot,work,target={key,salt:snapshot.salt}) {
  if (!navigator.locks) throw new UserError('This operation requires a browser with Web Locks.')
  await navigator.locks.request(lock,{ifAvailable:true},async held => {
    if (!held) throw new UserError('Another window is restoring data.')
    const prefix=alternate(snapshot)
    const next={prefix,version:0,epoch:crypto.randomUUID(),sizes:emptySizes(),salt:target.salt}
    const projects=[],documents=new Map()
    await clearUnused(snapshot)
    try {
      await work(next,async (name,record) => {
        const raw=await encode(name,record,target.key)
        const bytes=recordBytes(name,record)
        next.sizes[name]+=bytes
        if (name==='documents') documents.set(record.id,{revision:record.revision,bytes})
        if (name==='projects') {
          const {thumb,...info}=record
          projects.push({id:info.id,info,bytes})
        }
        const asset=['fonts','stickers'].includes(name)?await assetRow(name,record,target.key):null
        await atomic(db,snapshot,[prefix+name,prefix+'catalog'],store => {
          store(prefix+name).add(raw)
          if (asset) store(prefix+'catalog').add(asset)
        })
      })
      if (documents.size!==projects.length) throw new UserError('Incomplete project list.')
      for (const item of projects) {
        const document=documents.get(item.id)
        if (document?.revision!==item.info.revision) throw new UserError('Project revision mismatch.')
        item.bytes+=document.bytes
      }
      const catalog=await indexUpdates(projects,target.key,() =>
        target.merge ? read(snapshot,'catalog',s => s.getAll()) : [])
      if (target.merge) {
        await merge(snapshot,next,catalog,target.finish)
        return
      }
      if (next.policy.enabled && total(next)>next.policy.limit && total(next)>total(snapshot)) throw new LimitError()
      const encoded=await encodeMeta(next,target.key)
      await metadata(encoded,target.key)
      const old=stores.map(n => snapshot.prefix+n)
      await atomic(db,snapshot,[prefix+'catalog',...old],(store,meta) => {
        for (const row of catalog.values()) store(prefix+'catalog').add(row)
        meta.put(encoded,'library')
        for (const name of old) store(name).clear()
      })
      key=target.key
      changed(next)
    } catch (error) {
      await clearUnused(snapshot).catch(() => console.warn('Staged records will be cleared at startup.'))
      throw error
    }
  })
}

export async function convertLibrary(target,progress,signal) {
  await settled()
  return exclusive(async () => {
    const snapshot=await current()
    await stageLibrary(snapshot,async (next,put) => {
      next.policy=snapshot.policy
      next.settings=snapshot.settings
      for (const name of names) {
        const ids=await keys(name)
        for (const [i,id] of ids.entries()) {
          signal.throwIfAborted()
          progress(name,i+1,ids.length)
          const item=await decode(name,await read(snapshot,name,s => s.get(id)),key)
          await put(name,item)
        }
      }
      signal.throwIfAborted()
      progress('Finishing')
    },target)
  })
}
export async function verifyKey(candidate) {
  const raw=await control()
  await metadata(raw,candidate)
}
// Wait for pending writes first. A queued save cannot start until resume, and reads fail closed.
export function suspend() {
  let resume
  const gate=new Promise(resolve => { resume=resolve })
  const dropping=tail.then(() => { key=null })
  tail=dropping.then(() => gate)
  return async candidate => {
    await dropping
    key=candidate
    resume()
    current().then(next => changed(next,false)).catch(report)
  }
}

// Append copies in one transaction without holding every project's images in memory.
async function merge(snapshot,staged,catalog,finish) {
  const next=structuredClone(snapshot)
  for (const name of names) next.sizes[name]+=staged.sizes[name]
  if (next.policy.enabled && total(next)>next.policy.limit) throw new LimitError()
  next.version++
  const raw=await encodeMeta(next,key)
  const list=['projects','documents','fonts','catalog']
  finish()
  await atomic(db,snapshot,list.flatMap(n => [snapshot.prefix+n,staged.prefix+n]),(store,meta) => {
    for (const row of catalog.values()) store(snapshot.prefix+'catalog').put(row)
    for (const name of list) {
      const target=store(snapshot.prefix+name)
      const cursor=store(staged.prefix+name).openCursor()
      cursor.onsuccess=() => {
        const c=cursor.result
        if (!c) return
        target.add(c.value)
        c.delete()
        c.continue()
      }
    }
    meta.put(raw,'library')
  })
  changed(next)
}
export async function appendCopies(work,finish) {
  await settled()
  const snapshot=await current()
  await stageLibrary(snapshot,(_,put) => work(put),{merge:true,key,finish})
}
