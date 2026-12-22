// Imported by the build as well as the browser. Only the referenced Lucide SVGs ship.
export const icons = {
  Home: 'house', Undo: 'undo-2', Redo: 'redo-2', Layers: 'layers', Download: 'download',
  Add: 'plus', 'Add Photo': 'image-plus', Tools: 'sliders-horizontal', Effects: 'wand-sparkles',
  Text: 'type', Shape: 'shapes', Sticker: 'sticker', Draw: 'paintbrush', Background: 'palette',
  Collage: 'layout-grid', 'Clear Canvas': 'trash-2', Back: 'chevron-left', Close: 'x',
  Crop: 'crop', Adjust: 'sliders-horizontal', Resize: 'expand', Curves: 'chart-spline',
  Blur: 'droplets', 'Tilt Shift': 'focus', Motion: 'wind', 'Edit Text': 'square-pen',
  Font: 'type', Color: 'palette', Stroke: 'pen-tool', Shadow: 'copy', Size: 'scaling',
  Spacing: 'move-horizontal', Highlight: 'highlighter', Curve: 'waves', Styles: 'type',
  Opacity: 'contrast', Blend: 'blend', Eraser: 'eraser', Mask: 'scan', 'Save Sticker': 'badge-plus',
  Layer: 'layers-2', Recolor: 'pipette', Cutout: 'scissors', Style: 'paint-bucket',
  Transform: 'rotate-cw', Perspective: 'box', Enlarge: 'maximize-2', Overlay: 'images',
  Retouch: 'bandage', Restore: 'brush', 'Free Crop': 'lasso', 'Shape Crop': 'shapes',
  'Photo Mask': 'image', 'Remove Color': 'pipette', 'Photo Overlay': 'image-plus', Overlays: 'sparkles',
  Outline: 'square-dashed', Border: 'square', Corners: 'radius', Duplicate: 'copy-plus',
  'Move Up': 'arrow-up', 'Move Down': 'arrow-down', Lock: 'lock', Unlock: 'lock-open',
  Hide: 'eye-off', Show: 'eye', 'Merge Down': 'combine', Delete: 'trash-2', More: 'ellipsis',
  Projects: 'layers', Collections: 'images', Apply: 'check', Rotate: 'rotate-cw', Files: 'folder-open'
}

export function el(tag, className = '', ...children) {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children.filter(child => child != null))
  return node
}

export const row = (...children) => el('div', 'row', ...children)
export const strip = (...children) => el('div', 'strip', ...children)
export const note = message => el('p', 'note', message)
export const selected = (node, active) => {
  node.setAttribute('aria-pressed', String(active))
  return node
}
export function icon(name) {
  const mark = el('span', 'icon')
  mark.setAttribute('aria-hidden', 'true')
  const url = new URL('./icons/' + icons[name] + '.svg', import.meta.url)
  mark.style.setProperty('--icon', 'url("' + url.href + '")')
  return mark
}

export function button(label, action, cls = '', symbol) {
  const b = el('button', cls)
  b.type = 'button'
  if (symbol) b.append(icon(symbol))
  if (cls.includes('only')) {
    b.setAttribute('aria-label', label)
    b.title = label
  } else b.append(label)
  b.onclick = async event => {
    try { await action(event) } catch (error) { report(error) }
  }
  return b
}

export const action = (label, fn, symbol = label) => button(label, fn, 'only', symbol)

export function input(label, value, type = 'text') {
  const field = el('input')
  field.type = type
  field.setAttribute('aria-label', label)
  field.value = value
  return field
}
export function options(label, choices, current, change) {
  const select = el('select')
  select.setAttribute('aria-label', label)
  for (const choice of choices) {
    const [name, value] = Array.isArray(choice) ? choice : [choice, choice]
    select.add(new Option(name, value))
  }
  select.value = current
  select.onchange = () => change(select.value)
  return el('label', 'field', label, select)
}

export function choices(items, value, change) {
  const group = strip(...items.map(name => selected(button(name, () => change(name)), name === value)))
  requestAnimationFrame(() => {
    const item = group.querySelector('[aria-pressed=true]')
    if (item) group.scrollLeft = item.offsetLeft - (group.clientWidth - item.offsetWidth) / 2
  })
  return group
}

export function range(label, value, min, max, change, step = 0.01) {
  const slider = input(label, '', 'range')
  Object.assign(slider, { min, max, step, value })
  const output = el('output', '', Number(value).toLocaleString())
  slider.oninput = () => {
    output.value = slider.valueAsNumber.toLocaleString()
    change(slider.valueAsNumber)
  }
  return el('label', 'knob', el('span', '', label), slider, output)
}
export function color(label, value, change) {
  const picker = input(label, value, 'color')
  const hex = input(label + ' hex', value)
  hex.className = 'hex'
  hex.maxLength = 7
  hex.pattern = '#?[a-fA-F0-9]{6}'
  picker.oninput = () => change(hex.value = picker.value)
  hex.oninput = () => {
    if (/^#?[a-f\d]{6}$/i.test(hex.value)) change(picker.value = '#' + hex.value.slice(-6))
  }
  hex.onblur = () => { hex.value = picker.value }
  return el('div', 'field', label, row(picker, hex))
}
export function toggle(label, value, change) {
  const field = input(label, '', 'checkbox')
  field.checked = value
  field.onchange = () => change(field.checked)
  return el('label', 'field', label, field)
}

export function modal(title) {
  const dialog = el('dialog')
  dialog.setAttribute('aria-label', title)
  const body = el('div', 'body')
  const foot = el('footer', 'row')
  const close = () => dialog.close()
  const head = el('header', 'row', el('h2', '', title), action('Close', close))
  dialog.append(head, body, foot)
  document.body.append(dialog)
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  dialog.showModal()
  return { dialog, body, foot, close, head }
}

export function confirmAction(title, message, label, accept) {
  const m = modal(title)
  m.body.append(message)
  m.foot.append(button('Cancel', m.close), button(label, () => {
    m.close()
    return accept()
  }, 'danger'))
  m.foot.firstChild.focus()
}

export class UserError extends Error {}
export function report(error) {
  console.error('Freestyle', new Date().toISOString(), error?.name)
  const m = modal('Freestyle')
  const fallback = 'Couldn’t complete this action. Check storage and try again.'
  m.body.append(error instanceof UserError ? error.message : fallback)
  m.foot.append(button('OK', m.close, 'primary'))
}

export async function busy(message, task) {
  const d = el('dialog', 'busy', el('span', 'spinner'), message)
  d.setAttribute('role', 'status')
  d.oncancel = event => event.preventDefault()
  document.body.append(d)
  d.showModal()
  try {
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
    return await task()
  } finally {
    d.close()
    d.remove()
  }
}

export function pickFiles(accept, multiple, callback) {
  const field = el('input')
  Object.assign(field, { type: 'file', accept, multiple })
  field.onchange = async () => {
    if (!field.files.length) return
    try { await callback([...field.files]) } catch (error) { report(error) }
  }
  field.click()
}
