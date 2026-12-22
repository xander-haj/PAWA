import { caption, layout, renderText } from './text.js'
import { fonts, importFont } from './media.js'
import { clamp, rgb } from './pixels.js'
import { insert, layer, page, selectedLayer } from './model.js'
import { button, choices, color, el, input, options, range, row, selected, strip, toggle } from './ui.js'

export const typeTabs = ['Font', 'Color', 'Stroke', 'Shadow', 'Size', 'Spacing', 'Highlight', 'Curve', 'Styles']
const alignment = ['Left', 'Center', 'Right']
const paletteColors = {
  White: '#ffffff', Black: '#000000', Gray: '#abb1c0', Pink: '#ff66bc', Red: '#ff364c', Orange: '#ff8426',
  Yellow: '#ffe130', Lime: '#b8f45a', Green: '#16c783', Aqua: '#35e6dc', Blue: '#438cff', Purple: '#9f69ff'
}
function palette(c, change) {
  return strip(...Object.entries(paletteColors).map(([label, value]) => {
    const b = selected(button(label, () => change(value), 'only swatch'), c.fill === value)
    b.style.setProperty('--fill', value)
    return b
  }))
}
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
  const change = value => { c.fill = value; sync(); e.controls() }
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
      palette(c, change), color('Text Color', c.fill, value => { c.fill = value; sync() })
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
  const ink = (title, key) => color(title, c[key], set(key))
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
      nodes.push(button('Import Font from Files', () => importFont(select), 'wide', 'Files'), grid)
    }
    if (tab === 'Color') nodes.push(palette(c, v => { c.fill = v; e.controls() }), ink('Text Color', 'fill'))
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
    if (tab === 'Highlight') nodes.push(toggle('Highlight', c.highlight, set('highlight')), ink('Background', 'marker'))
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
