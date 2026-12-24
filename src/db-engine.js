import { createCatalog, listing, rank } from './catalog.js'
import { UserError } from './ui.js'
import { safeParse } from './vault.js'

export const path=new URL('.',location.href).pathname
export const names=['projects','documents','albums','photos','stickers','fonts','numbers']
export const stores=[...names,'catalog']
export const emptySizes=() => Object.fromEntries(names.map(name => [name,0]))
export const defaultPolicy={enabled:false,limit:1000000000,threshold:80,warnings:true}
export const policyValid=p => p && typeof p.enabled==='boolean' && typeof p.warnings==='boolean' &&
  Number.isSafeInteger(p.limit) && p.limit>0 && Number.isInteger(p.threshold) && p.threshold>=1 && p.threshold<=95
const encoder=new TextEncoder()
function bytes(v) {
  if (v instanceof Blob) return v.size
  if (v instanceof ArrayBuffer) return v.byteLength
  if (v instanceof Map) return [...v].reduce((n,[k,x]) => n+bytes(k)+bytes(x),0)
  if (v && typeof v==='object') return Object.entries(v).reduce((n,[k,x]) => n+bytes(k)+bytes(x),0)
  return v==null ? 0 : encoder.encode(JSON.stringify(v)).length
}
export const total=s => Object.values(s.sizes).reduce((a,b) => a+b,0)+bytes(s.settings)
export function recordBytes(name,record) {
  if (name==='projects' && record) return bytes({...record,deleted:1000000000000,expires:1000000000000})
  return bytes(record)
}
function legacySettings() {
  const settings={}
  try {
    const key='freestyle:preferences:'+path
    for (const name of ['','tab','size','last','export']) {
      const raw=localStorage.getItem(key+name)
      if (raw!=null) settings[name]=safeParse(raw)
    }
    for (const name of ['sets','recent']) {
      settings[name]=safeParse(localStorage.getItem('freestyle:text-colors:'+path+':'+name)||'[]')
    }
    settings.alignment=localStorage.getItem('freestyle:alignment:'+path)!=='off'
  } catch (e) {
    if (e.name!=='SecurityError') throw new UserError('Couldn’t migrate settings. Original library retained.')
  }
  return settings
}

// Schema changes and the one-time catalog backfill share the native versionchange transaction.
// Existing v3 stores, active generation, policy and revision counters must survive the upgrade.
function upgrade(request,version) {
  const db=request.result,tx=request.transaction
  const meta=version<3?db.createObjectStore('control'):tx.objectStore('control')
  for (const prefix of ['','next-']) {
    for (const name of names) {
      if (db.objectStoreNames.contains(prefix+name)) continue
      const store=db.createObjectStore(prefix+name,{keyPath:'id'})
      if (name==='fonts') store.createIndex('title','title',{unique:true})
    }
    const catalog=createCatalog(db,prefix)
    const fonts=tx.objectStore(prefix+'fonts')
    fonts.openCursor().onsuccess=event => {
      const item=event.target.result
      if (!item) return
      const {id,title}=item.value
      catalog.add({id:'font:'+id,font:1,title:{label:title}})
      item.continue()
    }
    tx.objectStore(prefix+'stickers').openCursor().onsuccess=event => {
      const item=event.target.result
      if (!item) return
      const {id,name,thumb}=item.value
      catalog.add({id:'sticker:'+id,sticker:1,title:{label:name,thumb}})
      item.continue()
    }
    const titles=[]
    const projects=tx.objectStore(prefix+'projects')
    projects.openCursor().onsuccess=event => {
      const cursor=event.target.result
      if (!cursor) {
        for (const row of rank(titles)) catalog.add(row)
        return
      }
      const info=cursor.value
      const row=listing(info,0,{label:info.title})
      if (info.deleted) {
        const read=tx.objectStore(prefix+'documents').get(info.id)
        read.onsuccess=() => {
          row.bytes=recordBytes('projects',info)+recordBytes('documents',read.result)
          catalog.add(row)
        }
      } else titles.push({row,label:info.title})
      cursor.continue()
    }
  }
  if (version>=3) return
  const initial={epoch:crypto.randomUUID(),version:0,prefix:'',sizes:emptySizes(),
    policy:defaultPolicy,settings:legacySettings()}
  let remaining=names.length
  for (const name of names) tx.objectStore(name).openCursor().onsuccess=event => {
    const cursor=event.target.result
    if (cursor) {
      initial.sizes[name]+=recordBytes(name,cursor.value)
      cursor.continue()
    } else if (!--remaining) meta.put(initial,'library')
  }
}
export function openDatabase() {
  return new Promise((resolve,reject) => {
    const request=indexedDB.open('freestyle:'+path,4)
    let blocked=false
    request.onblocked=() => {
      blocked=true
      reject(new UserError('Close other Freestyle windows and reload to update the library.'))
    }
    request.onerror=() => reject(request.error)
    request.onupgradeneeded=event => upgrade(request,event.oldVersion)
    request.onsuccess=() => {
      const db=request.result
      if (blocked) { db.close(); return }
      db.onversionchange=() => db.close()
      resolve(db)
    }
  })
}
export function readStore(db,name,action,snapshot) {
  return new Promise((resolve,reject) => {
    const tx=db.transaction(snapshot?['control',name]:name)
    const active=snapshot && tx.objectStore('control').get('library')
    const request=action(tx.objectStore(name))
    tx.oncomplete=() => {
      if (active && (active.result?.epoch!==snapshot.epoch || active.result?.prefix!==snapshot.prefix)) {
        reject(new UserError('The library changed in another window. Download unsaved edits and reload.'))
      } else resolve(request.result)
    }
    tx.onabort=() => reject(tx.error)
  })
}
export function compare(snapshot,current) {
  if (snapshot.epoch!==current.epoch || snapshot.version!==current.version || snapshot.prefix!==current.prefix) {
    throw new UserError('Library changed during this operation. Reload before trying again.')
  }
}

// Crypto and validation run before this short transaction. Recheck the generation before any write.
export function atomic(db,snapshot,list,run,{cleanup=false}={}) {
  return new Promise((resolve,reject) => {
    const tx=db.transaction([...new Set(['control',...list])],'readwrite')
    const meta=tx.objectStore('control')
    const read=meta.get('library')
    let failure
    read.onsuccess=() => {
      try {
        const current=read.result
        // Caller holds the exclusive restore lock. An ordinary save can change the version,
        // but cleanup must never follow a generation switch or touch its active stores.
        if (!cleanup || current.prefix!==snapshot.prefix || current.epoch!==snapshot.epoch) compare(snapshot,current)
        run(name => tx.objectStore(name),meta)
      } catch (error) { failure=error; tx.abort() }
    }
    tx.oncomplete=() => resolve()
    tx.onabort=() => reject(failure || tx.error || new UserError('Library operation interrupted.'))
  })
}
