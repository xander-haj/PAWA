import { assetsOf, budget, id, validate } from './model.js'
import { copy, encode } from './pixels.js'
import { UserError } from './ui.js'

import { all, get, keys, fontDirectory, expired, update } from './library-db.js'
import { bitmap } from './file-checks.js'
export { connect, all, get } from './library-db.js'

export function add(name,value) {
  return update(async tx => {
    if (name==='fonts' && (await fontDirectory()).has(value.title)) {
      throw new UserError('This font name is already in use.')
    }
    tx.add(name,value)
  })
}
export function appendPhotos(key,batch) {
  return update(async tx => {
    const album=await tx.get('albums',key)
    if (!album) throw new UserError('This collection is unavailable.')
    for (const photo of batch) tx.add('photos',photo)
    const next={...album,photos:batch.map(p => p.id).concat(album.photos),cover:batch[0].thumb,
      created:album.created??album.modified,modified:Date.now()}
    tx.put('albums',next,album)
    return next
  })
}
async function previous(tx,info) {
  const project=await tx.get('projects',info.id)
  const document=await tx.get('documents',info.id)
  if (project?.revision!==info.revision || document?.revision!==info.revision) {
    throw new UserError('This project changed in another tab. Download your work before reloading.')
  }
  return {project,document}
}
function erase(tx,project,document) {
  tx.remove('projects',project)
  tx.remove('documents',document)
}
export function publish(info,snapshot) {
  return update(async tx => {
    const {project,document}=await previous(tx,info)
    if (!snapshot) return erase(tx,project,document)
    const {doc,blobs,thumb}=snapshot
    const revision=id()
    tx.put('documents',{id:info.id,version:1,revision,doc:{...doc,selection:null},blobs},document)
    tx.put('projects',{id:info.id,title:info.title,w:doc.w,h:doc.h,revision,thumb,
      created:project?.created??project?.modified??Date.now(),modified:Date.now()},project)
    return revision
  })
}

// Shared bitmaps count once. Each history entry also owns an independent layer/effect tree.
const metadataSizes=new WeakMap()
function metadataSize(doc) {
  if (!metadataSizes.has(doc)) metadataSizes.set(doc,JSON.stringify(doc).length*2)
  return metadataSizes.get(doc)
}
export class Assets {
  images = new Map()
  blobs = new Map()

  put(image, key = id(), blob) {
    this.images.set(key, image)
    if (blob) this.blobs.set(key, blob)
    return key
  }
  image(key) {
    const image = this.images.get(key)
    if (!image) throw new UserError('An image used by this project is unavailable.')
    return image
  }
  discardExcept(states) {
    const keep = new Set()
    for (const state of states) for (const key of assetsOf(state)) keep.add(key)
    for (const key of this.images.keys()) {
      if (!keep.has(key)) {
        this.images.get(key)?.close?.()
        this.images.delete(key)
        this.blobs.delete(key)
      }
    }
  }
  retain(states) {
    const keep = new Set()
    let bytes = 0, count = 0, metadata=0
    for (const state of states) {
      metadata+=metadataSize(state)
      if (count && metadata>32*1024*1024) break
      const extra = [...assetsOf(state)].filter(key => !keep.has(key))
      for (const key of extra) {
        const img = this.image(key)
        bytes += img.width * img.height * 4
      }
      if (bytes > budget) break
      for (const key of extra) keep.add(key)
      count++
    }
    if (!count) throw new UserError('This edit needs too much memory. Try fewer or smaller images.')
    this.discardExcept(states.slice(0, count))
    return count
  }
  async snapshot(doc, thumbnail) {
    // Capture references before yielding. An intervening edit can release obsolete history assets.
    const pending = [...assetsOf(doc)].map(key => [key, this.image(key), this.blobs.get(key)])
    const blobs = new Map()
    for (const [key, image, saved] of pending) {
      // Only canvases support toBlob. Keep the live bitmap available for rendering and undo.
      const blob = saved || await encode(image instanceof HTMLCanvasElement ? image : copy(image))
      if (this.images.has(key)) this.blobs.set(key, blob)
      blobs.set(key, blob)
    }
    return { doc, blobs, thumb: await encode(thumbnail, 'image/jpeg', 0.85) }
  }
}

export async function restore(info,signal) {
  const entry = await get('documents', info.id)
  if (entry?.version !== 1 || entry.revision !== info.revision) {
    throw new UserError('This project changed. Reload Projects and try again.')
  }
  validate(entry.doc)
  const assets = new Assets()
  let bytes = 0
  try {
  for (const key of assetsOf(entry.doc)) {
    signal?.throwIfAborted()
    const image = await bitmap(entry.blobs.get(key),4096,budget-bytes)
    bytes += image.width * image.height * 4
    if (bytes > budget || image.width > 4096 || image.height > 4096) {
      image.close()
      throw new UserError('Saved images exceed the project limit.')
    }
    assets.put(image, key, entry.blobs.get(key))
  }
  signal?.throwIfAborted()
  return { doc: entry.doc, assets }
  } catch (error) { assets.discardExcept([]); throw error }
}

// A retained project keeps its assets and receives a fresh revision so old tabs cannot overwrite it.
export function discard(info, days) {
  if (!days) return publish(info, null)
  return changeStatus(info, { deleted: Date.now(), expires: Date.now() + days * 86400000 })
}
export function recover(info) {
  return changeStatus(info, { deleted: null, expires: null })
}
function changeStatus(info,changes) {
  return update(async tx => {
    const {project,document}=await previous(tx,info)
    const revision=id()
    tx.put('documents',{...document,revision},document)
    tx.put('projects',{...project,...changes,revision},project)
  })
}

export async function expire() {
  // Walk only the expiry index. Recheck deadlines inside the write to avoid deleting a restored item.
  for (;;) {
    const ids=await expired()
    if (!ids.length) return
    await update(async tx => {
      for (const id of ids) {
        const info=await tx.get('projects',id)
        if (!info?.deleted || info.expires>Date.now()) throw new UserError('Retention changed. Reopen Recently Deleted.')
        const {document}=await previous(tx,info)
        erase(tx,info,document)
      }
    })
    if (ids.length<20) return
  }
}
export function removeAsset(type,item) {
  return update(async tx => {
    const saved=await tx.get(type,item.id)
    if (!saved) throw new UserError('Library item no longer exists.')
    if (type==='fonts') {
      for (const id of await keys('documents')) {
        const record=await tx.get('documents',id)
        if (record.doc.layers.some(l => l.caption?.font===saved.title)) {
          throw new UserError('This font is used by a project, possibly in Recently Deleted.')
        }
      }
    }
    tx.remove(type,saved)
  })
}
export function reserveNumber(base) {
  return update(async tx => {
    const old=await tx.get('numbers',base)
    const count=(old?.count||0)+1
    tx.put('numbers',{id:base,count},old)
    return count
  })
}
