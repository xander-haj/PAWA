// release is supplied by build.mjs. Keep the worker URL stable between releases.
const root = self.registration.scope
const prefix = 'Freestyle:'+root+':'
const cacheName = prefix+release.build
const entries = new Map(Object.entries(release.hashes).map(([path,digest]) => [new URL(path,root).href,digest]))
const index = new URL('index.html',root).href

async function valid(url,response) {
  if (!response || response.status!==200 || response.redirected || response.url!==url) return false
  try {
    const digest = await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
    return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2,'0')).join('')===entries.get(url)
  } catch { return false }
}

async function download(url) {
  if (!entries.has(url)) throw Error('Unknown resource')
  const response = await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit',
    mode:'same-origin',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)})
  if (!await valid(url,response)) throw Error('Invalid release')
  return response
}

// Build the new cache before activation. Leave existing clients on their own version until closed.
async function populate(cache) {
  const queue = entries.keys()
  async function fill() {
    for (const url of queue) await cache.put(url,await download(url))
  }
  const results = await Promise.allSettled(Array.from({length:4},fill))
  if (results.some(r => r.status==='rejected')) throw Error('Incomplete release')
}
self.addEventListener('install',event => event.waitUntil((async () => {
  try { await populate(await caches.open(cacheName)) }
  catch (error) { await caches.delete(cacheName); throw error }
})()))
self.addEventListener('activate',event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix+'assets-') && name!==cacheName) await caches.delete(name)
  }
})()))

async function serve(url) {
  try {
    const cache = await caches.open(cacheName)
    const stored = await cache.match(url)
    if (await valid(url,stored)) return stored
    const response = await download(url)
    try { await cache.put(url,response.clone()) } catch { console.warn('Offline cache unavailable.') }
    return response
  } catch {
    return new Response('Freestyle could not verify this file. Reconnect and reopen the app to update.',{
      status:503,headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}
    })
  }
}
self.addEventListener('fetch',event => {
  const req = event.request
  const page=req.url.split('?')[0]
  const url = req.mode==='navigate' && [root,index].includes(page) ? index : req.url
  if (req.method==='GET' && entries.has(url)) event.respondWith(serve(url))
})

// A reset re-downloads each verified file before replacing it. Never drop a working copy first.
let repair
self.addEventListener('message',event => {
  const client = event.source
  if (!client || client.type!=='window' || ![root,index].includes(client.url.split(/[?#]/)[0]) ||
      event.origin!==self.location.origin || event.data!=='repair' || event.ports.length!==1) return
  repair ??= (async () => {
    const cache = await caches.open(cacheName)
    await populate(cache)
    for (const request of await cache.keys()) if (!entries.has(request.url)) await cache.delete(request)
  })().finally(() => { repair=null })
  event.waitUntil(repair.then(() => event.ports[0].postMessage(true),() => event.ports[0].postMessage(false)))
})
