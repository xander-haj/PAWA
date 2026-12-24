import { caption, layout, renderText } from './text.js'
import { fonts, importFont } from './media.js'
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

export function textEntry(e, existing) {
  const doc = structuredClone(e.doc)
  const c = existing ? structuredClone(existing.caption) : caption()
  const field = el('textarea', 'writing')
  field.setAttribute('aria-label', 'Caption')
  field.setAttribute('autocapitalize', 'none')
  field.setAttribute('autocorrect', 'on')
  field.spellcheck = true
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

export function format(e, tab) {
  const doc = structuredClone(e.doc), item = selectedLayer(doc)
  let c = structuredClone(item.caption), size
  const set = key => value => { c[key] = value; e.preview() }
  const knob = (title, key, min, max) => range(title, c[key], min, max, set(key))
  const ink = (title, key) => textPalette(title, c[key], set(key))
  function controls() {
    const nodes = [choices(typeTabs, tab, name => { tab = name; e.controls() })]
    if (tab === 'Font') {
      const grid = el('div', 'presets')
      const select = font => { c.font = font; e.controls() }
      for (const [name, face] of fonts) {
        const b = selected(button(name, () => select(name)), c.font === name)
        b.style.font = face.replace('100px', '18px')
        grid.append(b)
      }
      nodes.push(button('Import Font from Files', () => importFont(select), 'wide', 'Import Font'), grid)
    }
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
    apply() { update(item,c,e.item,size,doc); e.commit(doc) }
  })
}
