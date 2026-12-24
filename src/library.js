import { all, add, publish, restore, Assets } from './storage.js'
import { blank, dimensions, id, presets, validSize } from './model.js'
import { albumGrid, fonts, loadFonts, thumbnail, upload } from './media.js'
import {
  action, button, busy, confirmAction, el, icon, input, modal, note, options, row, selected, UserError
} from './ui.js'

export function sizes(current, done) {
  const m = modal(current ? 'Resize Canvas' : 'New Project')
  const name = input('Project name', '')
  name.placeholder = 'Untitled'
  name.maxLength = 100
  if (!current) m.body.append(el('label', 'stack', 'Project name', name))
  const width = input('Width in pixels', current?.w ?? 2048, 'number')
  const height = input('Height in pixels', current?.h ?? 2048, 'number')
  const grid = el('div', 'presets')
  const list = options('All ratios and social sizes', [['Custom', ''], ...presets.map(([label, w, h], i) =>
    [label + ' · ' + dimensions(w, h), i])], '', value => {
    if (value !== '') use(Number(value))
  })
  const hint = note('Enter a width and height from 1 to 4096 pixels.')
  const accept = button(current ? 'Apply' : 'Create', () => {
    m.close()
    return done({ w: width.valueAsNumber, h: height.valueAsNumber }, name.value.trim() || 'Untitled')
  }, 'primary')
  function sync() {
    const w = width.valueAsNumber, h = height.valueAsNumber
    const active = presets.findIndex(([, a, b]) => w === a && h === b)
    list.lastChild.value = active < 0 ? '' : active
    for (const [i, b] of [...grid.children].entries()) selected(b, i === active)
    accept.disabled = !validSize(w) || !validSize(h)
    hint.hidden = !accept.disabled
  }
  function use(i) {
    width.value = presets[i][1]
    height.value = presets[i][2]
    sync()
    list.lastChild.value = i
  }
  for (const [i, [label, w, h]] of presets.slice(0, 4).entries()) {
    const b = button(label, () => use(i), 'preset')
    const shape = el('span', 'ratio')
    shape.style.width = 34 * w / Math.max(w, h) + 'px'
    shape.style.height = 34 * h / Math.max(w, h) + 'px'
    b.prepend(shape)
    b.append(note(dimensions(w, h)))
    grid.append(b)
  }
  for (const field of [width, height]) {
    Object.assign(field, { min: 1, max: 4096, step: 1, inputMode: 'numeric', oninput: sync })
  }
  const fields = el('div', 'presets', el('label', 'stack', 'Width (px)', width),
    el('label', 'stack', 'Height (px)', height))
  m.body.append(el('h3', '', 'Canvas size'), grid, list, fields, hint)
  m.foot.append(button('Cancel', m.close), accept)
  sync()
  if (!current) name.focus()
}

function hold(tile, remove) {
  let timer, held = false
  const cancel = () => clearTimeout(timer)
  tile.onpointerdown = event => {
    if (event.button !== 0) return
    held = false
    timer = setTimeout(() => { held = true; remove() }, 550)
  }
  tile.onpointercancel = tile.onpointerleave = tile.onpointerup = cancel
  tile.oncontextmenu = event => event.preventDefault()
  tile.addEventListener('click', event => {
    if (held) event.stopImmediatePropagation()
    held = false
  }, true)
}

export async function home(root, launch, section = 'Projects', album = null) {
  const request = Symbol()
  root.libraryRequest = request
  const projects = section === 'Projects'
  const items = album ? [] : await all(projects ? 'projects' : 'albums')
  if (root.libraryRequest !== request) return
  const show = (tab = section, source) => home(root, launch, tab, source)
  const appIcon = el('img')
  appIcon.src = new URL('./app-icon.svg', import.meta.url)
  appIcon.alt = ''
  appIcon.width = appIcon.height = 32
  appIcon.style.borderRadius = '7px'
  const brand = el('div', 'brand', appIcon, 'Freestyle')
  const tabs = el('nav', 'tabs', ...['Projects', 'Collections'].map(tab =>
    selected(button(tab, () => show(tab), '', tab), tab === section)))
  const title = el('h1', '', album?.title ?? section)
  const heading = el('div', 'row heading', album ? action('Back', () => show()) : null, title)
  const grid = el('div', 'grid')
  const content = el('section', 'gallery', heading)
  async function open(info) {
    await busy('Opening project…', async () => {
      // Pending tab reads cannot replace an editor after navigation.
      root.libraryRequest = null
      await loadFonts()
      const { doc, assets } = await restore(info)
      if (doc.layers.some(l => l.caption && !fonts.has(l.caption.font))) {
        throw new UserError('A font used by this project is missing. Import it again and retry.')
      }
      await launch(info, doc, assets)
    })
  }
  function create() {
    sizes(null, (size, title) => busy('Creating project…', async () => {
      root.libraryRequest = null
      const info = { id: id(), title }
      const doc = blank(size.w, size.h)
      const assets = new Assets()
      await loadFonts()
      await launch(info, doc, assets, true)
    }))
  }
  function collection() {
    const m = modal('New Collection')
    const field = input('Collection name', '')
    field.maxLength = 100
    const save = button('Create', () => busy('Creating collection…', async () => {
      const record = { id: id(), title: field.value.trim(), photos: [], modified: Date.now() }
      await add('albums', record)
      m.close()
      await show(section, record)
    }), 'primary')
    save.disabled = true
    field.oninput = () => { save.disabled = !field.value.trim() }
    m.body.append(el('label', 'stack', 'Collection name', field))
    m.foot.append(button('Cancel', m.close), save)
    field.focus()
  }
  if (album) content.append(albumGrid(album))
  else if (!items.length) {
    const mark = el('img')
    mark.src = new URL('./app-icon.svg', import.meta.url)
    mark.alt = ''
    content.append(el('div', 'empty', mark, el('h2', '', projects ? 'Start your first project' : 'No collections yet'),
      note(projects ? 'Your editable projects will appear here.' :
        'Group photos here to reuse them in your projects.')))
  } else {
    for (const item of items.sort((a, b) => b.modified - a.modified)) {
      const b = button('', () => projects ? open(item) : show(section, item), 'tile')
      const image = item.thumb || item.cover
      const count = item.photos?.length
      b.append(el('div', 'preview', image ? thumbnail(image) : icon('Collection Cover')), el('strong', '', item.title),
        note(projects ? dimensions(item.w, item.h) : count.toLocaleString() + (count === 1 ? ' photo' : ' photos')))
      const wrap = el('article', '', b)
      if (projects) {
        b.append(note(new Date(item.modified).toLocaleString()))
        const remove = () => confirmAction('Delete project?', 'Permanently delete “' + item.title +
          '” and its layers? Downloaded pictures will stay on your device.', 'Delete Project', async () => {
          await busy('Deleting project…', () => publish(item, null))
          await show()
        })
        hold(b, remove)
        wrap.append(action('Delete ' + item.title, remove, 'Delete'))
      }
      grid.append(wrap)
    }
    content.append(grid)
  }
  const label = album ? 'Add Photos' : projects ? 'New Project' : 'New Collection'
  const addAction = album ? () => upload(album, updated => show(section, updated)) : projects ? create : collection
  const cta = button(label, addAction, 'primary create', album ? 'Add Photo' : 'Add')
  root.replaceChildren(el('div', 'library', el('header', 'mast', brand, tabs), content, el('footer', '', cta)))
  root.focus()
}
