import { action, button, busy, el, modal, note, report, row, selected } from './ui.js'
import { dimensions, selectedLayer, validate } from './model.js'
import { encode } from './pixels.js'
import { publish } from './storage.js'
import { Renderer } from './render.js'
import { dock, layers, command } from './layers.js'
import { gestures } from './gestures.js'

export class Editor {
  viewport = { scale: 1, x: 0, y: 0 }
  alignmentEnabled = true
  past = []
  future = []
  panels = []
  family = null
  dirty = false
  header = el('header', 'bar')
  desk = el('div', 'desk')
  panel = el('section', 'panel')
  paper = el('div', 'paper checker')
  overlay = el('div', 'overlay')
  workspace = el('section', 'editor', this.header, this.desk, this.panel)

  constructor(root, info, doc, assets, close) {
    Object.assign(this, { root, info, doc, assets, close })
    this.renderer = new Renderer(assets)
    this.alignmentKey = 'freestyle:alignment:' + new URL('.', location.href).pathname
    try {
      this.alignmentEnabled = localStorage.getItem(this.alignmentKey) !== 'off'
    } catch {
      // A restricted browser can still keep the preference for this editor session.
      this.alignmentEnabled = true
    }
  }
  setAlignment(enabled) {
    this.alignmentEnabled = enabled
    try {
      localStorage.setItem(this.alignmentKey, enabled ? 'on' : 'off')
    } catch {
      console.warn('Alignment preference applies to this session only.')
    }
  }
  get tool() { return this.panels.at(-1) }
  get item() { return selectedLayer(this.doc) }
  get edge() {
    return Math.round(Math.min(this.tool ? 900 : 1280, Math.max(360, this.desk.clientWidth*devicePixelRatio,
      this.desk.clientHeight*devicePixelRatio)))
  }
  mount() {
    this.desk.append(this.paper, this.overlay)
    this.root.replaceChildren(this.workspace)
    this.observer = new ResizeObserver(() => this.preview())
    this.observer.observe(this.desk)
    this.refresh()
    this.root.focus()
  }
  dispose() {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.cleanup?.()
  }
  async write(doc) {
    const thumb = this.renderer.draw(doc, 360, true)
    const data = await this.assets.snapshot(doc, thumb)
    this.info.revision = await publish(this.info, data)
  }
  // Serialize publications, collapsing edits made during an outstanding write to the latest snapshot.
  save() {
    if (!this.saving) {
      this.saving = (async () => {
        while (this.dirty) {
          const version = this.version
          await this.write(this.doc)
          if (version === this.version) this.dirty = false
        }
      })().finally(() => { this.saving = null })
    }
    return this.saving
  }
  changed(doc) {
    this.doc = doc
    this.version = (this.version || 0) + 1
    this.dirty = true
    if (!this.saving) this.save().catch(report)
    this.family = null
    this.refresh()
  }
  commit(doc, keepList = false) {
    validate(doc)
    const states = [doc, this.doc, ...this.past.slice(-49).reverse()]
    const count = this.assets.retain(states)
    this.past = states.slice(1, count).reverse()
    this.future = []
    this.panels = []
    this.list = keepList
    this.changed(doc)
  }
  edit(change, keepList) {
    const draft = structuredClone(this.doc)
    try {
      change(draft, selectedLayer(draft))
      this.commit(draft, keepList)
    } catch (error) {
      // A refused import must not keep the rejected batch alive or discard redo assets.
      this.assets.discardExcept([this.doc, ...this.past, ...this.future])
      throw error
    }
  }
  history(from, to) {
    if (!from.length) return
    to.push(this.doc)
    this.changed(from.pop())
  }
  select(key) {
    this.doc = { ...this.doc, selection: key }
    this.family = null
    this.list = false
    this.refresh()
  }
  open(tool) {
    this.tap = null
    this.panels.push(tool)
    this.refresh()
  }
  back() {
    this.panels.pop()
    if (!this.tool) this.assets.discardExcept([this.doc, ...this.past, ...this.future])
    this.refresh()
  }
  // Controls own their draft. Nested editors return to the previous draft on Apply or Cancel.
  refresh() {
    this.cleanup?.()
    this.overlay.replaceChildren()
    this.desk.className = 'desk'
    this.desk.onkeydown = this.desk.onpointerdown = this.desk.onpointermove = null
    this.desk.onpointerup = this.desk.onpointercancel = null
    this.desk.tabIndex = -1
    this.workspace.classList.toggle('editing', !!this.tool)
    this.header.replaceChildren()
    this.panel.replaceChildren()
    this.panel.scrollTop = 0
    if (this.tool) {
      const tool = this.tool
      const accept = button(tool.label || 'Apply', () => tool.apply(), 'accent')
      this.accept = accept
      this.header.append(button('Cancel', () => this.back()), el('strong', '', tool.title), accept)
      this.cleanup = tool.mount?.()
      this.controls()
    } else {
      this.chrome()
      this.cleanup = gestures(this)
    }
    this.preview()
  }
  controls() {
    const scroll = this.panel.scrollTop
    this.panel.replaceChildren(...this.tool.controls())
    this.panel.scrollTop = scroll
    this.preview()
  }
  show(image) {
    this.desk.style.setProperty('--aspect', image.width/image.height)
    this.paper.replaceChildren(image)
  }
  preview() {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => {
      try {
        if (this.tool) this.tool.preview()
        else {
          this.show(this.renderer.draw(this.transient || this.doc, this.edge))
          this.decorate?.()
        }
      } catch (error) { report(error) }
    })
  }
  chrome() {
    const home = action('Home', () => busy('Saving project…', async () => {
      if (this.dirty) await this.save()
      await this.close()
    }))
    const undo = action('Undo', () => this.history(this.past, this.future))
    const redo = action('Redo', () => this.history(this.future, this.past))
    undo.disabled = !this.past.length
    redo.disabled = !this.future.length
    const snap = button('Snap, guides & haptics', () => {
      this.setAlignment(!this.alignmentEnabled)
      selected(snap, this.alignmentEnabled)
    }, 'only snap-toggle')
    snap.append(el('span', 'align-center'))
    selected(snap, this.alignmentEnabled)
    const list = selected(action('Layers', () => command(this, 'Layers')), !!this.list)
    list.disabled = !this.doc.layers.length && !this.list
    const download = action('Download', () => this.download())
    download.disabled = !this.doc.layers.length && this.doc.background.kind === 'White'
    const finish = button(this.item ? 'Apply' : 'Finish', () => this.select(null), 'accent')
    this.header.replaceChildren(home, row(undo, redo, snap, list, download), finish)
    this.panel.replaceChildren(this.list ? layers(this) : dock(this))
  }
  download() {
    const m = modal('Download')
    const save = async jpeg => {
      m.close()
      const file = await busy('Preparing download…', () => {
        const image = this.renderer.draw(this.doc, Math.max(this.doc.w, this.doc.h), jpeg, true)
        return encode(image, jpeg ? 'image/jpeg' : 'image/png')
      })
      const link = el('a')
      link.download = this.info.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') + (jpeg ? '.jpg' : '.png')
      link.href = URL.createObjectURL(file)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    }
    m.body.append(note(dimensions(this.doc.w, this.doc.h)),
      button('PNG · Keep transparency', () => save(false), 'wide', 'Download'),
      button('JPEG · White backing', () => save(true), 'wide', 'Download'))
    m.foot.append(button('Cancel', m.close))
  }
}
