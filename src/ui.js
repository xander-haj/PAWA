// Shared by the browser and the build. Each value names a bundled SVG mask.
export const icons = {
  Settings: 'settings', Favorite: 'star', Home: 'home', Undo: 'undo', Redo: 'redo', Layers: 'layers', Download: 'export',
  Add: 'plus', 'Add Photo': 'photo-plus', Tools: 'sliders-horizontal', Effects: 'wand-sparkles',
  Text: 'text-format', Shape: 'square-circle', Sticker: 'smile', Draw: 'brush', Background: 'checker',
  Collage: 'layout-grid', 'Clear Canvas': 'trash-2', Back: 'chevron-left', Close: 'x',
  Crop: 'crop', Adjust: 'sliders-horizontal', Resize: 'diagonal', Curves: 'chart',
  Blur: 'drop', 'Tilt Shift': 'filters', Motion: 'wind', 'Edit Text': 'square-pen',
  Font: 'text-format', Color: 'palette', Stroke: 'character', Shadow: 'stack', Size: 'text-size',
  Spacing: 'center-lines', Highlight: 'highlighter', Curve: 'waveform', Styles: 'text-styles',
  Opacity: 'half-circle', Blend: 'concentric', Eraser: 'eraser', Mask: 'squares', 'Save Sticker': 'save-sticker',
  Layer: 'layers-2', Recolor: 'pipette', Cutout: 'scissors', Style: 'palette',
  Transform: 'rotate-object', Perspective: 'skew', Enlarge: 'diagonal', Overlay: 'photo-stack',
  Retouch: 'bandage', Restore: 'brush', 'Free Crop': 'lasso', 'Shape Crop': 'circle-square',
  'Photo Mask': 'photo-frame', 'Remove Color': 'pipette', 'Photo Overlay': 'photo-plus', Overlays: 'sparkles',
  Outline: 'square-dashed', Border: 'inset', Corners: 'rectangle', Duplicate: 'duplicate',
  'Move Up': 'arrow-up', 'Move Down': 'arrow-down', Lock: 'lock', Unlock: 'lock-open', Locked: 'locked',
  Hide: 'eye-off', Show: 'eye', 'Merge Down': 'stack', Delete: 'trash-2', More: 'more',
  Projects: 'layers', Collections: 'collections', Apply: 'check', Rotate: 'clockwise', Files: 'folder',
  'Import Font': 'font-import', 'Collection Cover': 'photo-stack'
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
let descriptionId=0
export function described(control, text) {
  const help=note(text)
  help.id='control-help-'+(++descriptionId)
  control.setAttribute('aria-describedby',help.id)
  return el('div','stack',control,help)
}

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
  let running = false
  b.onclick = async event => {
    if (running) return
    running = true
    try { await action(event) } catch (error) { report(error) }
    finally { running = false }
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
let palettePicker
export function usePalettes(picker) { palettePicker = picker }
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
  const saved = palettePicker && action('Saved colors', () => palettePicker(picker.value, value => {
    picker.value = hex.value = value
    change(value)
  }), 'Color')
  return el('div', 'field', label, row(picker, hex, saved))
}
export function toggle(label, value, change) {
  const field = input(label, '', 'checkbox')
  field.checked = value
  field.onchange = () => change(field.checked)
  return el('label', 'field', label, field)
}

export function modal(title,unlock=false) {
  const dialog = el('dialog')
  dialog.setAttribute('aria-label', title)
  const body = el('div', 'body')
  const foot = el('footer', 'row')
  const close = () => dialog.close()
  const head = el('header', 'row', el('h2', '', title), action('Close', close))
  dialog.append(head, body, foot)
  document.body.append(dialog)
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  if (!unlock && document.body.classList.contains('locked')) {
    window.addEventListener('freestyleunlocked',() => {
      if (dialog.isConnected) dialog.showModal()
    },{once:true})
  } else dialog.showModal()
  return { dialog, body, foot, close, head }
}

export function page(title) {
  const m = modal(title)
  m.dialog.classList.add('settings')
  return m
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
export function report(error, fallback = 'Couldn’t complete this action.') {
  if (error?.name==='AbortError') return
  console.error('Freestyle operation failed')
  if (['NotAllowedError','SecurityError'].includes(error?.name)) fallback='Permission denied. Check browser permissions.'
  const m = modal('Freestyle')
  if (error instanceof UserError) m.body.append(error.message)
  else if (error?.name === 'QuotaExceededError') m.body.append('This site has reached its storage limit.')
  else m.body.append(fallback)
  m.foot.append(button('OK', m.close, 'primary'))
}

export async function waitForUnlock() {
  if (!document.body.classList.contains('locked')) return
  await new Promise(resolve => window.addEventListener('freestyleunlocked',resolve,{once:true}))
}
export async function busy(message, task) {
  await waitForUnlock()
  const d = el('dialog', 'busy', el('span', 'spinner'), message)
  const abort=new AbortController()
  const cancel=button('Cancel',() => { cancel.disabled=true; abort.abort() })
  const seal=() => { cancel.disabled=true }
  if (task.length) d.append(cancel)
  d.setAttribute('role', 'status')
  d.oncancel = event => event.preventDefault()
  document.body.append(d)
  d.showModal()
  try {
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
    abort.signal.throwIfAborted()
    return await task(abort.signal,seal)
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
    await waitForUnlock()
    try { await callback([...field.files]) } catch (error) { report(error, 'Couldn’t process the selected files.') }
  }
  field.click()
}
