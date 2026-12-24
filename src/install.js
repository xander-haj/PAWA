import { button, note, page, UserError } from './ui.js'

const root = new URL('../',import.meta.url)
const script = new URL('sw.js',root).href
const writer = new URL('./zip-writer.js',import.meta.url).href
const policy = globalThis.trustedTypes?.createPolicy('freestyle-workers',{
  createScriptURL(url) {
    if (url!==script && url!==writer) throw new TypeError('Unknown worker')
    return url
  }
})
export const zipWriter = () => new Worker(policy ? policy.createScriptURL(writer) : writer)
let installEvent, registration, problem = false
const installed = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches
window.addEventListener('beforeinstallprompt',event => {
  event.preventDefault()
  installEvent=event
})
window.addEventListener('appinstalled',() => { installEvent=null })

export function registerOffline() {
  try { register() } catch { problem=true }
}
function register() {
  if (!window.isSecureContext || !navigator.serviceWorker || !window.caches || !globalThis.AbortSignal?.timeout) {
    problem=true
    return
  }
  navigator.serviceWorker.register(policy ? policy.createScriptURL(script) : script,{
    scope:root.href,updateViaCache:'none'
  }).then(reg => {
    registration=reg
    const observe = () => {
      const worker = reg.installing
      worker?.addEventListener('statechange',() => {
        if (worker.state==='redundant' && !reg.waiting) problem=true
        if (worker.state==='activated') problem=false
        window.dispatchEvent(new Event('offlinechange'))
      })
    }
    observe()
    reg.addEventListener('updatefound',observe)
    window.dispatchEvent(new Event('offlinechange'))
  }).catch(() => { problem=true; window.dispatchEvent(new Event('offlinechange')) })
}
export function installControl() {
  return button(installed()?'Offline app':'Install Freestyle',async () => {
    if (installEvent && !installed()) {
      const event=installEvent
      installEvent=null
      await event.prompt()
      return
    }
    const m=page(installed()?'Offline app':'Install Freestyle')
    if (!installed()) m.body.append(note('Choose Install app in the browser menu or address bar. '+
      'In Safari use Share → Add to Home Screen or Add to Dock. Availability depends on your browser.'))
    m.body.append(note(offlineStatus()))
  },'wide','Download')
}
export function offlineStatus() {
  if (registration?.waiting) return 'Update ready. Save your work and close all Freestyle windows to activate it.'
  if (problem) return 'Offline setup or update unavailable. Reconnect and reopen in a supported browser.'
  if (registration?.active) return 'Offline files installed. Reopen Freestyle to use the cached version.'
  return 'Offline setup pending. Stay online until installation finishes.'
}
export async function offlineBytes() {
  try {
    const prefix='Freestyle:'+root.href+':assets-'
    const names=(await caches.keys()).filter(name => name.startsWith(prefix))
    if (!names.length) return undefined
    let size=0
    for (const name of names) {
      const cache=await caches.open(name)
      for (const request of await cache.keys()) {
        const response=await cache.match(request)
        if (!response || !request.url.startsWith(root.href)) return undefined
        size+=(await response.blob()).size
      }
    }
    return size
  } catch { return undefined }
}
export async function repairCache() {
  const worker=registration?.active
  if (!worker || worker.scriptURL!==script) throw new UserError('Open the installed site online before resetting.')
  const {port1,port2}=new MessageChannel()
  const error=new UserError('Couldn’t refresh offline files. Reconnect and check for an update.')
  try {
    await new Promise((resolve,reject) => {
      const timer=setTimeout(() => reject(error),120000)
      port1.onmessage=event => {
        clearTimeout(timer)
        if (event.data===true) resolve()
        else reject(error)
      }
      try { worker.postMessage('repair',[port2]) }
      catch (e) { clearTimeout(timer); reject(e) }
    })
  } finally { port1.close() }
}
