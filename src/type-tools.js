import { prefs, set } from './preferences.js'
import { modal, selected, UserError, report } from './ui.js'
import { caption, layout, renderText } from './text.js'
import { fonts, importFont, loadFonts } from './media.js'
import { clamp, rgb } from './pixels.js'
import { insert, layer, page, selectedLayer } from './model.js'
import { button, choices, el, input, options, range, row, toggle } from './ui.js'
import { textPalette } from './text-palette.js'

export const typeTabs = ['Font', 'Color', 'Stroke', 'Shadow', 'Size', 'Spacing', 'Highlight', 'Curve', 'Styles']
const alignment = ['Left', 'Center', 'Right']
function update(item, c, original, size, doc) {
  item.caption = structuredClone(c)
  const box = layout(c)
  if (c.wrap) item.caption.wrap = box.width
  if (size || c.wrap) {
    const em = size ? size/(100*page(doc).unit) : original.extent/layout(original.caption).max
    item.extent = clamp(box.max*em, 0.001, 8192)
  } else item.extent = original.extent
}

function styleOf(c) {
  const { text, wrap, ...style } = c
  return style
}
function newCaption() {
  const base = caption()
  const source = prefs.rememberStyle && prefs.lastStyle ? prefs.lastStyle : prefs
  for (const key of Object.keys(styleOf(base))) {
    if (Object.hasOwn(source, key)) base[key] = source[key]
  }
  if (!fonts.has(base.font)) base.font = 'System Bold'
  return base
}
function remember(c) {
  if (prefs.rememberStyle) set({ lastStyle: styleOf(c) })
}
function saveStyle(c, done) {
  const m = modal('Save text style')
  const name = input('Style name', '')
  name.maxLength = 64
  const save = button('Save', () => {
    const title = name.value.trim()
    if (!title || prefs.styles.some(s => s.name === title)) throw new UserError('Choose a unique style name.')
    set({ styles: [...prefs.styles, { name: title, style: styleOf(c) }] })
    m.close()
    done()
  }, 'primary')
  m.body.append(el('label','stack','Style name',name))
  m.foot.append(button('Cancel',m.close),save)
  name.focus()
}

export function textEntry(e, existing) {
  const doc = structuredClone(e.doc)
  const c = existing ? structuredClone(existing.caption) : newCaption()
  const field = el('textarea', 'writing')
  field.setAttribute('aria-label', 'Caption')
  field.setAttribute('autocapitalize', prefs.capitalize ? 'sentences' : 'none')
  field.setAttribute('autocorrect', prefs.correct ? 'on' : 'off')
  field.spellcheck = prefs.spell
  field.maxLength = 1024
  field.value = c.text
  field.placeholder = 'Enter your text'
  function sync() {
    c.text = field.value
    field.style.color = c.fill
    field.style.font = fonts.get(c.font).replace('100px', '30px')
    field.style.textAlign = c.alignment.toLowerCase()
    const [r,g,b] = rgb(c.fill)
    field.classList.toggle('light', !!c.text && r*0.213+g*0.715+b*0.072 < 117)
    e.accept.disabled = !c.text.trim() || c.text.length > 1024
  }
  field.oninput = sync
  function paste(text) {
    const start = field.selectionStart, end = field.selectionEnd
    const room = field.maxLength - field.value.length + end - start
    let value = text.replace(/\r\n?/g, '\n')
    if (value.length > room) {
      const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      let limit = 0
      for (const { segment } of segments.segment(value)) {
        if (limit + segment.length > room) break
        limit += segment.length
      }
      value = value.slice(0, limit)
    }
    if (!value) return
    field.focus({ preventScroll: true })
    field.setRangeText(value, start, end, 'end')
    sync()
  }
  // Keep native paste and its undo history for ordinary edits, even without clipboard-read access.
  field.onpaste = event => {
    const text = event.clipboardData?.getData('text/plain')
    if (!text || field.value.length + text.length - (field.selectionEnd-field.selectionStart) <= field.maxLength) return
    event.preventDefault()
    paste(text)
  }
  const change = value => { c.fill = value; sync() }
  e.open({
    title: existing ? 'Edit Text' : 'Text', label: existing ? 'Save' : 'Add',
    mount() {
      e.desk.append(field)
      sync()
      field.focus()
      return () => field.remove()
    },
    controls: () => [
      choices(alignment, c.alignment, value => { c.alignment = value; sync(); e.controls() }),
      textPalette('Text Color', c.fill, change, true)
    ],
    preview() {
      e.show(e.renderer.draw({ ...doc, layers: doc.layers.filter(l => l.id !== existing?.id) }, e.edge))
    },
    apply() {
      if (existing) update(selectedLayer(doc), c, existing, null, doc)
      else insert(doc, { ...layer('Text'), caption: c })
      e.commit(doc)
      remember(c)
    }
  })
}

