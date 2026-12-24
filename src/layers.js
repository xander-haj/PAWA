import { toolStrip } from './tool-strip.js'
import { degrees } from './rotation.js'
import { action, button, choices, color, confirmAction, el, note, options, range, row, strip } from './ui.js'
import { blank, insertPhotos, layer, original, selectedLayer } from './model.js'
import { copy, rad } from './pixels.js'
import { pickImages } from './media.js'
import { blends } from './render.js'
import { sizes } from './library.js'
import { frames } from './art.js'
import { background, collage, enlarge, saveSticker, shape, stickers } from './layout.js'
import { textEntry, format, typeTabs } from './type-tools.js'
import { crop } from './crop.js'
import { effects } from './effects.js'
import { mask, paint } from './paint.js'

const styles = ['Transform', 'Perspective', 'Opacity', 'Blend', 'Shadow', 'Outline', 'Border', 'Corners']
const arrange = ['Duplicate', 'Move Up', 'Move Down', 'Lock', 'Hide', 'Merge Down', 'Delete']
const families = {
  Tools: ['Crop', 'Effects', 'Adjust', 'Resize', 'Curves', 'Blur', 'Tilt Shift', 'Motion'],
  Add: ['Add Photo', 'Text', 'Shape', 'Sticker', 'Draw', 'Background', 'Collage'],
  Style: ['Shadow', 'Outline', 'Border', 'Corners', 'Recolor'],
  Cutout: ['Eraser', 'Restore', 'Free Crop', 'Shape Crop', 'Photo Mask', 'Remove Color', 'Save Sticker'],
  Overlay: ['Photo Overlay', 'Overlays'], Layer: arrange
}
const maskModes = { Eraser: 'Erase', Restore: 'Restore', 'Free Crop': 'Freehand', 'Shape Crop': 'Shape',
  'Photo Mask': 'Photo' }

function allowed(doc, item, name) {
  const i = doc.layers.indexOf(item), below = doc.layers[i-1]
  if (['Unlock', 'Lock', 'Show', 'Hide', 'Duplicate'].includes(name)) return true
  if (item.locked) return false
  if (name === 'Merge Down') return below && !below.hidden && !below.locked && !item.hidden
  if (name === 'Move Up') return i < doc.layers.length - 1
  if (name === 'Move Down') return i > 0
  return true
}

function operate(e, target, name) {
  if (!allowed(e.doc, target, name)) return
  e.edit(doc => {
    const items = doc.layers, i = items.findIndex(l => l.id === target.id)
    const item = items[i]
    if (name === 'Lock' || name === 'Unlock') item.locked = !item.locked
    if (name === 'Hide' || name === 'Show') item.hidden = !item.hidden
    if (name === 'Delete') items.splice(i, 1)
    if ((name === 'Delete' || item.hidden) && doc.selection === item.id) doc.selection = null
    if (name === 'Duplicate') {
      const clone = { ...structuredClone(item), id: crypto.randomUUID(), locked: false }
      items.splice(i+1, 0, clone)
      doc.selection = clone.hidden ? null : clone.id
    }
    if (name === 'Move Up' || name === 'Move Down') {
      items.splice(i, 1)
      items.splice(i + (name === 'Move Up' ? 1 : -1), 0, item)
    }
    if (name === 'Merge Down') {
      const { w, h } = original(doc)
      const pair = blank(w,h)
      pair.background.kind = 'Transparent'
      pair.layers = items.slice(i-1, i+1)
      const merged = layer('Merged', e.assets.put(e.renderer.draw(pair, Math.max(w,h), false, true)))
      merged.extent = Math.max(w,h)/Math.min(w,h)
      items.splice(i-1, 2, merged)
      doc.selection = merged.id
    }
  }, e.list)
}

