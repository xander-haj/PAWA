import { projectPage, get } from './library-db.js'
import { appIcon } from './appearance.js'
import { prefs, sorted, readLocal, writeLocal, projectTitle } from './preferences.js'
import { settings } from './settings.js'
import { all, add, discard, restore, Assets } from './storage.js'
import { blank, dimensions, id, presets, validSize } from './model.js'
import { albumGrid, fonts, loadFonts, thumbnail, upload } from './media.js'
import {
  action, button, busy, confirmAction, el, icon, input, modal, note, options, row, selected, report, UserError
} from './ui.js'

export function sizes(current, done) {
  const m = modal(current ? 'Resize Canvas' : 'New Project')
  const name = input('Project name', '')
  const fallback = projectTitle()
  name.placeholder = fallback
  const remembered = prefs.rememberSize && readLocal('size')
  const initial = remembered && validSize(remembered.w) && validSize(remembered.h) ? remembered : prefs
  const sizes = [...presets.slice(0,4), ...prefs.presets.map(p => [p.name, p.w, p.h]), ...presets.slice(4)]
  name.maxLength = 100
  if (!current) m.body.append(el('label', 'stack', 'Project name', name))
  const width = input('Width in pixels', current?.w ?? initial.w, 'number')
  const height = input('Height in pixels', current?.h ?? initial.h, 'number')
  const grid = el('div', 'presets')
  const list = options('All ratios and social sizes', [['Custom', ''], ...sizes.map(([label, w, h], i) =>
    [label + ' · ' + dimensions(w, h), i])], '', value => {
    if (value !== '') use(Number(value))
  })
  const hint = note('Enter a width and height from 1 to 4096 pixels.')
  const accept = button(current ? 'Apply' : 'Create', () => {
    m.close()
    return done({ w: width.valueAsNumber, h: height.valueAsNumber }, name.value.trim() || fallback)
  }, 'primary')
  function sync() {
    const w = width.valueAsNumber, h = height.valueAsNumber
    const active = sizes.findIndex(([, a, b]) => w === a && h === b)
    list.lastChild.value = active < 0 ? '' : active
    for (const [i, b] of [...grid.children].entries()) selected(b, i === active)
    accept.disabled = !validSize(w) || !validSize(h)
    hint.hidden = !accept.disabled
  }
  function use(i) {
    width.value = sizes[i][1]
    height.value = sizes[i][2]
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

export async function home(root, launch, section = 'Projects', album = null, resume = false, pageNumber = 1) {
  const request = Symbol()
  root.libraryRequest = request
  const projects = section === 'Projects'
  const result = projects ? await projectPage(prefs.sort,pageNumber) : null
  const items = album ? [] : projects ? result.items : await all('albums')
  if (root.libraryRequest !== request) return
  writeLocal('tab', section)
  const show = (tab = section, source) => home(root, launch, tab, source, false, tab===section ? result?.page : 1)
  const mark = appIcon(el('img'))
  mark.alt = ''
  mark.width = mark.height = 32
  mark.style.borderRadius = '7px'
  const brand = el('div', 'brand', mark, 'Freestyle')
  const tabs = el('nav', 'tabs', ...['Projects', 'Collections'].map(tab =>
    selected(button(tab, () => show(tab), '', tab), tab === section)))
  const title = el('h1', '', album?.title ?? section)
  const heading = el('div', 'row heading', album ? action('Back', () => show()) : null, title)
  const grid = el('div', 'grid')
  const content = el('section', 'gallery', heading)
  async function open(info) {
    await busy('Opening project…', async signal => {
      // Pending tab reads cannot replace an editor after navigation.
      root.libraryRequest = null
      const { doc, assets } = await restore(info,signal)
      try { await loadFonts(doc,signal); signal.throwIfAborted() }
      catch (error) { assets.discardExcept([]); throw error }
      if (doc.layers.some(l => l.caption && !fonts.has(l.caption.font))) {
        assets.discardExcept([])
        throw new UserError('A font used by this project is missing. Import it again and retry.')
      }
      await launch(info, doc, assets)
      writeLocal('last', info.id)
    })
  }
  if (resume && prefs.resume) {
    const key = readLocal('last')
    const recent = key ? await get('projects',key) : null
    if (recent && !recent.deleted) {
      try { await open(recent); return }
      catch (error) { await show(); report(error); return }
    }
  }
  function create() {
    sizes(null, (size, title) => busy('Creating project…', async () => {
      root.libraryRequest = null
      const info = { id: id(), title }
      const doc = blank(size.w, size.h)
      if (prefs.background === 'Transparent') doc.background.kind = 'Transparent'
      if (['Custom','Black'].includes(prefs.background)) {
        doc.background.kind = 'Color'
        doc.background.color = prefs.background === 'Black' ? '#000000' : prefs.paper
      }
      const assets = new Assets()
      await loadFonts(doc)
      await launch(info, doc, assets, true)
      writeLocal('last', info.id)
      writeLocal('size', size)
    }))
  }
  function collection() {
    const m = modal('New Collection')
    const field = input('Collection name', '')
    field.maxLength = 100
    const save = button('Create', () => busy('Creating collection…', async () => {
      const record = { id: id(), title: field.value.trim(), photos: [], created: Date.now(), modified: Date.now() }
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
  const visible = items.filter(item => !item.deleted)
  if (result?.unreadable) content.append(note('Some project previews could not be read. '+
    'Reload before editing. Saved data has been left in place.'))
  if (album) content.append(albumGrid(album))
  else if (!visible.length && !result?.unreadable) {
    const mark = appIcon(el('img'))
    mark.alt = ''
    content.append(el('div', 'empty', mark, el('h2', '', projects ? 'Start your first project' : 'No collections yet'),
      note(projects ? 'Your editable projects will appear here.' :
        'Group photos here to reuse them in your projects.')))
  } else {
    for (const item of projects ? visible : sorted(visible)) {
      const b = button('', () => projects ? open(item) : show(section, item), 'tile')
      const image = item.thumb || item.cover
      const count = item.photos?.length
      b.append(el('div', 'preview', image ? thumbnail(image) : icon('Collection Cover')))
      b.setAttribute('aria-label', item.title)
      if (!projects || prefs.names) b.append(el('strong', '', item.title))
      if (projects && prefs.dimensions) b.append(note(dimensions(item.w, item.h)))
      if (!projects) b.append(note(count.toLocaleString() + (count === 1 ? ' photo' : ' photos')))
      const wrap = el('article', '', b)
      if (projects) {
        if (prefs.dates) b.append(note(new Date(item.modified).toLocaleString()))
        const perform = async () => {
          await busy('Deleting project…', () => discard(item, prefs.retention))
          await show()
        }
        const remove = () => {
          if (!prefs.confirm) return perform()
          const action = prefs.retention ? 'Move to Recently Deleted for ' + prefs.retention + ' days' :
            'Permanently delete this project and its layers'
          confirmAction('Delete “' + item.title + '”?', action + '?', 'Delete Project', perform)
        }
        hold(b, () => Promise.resolve(remove()).catch(report))
        wrap.append(action('Delete ' + item.title, remove, 'Delete'))
      }
      grid.append(wrap)
    }
    if (result?.pages>1) {
      const go = n => home(root,launch,section,null,false,n)
      const prev = button('Previous',() => go(result.page-1))
      const next = button('Next',() => go(result.page+1))
      prev.disabled=result.page===1
      next.disabled=result.page===result.pages
      const label = el('span','note','Page '+result.page+' of '+result.pages)
      label.setAttribute('role','status')
      const nav=el('nav','row pager',prev,label,next)
      nav.setAttribute('aria-label','Project pages')
      content.append(nav)
    }
    content.append(grid)
  }
  const label = album ? 'Add Photos' : projects ? 'New Project' : 'New Collection'
  const addAction = album ? () => upload(album, updated => show(section, updated)) : projects ? create : collection
  const cta = button(label, addAction, 'primary create', album ? 'Add Photo' : 'Add')
  root.replaceChildren(el('div', 'library', el('header', 'mast', brand, tabs, action('Settings', () => settings(() => show(section, album)))),
    content, el('footer', '', cta)))
  root.focus()
}
