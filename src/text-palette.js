import { button, el, input, modal, note, row, selected, strip, UserError } from './ui.js'
import { openTextPicker } from './text-color-picker.js'

import { setting, saveSettings, remember as persist } from './library-db.js'
const fixed = ['#ffffff', '#000000']
const isColor = value => typeof value === 'string' && /^#[a-f0-9]{6}$/.test(value)
function recentColors() {
  const saved = setting('recent',[])
  return [...new Set(saved.filter(value => isColor(value) && !fixed.includes(value)))].slice(0,24)
}
function remember(value) {
  const recent = recentColors()
  if (!isColor(value) || fixed.includes(value) || recent[0] === value) return
  persist('recent',[value,...recent.filter(color => color !== value)].slice(0,24))
}

// Re-read before each save so adding a color does not replace a previously saved set from another tab.
export function readSets() {
  try {
    const sets = structuredClone(setting('sets',[]))
    if (Array.isArray(sets) && sets.every(set => typeof set?.name === 'string' && set.name.trim() &&
      Array.isArray(set.colors) && set.colors.every(isColor))) {
      return sets.sort((a,b) => a.name.localeCompare(b.name))
    }
  } catch {
    throw new UserError('Couldn’t read color sets. Check storage for this site.')
  }
  throw new UserError('The saved color sets could not be read.')
}

function save(name, value, create) {
  const sets = readSets()
  const set = sets.find(entry => entry.name.toLowerCase() === name.toLowerCase())
  if (create && set) throw new UserError('A set with that name already exists. Choose it from the list.')
  if (set) {
    if (set.colors.includes(value)) return
    set.colors.push(value)
  } else sets.push({ name, colors: [value] })
  return writeSets(sets)
}

function addToSet(value, done) {
  const sets = readSets()
  const m = modal('Add to Set')
  const name = input('New set name', '')
  name.maxLength=256
  name.placeholder = 'New set name'
  const sample = el('span', 'color-sample')
  sample.style.backgroundColor = value
  async function add(key, create) {
    await save(key, value, create)
    m.close()
    done?.()
  }
  const create = button('Create', () => add(name.value.trim(), true), 'accent')
  create.disabled = true
  name.oninput = () => { create.disabled = !name.value.trim() }
  name.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) create.click()
  }
  m.body.append(row(sample, value.toUpperCase()), row(name, create))
  for (const entry of sets) {
    const saved = entry.colors.includes(value)
    const b = button(entry.name, () => add(entry.name, false), 'wide', saved ? 'Apply' : 'Add')
    b.disabled = saved
    if (saved) b.setAttribute('aria-label', entry.name + ', already saved')
    m.body.append(b)
  }
  if (!sets.length) name.focus()
}

function dot(value, current, choose) {
  const label = value === '#ffffff' ? 'White' : value === '#000000' ? 'Black' : value.toUpperCase()
  const b = selected(button(label, () => choose(value), 'only swatch'), value === current)
  b.style.setProperty('--fill', value)
  b.dataset.color = value
  return b
}

function savedColors(value, choose) {
  const sets = readSets()
  const list = el('div', 'saved-colors')
  if (!sets.length) list.append(note('Use Add to Set to save this color in a new set.'))
  for (const set of sets) {
    const colors = set.colors.map(hex => dot(hex, value, choose))
    list.append(el('h3', '', set.name), el('div', 'color-set', ...colors))
  }
  return list
}

export function textPalette(title, initial, change, typing = false) {
  let value = initial.toLowerCase()
  const palette = el('div', 'text-palette')
  const history = strip()
  const wheel = button('Choose ' + title, () => {
    const before = value
    openTextPicker(title, value, preview, () => {
      if (before !== value) remember(value)
      paint()
    }, savedColors, addToSet)
  }, 'only color-wheel')
  const pinned = fixed.map(hex => dot(hex, value, pick))
  function preview(hex) {
    value = hex
    change(hex)
  }
  function paint() {
    wheel.style.setProperty('--fill', value)
    wheel.title = title + ' · ' + value.toUpperCase()
    for (const b of pinned) selected(b, b.dataset.color === value)
    history.replaceChildren(...recentColors().map(hex => dot(hex, value, pick)))
    history.scrollLeft = 0
  }
  function pick(hex) {
    const keyboard = history.contains(document.activeElement)
    preview(hex)
    remember(hex)
    paint()
    if (keyboard) history.firstChild?.focus({ preventScroll: true })
  }
  const dots = el('div', 'color-dots', wheel, ...pinned, history)
  if (typing) dots.onmousedown = event => event.preventDefault()
  palette.append(dots)
  if (!typing) palette.append(button('Add to Set', () => addToSet(value), 'accent', 'Add'))
  paint()
  return palette
}

export function chooseSaved(current, choose) {
  const m = modal('Saved colors')
  m.body.append(savedColors(current, value => { choose(value); m.close() }),
    button('Add to Set', () => { m.close(); addToSet(current.toLowerCase()) }, 'wide', 'Add'))
}
export function validateSets(sets) {
  if (!Array.isArray(sets) || sets.length>4096 || !sets.every(s => typeof s?.name === 'string' &&
      s.name.trim() && s.name.length<=256 && Array.isArray(s.colors) && s.colors.length<=4096 && s.colors.every(isColor))) throw new UserError('Invalid color sets.')
  return sets
}
export function writeSets(sets) {
  return saveSettings({sets:validateSets(sets)})
}
export function clearRecent() {
  return saveSettings({recent:[]})
}
export function addColor(value, done) { addToSet(value, done) }
