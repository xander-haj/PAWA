import { button, el, input, modal, range, row, selected, report } from './ui.js'
import { clamp, rgb } from './pixels.js'

const hex = channels => '#' + channels.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')
function hsv(hue, saturation, brightness) {
  const channel = offset => {
    const n = (hue*6 + offset) % 6
    return 255*brightness*(1 - saturation*clamp(Math.min(n, 4-n)))
  }
  return hex([channel(5), channel(3), channel(1)])
}

function grid(current, choose) {
  const table = el('div', 'color-table')
  const hues = [194, 215, 257, 286, 338, 9, 24, 41, 49, 58, 67, 94]
  for (let y = 0; y < 10; y++) {
    for (const [x, hue] of hues.entries()) {
      const value = y ? hsv(hue/360, clamp((10-y)/5), clamp(0.2+y*0.16)) : hsv(0, 0, 1-x/11)
      const tile = button(value.toUpperCase(), () => choose(value), 'only tile-color')
      tile.dataset.color = value
      tile.style.backgroundColor = value
      table.append(selected(tile, value === current))
    }
  }
  return table
}

function spectrum(current, choose) {
  const [r,g,b] = rgb(current)
  const high = Math.max(r,g,b), delta = high - Math.min(r,g,b)
  const hue = !delta ? 0 : high === r ? (g-b)/delta : high === g ? 2+(b-r)/delta : 4+(r-g)/delta
  let x = ((hue+6)%6)/6
  let y = high && delta < high ? delta/(2*high) : 1-high/510
  const marker = el('span', 'color-marker')
  const area = el('div', 'color-spectrum', marker)
  area.tabIndex = 0
  area.setAttribute('role', 'slider')
  area.setAttribute('aria-label', 'Color spectrum. Left and right adjust hue. Up and down adjust shade.')
  area.setAttribute('aria-valuemax', '360')
  function position(value) {
    marker.style.left = x*100 + '%'
    marker.style.top = y*100 + '%'
    marker.style.backgroundColor = value
    area.setAttribute('aria-valuenow', String(Math.round(x*360)))
    area.setAttribute('aria-valuetext', value.toUpperCase())
  }
  function update() {
    const value = hsv(x, clamp(y*2), clamp(2-2*y))
    position(value)
    choose(value)
  }
  function track(event) {
    const box = area.getBoundingClientRect()
    x = clamp((event.clientX - box.left)/box.width)
    y = clamp((event.clientY - box.top)/box.height)
    update()
  }
  area.onpointerdown = event => {
    if (!event.isPrimary || event.button) return
    area.setPointerCapture(event.pointerId)
    track(event)
  }
  area.onpointermove = event => {
    if (area.hasPointerCapture(event.pointerId)) track(event)
  }
  area.onkeydown = event => {
    const step = event.shiftKey ? 0.05 : 0.005
    if (event.key === 'ArrowLeft') x = clamp(x-step)
    else if (event.key === 'ArrowRight') x = clamp(x+step)
    else if (event.key === 'ArrowUp') y = clamp(y-step)
    else if (event.key === 'ArrowDown') y = clamp(y+step)
    else if (event.key === 'Home') x = 0
    else if (event.key === 'End') x = 1
    else return
    event.preventDefault()
    update()
  }
  position(current)
  return area
}

function sliders(current, choose) {
  const channels = rgb(current)
  const system = input('System colors', current, 'color')
  const field = input('Hex color', current.toUpperCase())
  field.className = 'hex'
  field.pattern = '#?[0-9a-fA-F]{6}'
  field.spellcheck = false
  const controls = ['Red','Green','Blue'].map((name,i) => range(name, channels[i], 0, 255, value => {
    channels[i] = value
    system.value = hex(channels)
    field.value = system.value.toUpperCase()
    choose(system.value)
  }, 1))
  function update(value) {
    rgb(value).forEach((v,i) => {
      channels[i] = v
      controls[i].querySelector('input').value = v
      controls[i].querySelector('output').value = v.toLocaleString()
    })
    choose(value)
  }
  system.oninput = () => {
    field.value = system.value.toUpperCase()
    update(system.value)
  }
  field.oninput = () => {
    if (!/^#?[0-9a-f]{6}$/i.test(field.value)) return
    system.value = '#' + field.value.slice(-6).toLowerCase()
    update(system.value)
  }
  field.onblur = () => { field.value = hex(channels).toUpperCase() }
  return el('div', 'stack', ...controls, el('div', 'field', 'Hex', row(system, field)))
}

export function openTextPicker(title, initial, preview, finish, savedColors, addToSet) {
  let value = initial
  const m = modal(title)
  m.dialog.classList.add('text-color-picker')
  const tabs = el('div', 'tabs')
  const content = el('div', 'picker-content')
  const sample = el('span', 'color-sample')
  const code = el('span', 'color-code')
  function reflect() {
    sample.style.backgroundColor = value
    code.textContent = value.toUpperCase()
    for (const node of content.querySelectorAll('[data-color]')) selected(node, node.dataset.color === value)
  }
  function choose(hex) {
    value = hex
    reflect()
    preview(hex)
  }
  const views = { Grid: grid, Spectrum: spectrum, Sliders: sliders, Sets: savedColors }
  function show(name) {
    const view = views[name](value, choose)
    content.replaceChildren(view)
    for (const b of tabs.children) selected(b, b.textContent === name)
  }
  for (const name of Object.keys(views)) tabs.append(button(name, () => show(name)))
  const add = button('Add to Set', () => addToSet(value, () => {
    try { show('Sets') } catch (error) { report(error) }
  }), 'accent', 'Add')
  m.body.append(tabs, content)
  m.foot.append(row(sample, code), add)
  m.dialog.addEventListener('close', finish, { once: true })
  show('Grid')
  reflect()
}
