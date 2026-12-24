// The project index excludes thumbnails and artwork. Sticker previews have their own rows. Only active rows have gallery sort keys.
import { pack, unpack } from './vault.js'
import { UserError } from './ui.js'

export function listing(info,bytes,title) {
  const {id,deleted,expires,created,modified}=info
  return deleted ? {id,deleted,expires,bytes} : {id,created:created??modified,modified,title}
}
export function createCatalog(database,prefix) {
  const store=database.createObjectStore(prefix+'catalog',{keyPath:'id'})
  for (const name of ['modified','created','rank','expires','deleted','font','sticker']) store.createIndex(name,name)
  return store
}
export function rank(rows) {
  rows.sort((a,b) => a.label.localeCompare(b.label) || a.row.id.localeCompare(b.row.id))
  const changed=[]
  rows.forEach(({row},i) => {
    if (row.rank!==i) { row.rank=i; changed.push(row) }
  })
  return changed
}

// Keep localized order in a separate index so encrypted names and large images stay out of keys.
// Rebuild only for membership/name changes, never when opening a page or autosaving a layer.
export async function indexUpdates(records,key,previous) {
  const changes=new Map()
  let additions=false
  for (const {info,bytes,old,row,id} of records) {
    if (!info) { changes.set(id,null); continue }
    if (info.deleted) changes.set(id,listing(info,bytes))
    else if (old && !old.deleted && old.title===info.title && row && Number.isSafeInteger(row.rank)) {
      changes.set(id,{...listing(info,bytes,row.title),rank:row.rank})
    } else {
      additions=true
      changes.set(id,listing(info,bytes,await pack(key,'title:'+id,{label:info.title})))
    }
  }
  if (additions) {
    const rows=[]
    for (const row of [...await previous(),...changes.values()]) {
      if (!row || row.font || row.sticker || row.deleted || (changes.has(row.id) && changes.get(row.id)!==row)) continue
      const {label}=await unpack(key,'title:'+row.id,row.title)
      if (typeof label!=='string' || label.length>400) throw new UserError('Invalid project title index.')
      rows.push({row,label})
    }
    for (const row of rank(rows)) changes.set(row.id,row)
  }
  return changes
}

export function scan(db,prefix,index,page,range) {
  const limit=20
  return new Promise((resolve,reject) => {
    const tx=db.transaction(prefix+'catalog')
    const source=tx.objectStore(prefix+'catalog').index(index)
    const count=source.count(range)
    const ids=[]
    let current,pages
    tx.onabort=() => reject(tx.error)
    tx.oncomplete=() => resolve({ids,page:current,pages})
    count.onsuccess=() => {
      pages=Math.max(1,Math.ceil(count.result/limit))
      current=Math.max(1,Math.min(pages,page))
      const cursor=source.openKeyCursor(range,index==='rank'?'next':'prev')
      let skip=(current-1)*limit
      cursor.onsuccess=() => {
        const row=cursor.result
        if (!row) return
        if (skip) { const n=skip; skip=0; row.advance(n); return }
        ids.push(row.primaryKey)
        if (ids.length<limit) row.continue()
      }
    }
  })
}