export function layers(e) {
  const panel = el('div', 'layers', row(el('strong', '', 'Layers'), button('Close', () => command(e, 'Layers'))))
  for (const item of [...e.doc.layers].reverse()) {
    const pick = button(item.caption?.text || item.kind, () => e.select(item.id), 'pick')
    pick.prepend(copy(e.renderer.box(item, 360).image, 80))
    pick.disabled = item.hidden
    pick.setAttribute('aria-pressed', String(item === e.item))
    const b = (label, symbol) => action(label, () => operate(e, item, label), symbol)
    const more = strip()
    more.hidden = true
    for (const name of ['Duplicate', 'Move Up', 'Move Down', 'Merge Down', 'Delete']) {
      const itemButton = button(name, () => operate(e, item, name), name === 'Delete' ? 'danger' : '')
      itemButton.disabled = !allowed(e.doc, item, name)
      more.append(itemButton)
    }
    const line = row(pick, b(item.hidden ? 'Show' : 'Hide', item.hidden ? 'Hide' : 'Show'),
      b(item.locked ? 'Unlock' : 'Lock', item.locked ? 'Locked' : 'Unlock'),
      action('More', () => { more.hidden = !more.hidden }))
    line.draggable = !item.locked
    line.ondragstart = event => event.dataTransfer.setData('text/plain', item.id)
    line.ondragover = event => event.preventDefault()
    line.ondrop = event => {
      event.preventDefault()
      const key = event.dataTransfer.getData('text/plain')
      if (!e.doc.layers.some(l => l.id === key && !l.locked) || key === item.id) return
      e.edit(doc => {
        const to = doc.layers.findIndex(l => l.id === item.id)
        const from = doc.layers.findIndex(l => l.id === key)
        doc.layers.splice(to, 0, ...doc.layers.splice(from, 1))
      }, true)
    }
    panel.append(line, more)
  }
  panel.append(note('Background · ' + e.doc.background.kind))
  return panel
}

export function dock(e) {
  const l = e.item
  let names = ['Tools', 'Add Photo', 'Effects', ...families.Add.slice(1)]
  if (e.doc.layers.length) names.push('Layers')
  if (e.doc.layers.length || e.doc.background.kind !== 'White') names.push('Clear Canvas')
  if (l) {
    names = ['Add']
    if (l.caption) names.push('Edit Text', ...typeTabs, 'Opacity', 'Blend', 'Eraser', 'Mask', 'Save Sticker')
    else {
      if (l.kind === 'Drawing') names.push('Draw')
      if (l.shape) names.push('Shape')
      if (l.kind === 'Sticker') names.push('Recolor')
      names.push('Blend', 'Crop', 'Cutout', 'Effects', 'Adjust', 'Style', 'Transform', 'Perspective', 'Enlarge',
        'Opacity', 'Blur', 'Overlay', 'Retouch', 'Eraser', 'Save Sticker')
    }
    names.push('Layer', 'Layers')
    if (l.locked) names = ['Unlock', 'Layers']
  }
  if (e.family) names = ['Back', ...families[e.family]]
  const group = e.family || l?.locked ? null : !l ? 'Canvas' : l.caption ? 'Text' : 'Photo'
  return toolStrip(group, names, name => command(e, name),
    name => arrange.includes(name) && !allowed(e.doc, l, name))
}

