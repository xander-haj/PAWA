import { assetsOf, budget, id, validate } from './model.js'
import { copy, encode } from './pixels.js'
import { UserError } from './ui.js'

let database
export function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('freestyle:' + new URL('.', location.href).pathname, 1)
    request.onupgradeneeded = () => {
      for (const name of ['projects', 'documents', 'albums', 'photos', 'stickers', 'fonts']) {
        const store = request.result.createObjectStore(name, { keyPath: 'id' })
        if (name === 'fonts') store.createIndex('title', 'title', { unique: true })
      }
    }
    request.onerror = () => reject(new UserError('Enable storage for this site to open Freestyle.'))
    request.onblocked = () => reject(new UserError('Close other Freestyle tabs and reload.'))
    request.onsuccess = () => {
      database = request.result
      database.onversionchange = () => database.close()
      resolve()
    }
  })
}

// Issue dependent writes inside the request event so the transaction stays active.
function transaction(names, mode, start) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(names, mode)
    let result, failure
    const store = name => tx.objectStore(name)
    const fail = error => { failure = error; tx.abort() }
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(failure || tx.error || new UserError('Storage operation interrupted.'))
    const watch = (request, next) => {
      request.onsuccess = () => {
        try { result = next ? next(request.result) : request.result } catch (error) { fail(error) }
      }
    }
    try { start(store, watch) } catch (error) { fail(error) }
  })
}
export const all = name => transaction([name], 'readonly', (store, watch) => watch(store(name).getAll()))
export const get = (name, key) => transaction([name], 'readonly', (store, watch) => watch(store(name).get(key)))
export const add = (name, value) => transaction([name], 'readwrite', store => store(name).add(value))

export function appendPhotos(key, batch) {
  return transaction(['albums', 'photos'], 'readwrite', (store, watch) => {
    watch(store('albums').get(key), album => {
      if (!album) throw new UserError('This collection is unavailable.')
      for (const photo of batch) store('photos').add(photo)
      album.photos = batch.map(photo => photo.id).concat(album.photos)
      album.cover = batch[0].thumb
      album.modified = Date.now()
      store('albums').put(album)
      return album
    })
  })
}

export function publish(info, snapshot) {
  return transaction(['projects', 'documents'], 'readwrite', (store, watch) => {
    watch(store('projects').get(info.id), previous => {
      if (previous?.revision !== info.revision) {
        throw new UserError('This project changed in another tab. Download your work before reloading.')
      }
      if (!snapshot) {
        store('projects').delete(info.id)
        store('documents').delete(info.id)
        return
      }
      const { doc, blobs, thumb } = snapshot
      const revision = id()
      const { w, h } = doc
      store('documents').put({ id: info.id, version: 1, revision, doc: { ...doc, selection: null }, blobs })
      store('projects').put({ id: info.id, title: info.title, w, h, revision, modified: Date.now(), thumb })
      return revision
    })
  })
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
        this.images.delete(key)
        this.blobs.delete(key)
      }
    }
  }
  retain(states) {
    const keep = new Set()
    let bytes = 0, count = 0
    for (const state of states) {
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

export async function restore(info) {
  const entry = await get('documents', info.id)
  if (entry?.version !== 1 || entry.revision !== info.revision) {
    throw new UserError('This project changed. Reload Projects and try again.')
  }
  validate(entry.doc)
  const assets = new Assets()
  let bytes = 0
  for (const key of assetsOf(entry.doc)) {
    const image = await createImageBitmap(entry.blobs.get(key))
    bytes += image.width * image.height * 4
    if (bytes > budget || image.width > 4096 || image.height > 4096) {
      image.close()
      throw new UserError('Saved images exceed the project limit.')
    }
    assets.put(image, key, entry.blobs.get(key))
  }
  return { doc: entry.doc, assets }
}
