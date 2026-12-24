import { button, described, modal, note, options, report } from './ui.js'
import { convertLibrary, encrypted, saveSettings, setting, status, verifyKey, suspend } from './library-db.js'
import { askKey, newSalt } from './vault.js'

let locked=false, timer, last=Date.now()
const timeout=() => setting('lockAfter',15)*60000
export async function lock() {
  if (locked || !encrypted()) return
  locked=true
  clearTimeout(timer)
  document.body.classList.add('locked')
  // Transfers already running can finish under the lock screen. Never discard a draft or
  // reload into an unavailable offline build. Release the DB key when no transfer owns it.
  let resume
  const pending=new MutationObserver(release)
  function release() {
    if (document.querySelector('dialog.transfer[open],dialog.busy[open]')) return
    pending.disconnect()
    resume=suspend()
  }
  pending.observe(document.body,{childList:true})
  release()
  try {
    const candidate=await askKey('Unlock Freestyle',status().salt,verifyKey,false,true)
    pending.disconnect()
    await resume?.(candidate)
    document.body.classList.remove('locked')
    window.dispatchEvent(new Event('freestyleunlocked'))
    locked=false
    touch()
  } catch { location.reload() }
}
function touch() {
  if (locked) return
  last=Date.now()
  clearTimeout(timer)
  timer=setTimeout(() => lock().catch(report),timeout())
}
export function startLock() {
  if (!encrypted()) return
  const activity=event => {
    if (!event.isTrusted || locked) return
    if (Date.now()-last>=timeout()) {
      event.stopImmediatePropagation()
      lock().catch(report)
      return
    }
    touch()
  }
  for (const event of ['pointerdown','pointermove','keydown','wheel','input']) {
    document.addEventListener(event,activity,{capture:true,passive:true})
  }
  document.addEventListener('visibilitychange',() => {
    if (!document.hidden && Date.now()-last>=timeout()) lock().catch(report)
  })
  window.addEventListener('pageshow',event => { if (event.persisted) lock().catch(report) })
  touch()
}
async function convert() {
  const removing=encrypted()
  const salt=removing?null:newSalt()
  let key=null
  if (removing) await askKey('Turn off encryption',status().salt,verifyKey)
  else key=await askKey('Encrypt local library',salt,null,true)
  const m=modal(removing?'Remove encryption?':'Encrypt this library?')
  m.dialog.classList.add('transfer')
  const control=new AbortController()
  m.body.append(note('Save a separate backup first. Conversion needs room for a second copy. '+
    'Keep this window open until it finishes. Close all other Freestyle windows before starting.'),
    note(removing?'The library will be stored without password protection.':
      'Losing the password means losing access. Existing downloads and backups are unchanged.'))
  const start=button(removing?'Remove encryption':'Encrypt library',async () => {
    const message=note('Preparing library…')
    message.setAttribute('role','status')
    m.body.replaceChildren(message)
    m.head.lastChild.remove()
    const cancel=button('Cancel',() => control.abort())
    m.foot.replaceChildren(cancel)
    m.dialog.oncancel=event => { event.preventDefault(); if (!cancel.disabled) control.abort() }
    try {
      await convertLibrary({key,salt},(name,i,count) => {
        message.textContent=i?name+' · '+i.toLocaleString()+' of '+count.toLocaleString():name
        if (!i) cancel.disabled=true
      },control.signal)
      location.reload()
    } finally { m.close() }
  },removing?'danger':'primary')
  m.foot.append(button('Cancel',m.close),start)
}
export function protection(m) {
  m.body.append(note('Encryption protects saved content while locked. Record IDs, sizes, ordering and dates '+
    'remain visible. It cannot protect an unlocked session from malicious code.'))
  if (encrypted()) {
    m.body.append(described(button('Lock now',lock,'wide','Lock'),
      'Requires your password to resume in this window. Other windows stay as they are.'),
      options('Lock after inactivity',[1,5,15,30,60].map(n => [n+' min',n]),setting('lockAfter',15),
        value => saveSettings({lockAfter:Number(value)}).then(touch).catch(report)))
  }
  if (navigator.locks && globalThis.crypto?.subtle) {
    m.body.append(button(encrypted()?'Turn off encryption':'Encrypt local library',convert,'wide','Lock'))
  } else m.body.append(note('Library conversion requires Web Crypto and Web Locks.'))
}
