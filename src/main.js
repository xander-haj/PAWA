import { prefs, initialize, readLocal } from './preferences.js'
import { applyAppearance } from './appearance.js'
import { usePalettes } from './ui.js'
import { chooseSaved } from './text-palette.js'
import { connect, expire } from './storage.js'
import { home } from './library.js'
import { Editor } from './editor.js'
import { report } from './ui.js'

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
  if (editor?.dirty) {
    event.preventDefault()
    event.returnValue = true
  }
})
initialize()
applyAppearance()
usePalettes(chooseSaved)
connect().then(expire).then(() => {
  const initial = prefs.home === 'Last opened' ? readLocal('tab') : prefs.home
  return home(root, launch, initial === 'Collections' ? initial : 'Projects', null, true)
}).catch(error => {
  root.textContent = 'Couldn’t open the library. Check site storage and reload.'
  report(error)
})