const styles = {
  Classic: {},
  Poster: { font: 'Poster', width: 6, stroke: '#000000', fill: '#ffff00' },
  Neon: { font: 'Light', fill: '#ffffff', shadow: '#ff2d55', opacity: 1, blur: 12, y: 0 },
  Label: { highlight: true, marker: '#000000', fill: '#ffffff' },
  Headline: { font: 'Headline', tracking: 5, alignment: 'Left', fill: '#ff3b30' },
  Editorial: { font: 'Editorial', alignment: 'Right' },
  Typewriter: { font: 'Typewriter', tracking: 2 },
  Script: { font: 'Script', fill: '#5856d6' }
}

function fontControls(e, draft) {
  const grid = el('div', 'presets')
  const buttons = new Map()
  function addFace(name) {
    const face = fonts.get(name)
    if (!face) throw new UserError('This font is unavailable. Import it again to use it.')
    const tile = button(name, () => choose(name))
    tile.style.font = face
    tile.style.fontSize = '18px'
    buttons.set(name, tile)
    grid.append(selected(tile, name === draft.font))
    return tile
  }
  function choose(name) {
    // A file selection can finish after Cancel, Apply or a switch to another tab.
    if (!grid.isConnected) return
    const next = buttons.get(name) ?? addFace(name)
    const previous = buttons.get(draft.font)
    if (previous) selected(previous, false)
    draft.font = name
    selected(next, true)
    e.preview()
  }
  for (const name of fonts.keys()) addFace(name)
  loadFonts().then(() => {
    if (grid.isConnected) for (const name of fonts.keys()) if (!buttons.has(name)) addFace(name)
  }).catch(error => { if (grid.isConnected) report(error) })
  return [button('Import Font from Files', () => importFont(choose), 'wide', 'Import Font'), grid]
}

export function format(e, tab) {
  const doc = structuredClone(e.doc), item = selectedLayer(doc)
  let c = structuredClone(item.caption), size
  const set = key => value => { c[key] = value; e.preview() }
  const knob = (title, key, min, max) => range(title, c[key], min, max, set(key))
  const ink = (title, key) => textPalette(title, c[key], set(key))
  function controls() {
    const nodes = [choices(typeTabs, tab, name => { tab = name; e.controls() })]
    if (tab === 'Font') nodes.push(...fontControls(e, c))
    if (tab === 'Color') nodes.push(ink('Text Color', 'fill'))
    if (tab === 'Stroke') nodes.push(ink('Stroke Color', 'stroke'), knob('Width', 'width', 0, 12))
    if (tab === 'Shadow') nodes.push(ink('Shadow Color', 'shadow'), knob('Opacity', 'opacity', 0, 1),
      knob('Blur', 'blur', 0, 20), knob('Horizontal', 'x', -30, 30), knob('Vertical', 'y', -30, 30))
    if (tab === 'Size') {
      update(item,c,e.item,size,doc)
      const n = clamp(Math.round(item.extent*page(doc).unit*100/layout(c).max), 1, 4096)
      const field = input('Size in pixels', n, 'number')
      field.min = 1
      field.max = 4096
      field.onchange = () => { size = clamp(Math.round(Number(field.value)), 1, 4096); e.controls() }
      nodes.push(row(field, button('Auto', () => { size = null; e.controls() })),
        range('Size in pixels', n, 1, 4096, v => { field.value = size = v; e.preview() }, 1))
    }
    if (tab === 'Spacing') nodes.push(options('Alignment', alignment, c.alignment, set('alignment')),
      knob('Letters', 'tracking', -15, 50), knob('Lines', 'spacing', 0, 100))
    if (tab === 'Highlight') {
      nodes.push(toggle('Highlight', c.highlight, set('highlight')), ink('Highlight Color', 'marker'))
    }
    if (tab === 'Curve') nodes.push(knob('Curve', 'curve', -1, 1), knob('Bend', 'bend', -1, 1))
    if (tab === 'Styles') {
      nodes.push(button('Save current style', () => saveStyle(c, () => e.controls()), 'wide', 'Add'))
      for (const { name, style } of prefs.styles) {
        nodes.push(button(name, () => {
          if (!fonts.has(style.font)) throw new UserError('Import this style’s font first.')
          c = { ...style, text: c.text, wrap: c.wrap }
          e.preview()
        }, 'wide','Styles'))
      }
      const grid = el('div', 'presets')
      for (const [label, style] of Object.entries(styles)) {
        const b = button(label, () => {
          c = { ...caption(c.text), ...style, wrap: c.wrap }
          e.preview()
        }, 'only example')
        b.append(renderText({ ...caption(label), ...style }, 280).image)
        if (label === 'Neon') b.style.background = '#000'
        grid.append(b)
      }
      nodes.push(grid)
    }
    return nodes
  }
  e.open({
    title: 'Text', controls,
    preview() { update(item,c,e.item,size,doc); e.show(e.renderer.draw(doc, e.edge)) },
    apply() { update(item,c,e.item,size,doc); e.commit(doc); remember(c) }
  })
}
