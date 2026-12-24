import { prefs, initialize, readLocal } from './preferences.js'
import { applyAppearance } from './appearance.js'
import { usePalettes } from './ui.js'
import { chooseSaved } from './text-palette.js'
import { connect, expire } from './storage.js'
import { discardOldExports } from './portable-zip.js'
import { warnings } from './capacity.js'
import { storage } from './settings-data.js'
import { home } from './library.js'
import { Editor } from './editor.js'
import { report } from './ui.js'
import { registerOffline } from './install.js'
import { watchStorage } from './storage-view.js'
import { startLock } from './library-lock.js'

const root = document.getElementById('app')
let editor
async function library() {
  await home(root, launch)
  editor?.dispose()
  editor = null
}
async function launch(info, doc, assets, create = false) {
  const next = new Editor(root, info, doc, assets, library)
  if (create) await next.write(doc)
  editor = next
  next.mount()
}

window.addEventListener('beforeunload', event => {
  if (editor?.dirty || editor?.tool) {
    event.preventDefault()
    event.returnValue = true
  }
})
usePalettes(chooseSaved)
window.addEventListener('preferencesreverted',applyAppearance)
async function start() {
  registerOffline()
  await connect()
  startLock()
  await expire().catch(error => report(error,'Couldn’t clean up Recently Deleted.'))
  initialize()
  discardOldExports().catch(() => console.warn('Couldn’t check temporary backups.'))
  const manage=() => storage(!!editor)
  warnings(manage)
  watchStorage(manage)
  document.addEventListener('visibilitychange',() => {
    if (document.hidden && editor?.dirty && !editor.saving) editor.save().catch(report)
  })
  window.addEventListener('capacitysaved',() => {
    if (editor?.dirty) editor.save().catch(report)
  })
  applyAppearance()
  const initial = prefs.home === 'Last opened' ? readLocal('tab') : prefs.home
  return home(root, launch, initial === 'Collections' ? initial : 'Projects', null, true)
}
start().catch(error => {
  root.textContent = 'Couldn’t open the library. Check site storage and reload.'
  report(error)
})