export function command(e, name) {
  const item = e.item
  if (name === 'Layers') {
    e.list = !e.list
    e.family = null
    return e.refresh()
  }
  if (name === 'Back' || families[name] || name === 'Mask') {
    e.family = name === 'Back' ? null : name === 'Mask' ? 'Cutout' : name
    return e.refresh()
  }
  if (name === 'Clear Canvas') return confirmAction('Clear the canvas?',
    'Remove the background and all layers, including locked layers?', 'Clear Canvas',
    () => e.commit(blank(e.doc.w, e.doc.h)))
  if (name === 'Add Photo' || name === 'Photo Overlay') {
    return pickImages(true, photos => e.edit(doc => insertPhotos(doc, photos.map(img => e.assets.put(img)))))
  }
  if (name === 'Text' || name === 'Edit Text') return textEntry(e, name === 'Edit Text' ? item : null)
  if (item?.caption && typeTabs.includes(name)) return format(e, name)
  if (name === 'Sticker') return stickers(e)
  if (name === 'Save Sticker') return saveSticker(e.renderer.box(item, 4096).image)
  if (name === 'Shape') return shape(e, !e.family && item?.shape ? item : null)
  if (name === 'Background') return background(e)
  if (name === 'Collage') return collage(e)
  if (name === 'Resize') return sizes(e.doc, size => e.edit(doc => Object.assign(doc, size)))
  if (name === 'Enlarge') return enlarge(e)
  if (name === 'Draw' || name === 'Retouch') return paint(e, name === 'Retouch', e.family ? null : item)
  if (name === 'Crop') return crop(e)
  if (maskModes[name]) return mask(e, maskModes[name])
  if (arrange.includes(name) || name === 'Unlock') return operate(e, item, name)
  if (styles.includes(name)) return style(e, name)
  const shortcut = ['Curves', 'Tilt Shift', 'Motion'].includes(name)
  effects(e, shortcut ? name === 'Curves' ? 'Adjust' : 'Blur' : name, shortcut ? name : null)
}

function style(e, tab) {
  const doc = structuredClone(e.doc), item = selectedLayer(doc)
  let turn = item.angle, straight = 0
  const refresh = () => e.preview()
  const set = (key, value) => { item[key] = value; refresh() }
  const slider = (label, key, min, max) => range(label, item[key], min, max, v => set(key, v))
  const ink = (name, key) => color(name, item[key], v => set(key, v))
  const angle = el('output', '', degrees(turn))
  const rotate = () => {
    set('angle', turn + rad(straight))
    angle.value = degrees(item.angle)
  }
  function controls() {
    const content = [choices(styles, tab, value => { tab = value; e.controls() })]
    if (tab === 'Transform') content.push(angle, row(
      button('Flip H', () => set('flipX', !item.flipX)), button('Flip V', () => set('flipY', !item.flipY)),
      button('90°', () => { turn += Math.PI/2; rotate() })),
      range('Straighten', straight, -45, 45, v => { straight = v; rotate() }, 0.1),
      slider('Scale', 'extent', Math.min(0.06, item.extent), Math.max(8, item.extent)))
    if (tab === 'Perspective') {
      const list = { Left: [-0.7,0], Right: [0.7,0], Up: [0,0.7], Down: [0,-0.7], Reset: [0,0] }
      content.push(strip(...Object.entries(list).map(([name, pair]) => button(name, () => {
        ;[item.tiltX, item.tiltY] = pair
        e.controls()
      }))), slider('Horizontal', 'tiltX', -1, 1), slider('Vertical', 'tiltY', -1, 1))
    }
    if (tab === 'Blend') content.push(options('Mode', blends, item.blend, v => set('blend', v)),
      slider('Strength', 'strength', 0, 1))
    if (tab === 'Blend' || tab === 'Opacity') content.push(slider('Opacity', 'opacity', 0, 1))
    if (tab === 'Shadow') content.push(ink('Shadow', 'shadowInk'), slider('Opacity', 'shadow', 0, 1),
      slider('Blur', 'blur', 0, 8), slider('Horizontal', 'dx', -12, 12), slider('Vertical', 'dy', -12, 12))
    if (tab === 'Outline') content.push(ink('Outline', 'outlineInk'), slider('Thickness', 'outline', 0, 8))
    if (tab === 'Border') content.push(options('Frame', frames, item.frame, v => set('frame', v)),
      ink('Border', 'borderInk'), slider('Width', 'border', 0, 20))
    if (tab === 'Corners') content.push(slider('Radius', 'rounding', 0, 50))
    return content
  }
  e.open({ title: tab, controls, preview: () => e.show(e.renderer.draw(doc, e.edge)), apply: () => e.commit(doc) })
}
