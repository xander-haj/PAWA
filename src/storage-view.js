import { button, el, note, options, page, report, row } from './ui.js'
import { setting, saveSettings, status, total } from './library-db.js'
import { offlineStatus, repairCache, offlineBytes } from './install.js'

const size=value => {
  if (!Number.isFinite(value) || value<0) return 'Unavailable'
  if (value>0 && value<1000) return '<0.001 MB'
  const gb=value>=1e9
  return (value/(gb?1e9:1e6)).toLocaleString(undefined,{maximumFractionDigits:3})+(gb?' GB':' MB')
}
const metric=(title,value) => row(el('strong','',title),el('span','quantity',value))

function disclosure() {
  const m=page('Browser vs local data')
  m.body.append(
    note('Both use space on your device. What matters is who manages the copy.'),
    el('h3','','In this browser or installed web app'),
    el('p','','Clearing Freestyle’s site data can erase the entire library, including encrypted projects.'),
    note('IndexedDB holds editable projects, layers, photos, masks, thumbnails, Recently Deleted, collections, '+
      'stickers, imported fonts, palettes, presets, preferences, backup dates and export counters.'),
    note('Older versions may also leave preferences, recent colors or the last project ID in local storage.'),
    note('The offline cache holds app files. Temporary backup downloads can also use browser-managed space. '+
      'Unapplied edits and undo history stay in memory and can be lost when the window closes.'),
    note('Clearing only browsing history or cached images and files normally keeps IndexedDB. '+
      'Some browsers combine history and website data in one action. Check the selected categories.'),
    note('Removing offline files can require another download. Persistent storage cannot prevent manual deletion. '+
      'The installed app may share site data with the browser.'),
    el('h3','','Separate files on your device'),
    el('p','','Clearing site data leaves original photos and fonts, downloaded images, preferences and backup files '+
      'you saved outside the browser’s site storage.'),
    note('PNG and JPEG exports have no editable layers. Use Export All Data and check the saved file before clearing site data.'),
    el('h3','','GitHub Pages'),
    note('GitHub receives ordinary requests for the app and updates, including your IP address. '+
      'Freestyle keeps your library on this device. GitHub has no copy to restore.'))
  m.foot.append(button('Done',m.close,'primary'))
}

async function estimate() {
  try { return await navigator.storage?.estimate?.() ?? {} }
  catch { return {} }
}
export function browserMetrics(m) {
  const rows=el('div','stack metrics')
  const offline=note(offlineStatus())
  let cachedFiles
  const refresh=button('Refresh offline files',async () => {
    offline.textContent='Verifying offline files…'
    try {
      await repairCache()
      cachedFiles=null
      changed()
      offline.textContent='Offline files refreshed. Your library is unchanged.'
    } catch (error) { offline.textContent=offlineStatus(); throw error }
  },'wide','Undo')
  let revision=0
  const persist=button('Request persistent storage',async () => {
    try {
      const granted=await navigator.storage.persist()
      await measure()
      if (!granted) page('Storage permission').body.append(note('The browser kept its normal storage policy. Keep a backup.'))
    } catch { page('Storage permission').body.append(note('This browser could not grant persistent storage.')) }
  },'wide','Files')
  persist.hidden=true
  async function measure() {
    const token=++revision
    const {usage,quota,usageDetails:details}=await estimate()
    let kept
    try { kept=await navigator.storage?.persisted?.() } catch { kept=undefined }
    const cached=details?.caches??details?.cacheStorage
    if (!Number.isFinite(cached)) cachedFiles??=await offlineBytes()
    if (revision!==token || !m.dialog.open) return
    const known=Number.isFinite(usage) && quota>0
    const ratio=known?usage/quota:null
    const idb=details?.indexedDB
    const time=setting('backupAt',0)
    const content=[
      metric(Number.isFinite(idb)?'IndexedDB · site estimate':'IndexedDB · Freestyle estimate',
        size(Number.isFinite(idb)?idb:total(status()))),
      metric('Browser storage used',size(usage)),
      metric('Browser quota',size(quota)),
      metric('Estimated remaining',known?size(Math.max(0,quota-usage)):'Unavailable'),
      metric('Quota used',known?ratio.toLocaleString(undefined,{style:'percent',maximumFractionDigits:1}):'Unavailable'),
      metric(Number.isFinite(cached)?'Site cache':'Freestyle offline files',size(cached??cachedFiles)),
      metric('Persistent storage',kept==null?'Unavailable':kept?'Granted':'Best effort'),
      metric('Last full backup',time?new Date(time).toLocaleString():'None recorded')
    ]
    if (ratio>=0.9) content.push(note('Browser storage is nearly full. Back up your library before removing data.'))
    if (!Number.isFinite(idb)) content.push(note('This browser does not report IndexedDB separately. '+
      'Freestyle estimates saved record sizes before encryption and database overhead.'))
    rows.replaceChildren(...content)
    persist.hidden=kept===true || !navigator.storage?.persist
  }
  m.body.append(el('h3','','Browser storage'),rows,
    button('show browser vs local data',disclosure,'wide','Files'),
    note('Clearing site data can erase this library. Browser estimates may include other apps on the same host.'),
    persist,options('Backup reminder',[['Off',0],['Daily',1],['Weekly',7],['Every 30 days',30]],
      setting('remind',0),v => saveSettings({remind:Number(v)}).catch(report)))
  let timer
  function changed() {
    clearTimeout(timer)
    timer=setTimeout(() => measure().catch(report),150)
  }
  function offlineChanged() {
    offline.textContent=offlineStatus()
    cachedFiles=null
    changed()
  }
  window.addEventListener('offlinechange',offlineChanged)
  window.addEventListener('librarychange',changed)
  m.dialog.addEventListener('close',() => {
    window.removeEventListener('offlinechange',offlineChanged)
    window.removeEventListener('librarychange',changed)
    clearTimeout(timer)
  },{once:true})
  measure().catch(report)
  return [offline,refresh]
}

export function watchStorage(manage) {
  let dismissed=false,timer
  const bar=el('div','storage-alert')
  bar.setAttribute('role','status')
  bar.hidden=true
  document.getElementById('app').before(bar)
  const close=() => { bar.hidden=true; dismissed=true }
  async function check() {
    const {usage,quota}=await estimate()
    const days=setting('remind',0)
    const due=days && Date.now()-setting('backupAt',0)>=days*86400000
    const full=quota>0 && usage>=quota*0.9
    if (!due && !full) dismissed=false
    bar.hidden=dismissed || !(due || full)
    if (!bar.hidden) bar.replaceChildren(note(full?'Browser storage is nearly full.':'Time for a full backup.'),
      button('Storage & Backup',manage),button('Dismiss',close))
  }
  function schedule() {
    clearTimeout(timer)
    timer=setTimeout(() => check().catch(report),1000)
  }
  window.addEventListener('librarychange',schedule)
  window.addEventListener('focus',schedule)
  schedule()
}
