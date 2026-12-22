import { connect } from './storage.js'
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
connect().then(library).catch(error => {
  root.textContent = 'Couldn’t open the library. Check site storage and reload.'
  report(error)
})
