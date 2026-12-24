import { sorted } from './preferences.js'
import { budget, id } from './model.js'
import { add, all, appendPhotos, get } from './storage.js'
import { copy, encode, long } from './pixels.js'
import { button, busy, el, modal, note, pickFiles, selected, UserError } from './ui.js'

const formats = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif,image/bmp'
export async function decode(file) {
  if (!file.size || file.size >= 100_000_000) throw new UserError('Select images smaller than 100 MB each.')
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const tag = String.fromCharCode(...head)
  const valid = (head[0] === 255 && head[1] === 216 && head[2] === 255) ||
    tag.startsWith('\x89PNG\r\n\x1a\n') || /^GIF8[79]a|^BM/.test(tag) ||
    (tag.startsWith('RIFF') && tag.slice(8, 12) === 'WEBP') ||
    /^ftyp(avif|avis|heic|heix|mif1|hevc|msf1)/.test(tag.slice(4))
  if (!valid) throw new UserError('Choose a supported photo, such as PNG, JPEG or WebP.')
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return copy(bitmap, Math.min(long(bitmap), 2048))
  } catch {
    throw new UserError('The browser couldn’t decode this photo. Try PNG or JPEG.')
  } finally { bitmap?.close() }
}

export function thumbnail(blob, label = '') {
  const image = el('img')
  image.alt = label
  image.draggable = false
  const url = URL.createObjectURL(blob)
  image.onload = image.onerror = () => URL.revokeObjectURL(url)
  image.src = url
  return image
}
export function upload(album, done) {
  pickFiles(formats, true, files => busy('Adding photos…', async () => {
    const batch = []
    for (const file of files) {
      const image = await decode(file)
      const thumb = await encode(copy(image, Math.min(384, long(image))))
      batch.push({ id: id(), blob: await encode(image), thumb })
    }
    await done(await appendPhotos(album.id, batch))
  }))
}
async function deliver(sources, receive) {
  return busy('Loading photos…', async () => {
    let remaining = budget
    const images = []
    for (const source of sources) {
      const blob = typeof source === 'string' ? (await get('photos', source)).blob : source
      const image = await decode(blob)
      remaining -= image.width * image.height * 4
      if (remaining < 0) throw new UserError('These photos exceed the project memory limit.')
      images.push(image)
    }
    return images
  }).then(receive)
}

export function albumGrid(album, multiple, choose) {
  const grid = el('div', 'grid photos')
  const order = []
  if (!album.photos.length) grid.append(note('No photos yet'))
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const tile = entry.target
      observer.unobserve(tile)
      get('photos', tile.dataset.key).then(photo => tile.prepend(thumbnail(photo.thumb)))
        .catch(() => { tile.textContent = 'Unavailable'; tile.disabled = true })
    }
  })
  for (const [index, key] of album.photos.entries()) {
    const tile = choose ? button('', () => {
      const i = order.indexOf(key)
      if (i >= 0) order.splice(i, 1)
      else {
        if (!multiple) order.length = 0
        order.push(key)
      }
      for (const item of grid.children) {
        const position = order.indexOf(item.dataset.key)
        selected(item, position >= 0)
        item.lastChild.textContent = position < 0 ? '' : String(position + 1)
      }
      choose([...order])
    }, 'photo') : el('div', 'photo')
    tile.dataset.key = key
    tile.setAttribute('aria-label', 'Photo ' + (index + 1))
    tile.append(el('span', 'badge'))
    grid.append(tile)
    observer.observe(tile)
  }
  const cleanup = new MutationObserver(() => {
    if (grid.isConnected) return
    observer.disconnect()
    cleanup.disconnect()
  })
  cleanup.observe(document.body, { childList: true, subtree: true })
  return grid
}

export function pickImages(multiple, receive) {
  const m = modal('Add Photo')
  const files = () => pickFiles(formats, multiple, list => {
    m.close()
    return deliver(list, receive)
  })
  m.body.append(button('Photos or Files', files, 'wide', 'Files'), button('Collections', albums, 'wide', 'Collections'))
  async function albums() {
    const items = await all('albums')
    m.body.replaceChildren()
    m.foot.replaceChildren()
    if (!items.length) m.body.append(note('Create a collection on the Collections tab at Home.'))
    for (const album of sorted(items)) {
      const b = button(album.title, () => browse(album), 'wide')
      if (album.cover) b.prepend(thumbnail(album.cover))
      m.body.append(b)
    }
  }
  function browse(album) {
    let keys = []
    const insert = button('Add Photos', () => {
      m.close()
      return deliver(keys, receive)
    }, 'primary')
    insert.disabled = true
    m.body.replaceChildren(el('h3', '', album.title), albumGrid(album, multiple, next => {
      keys = next
      insert.textContent = keys.length ? 'Add (' + keys.length + ')' : 'Add Photos'
      insert.disabled = !keys.length
    }))
    m.foot.replaceChildren(button('Back', albums), insert)
  }
}

export const fonts = new Map([
  ['System Bold', '700 100px system-ui'], ['Sans Serif', '100px sans-serif'], ['Serif', '100px serif'],
  ['Monospace', '100px monospace'], ['Poster', '900 100px "Avenir Next", Impact, sans-serif'],
  ['Light', '200 100px "Helvetica Neue", sans-serif'], ['Headline', '900 100px Impact, sans-serif'],
  ['Editorial', 'italic bold 100px Georgia, serif'], ['Typewriter', 'bold 100px Courier, monospace'],
  ['Script', 'bold 100px "Snell Roundhand", cursive']
])
export const standardFonts = new Set(fonts.keys())
const registered = new Map()
// FontFace exposes no decoded memory size. Estimate only active faces from their source byte lengths.
export function fontCacheBytes() {
  let total = 0
  for (const entry of registered.values()) total += entry.size
  return total
}
export function clearFontCache() {
  for (const name of registered.keys()) forgetFont(name)
}
export function forgetFont(name) {
  const entry = registered.get(name)
  if (entry) document.fonts.delete(entry.font)
  registered.delete(name)
  if (!standardFonts.has(name)) fonts.delete(name)
}
export async function face(record) {
  if (!/^[-a-f0-9]{36}$/.test(record.id)) throw new UserError('Invalid font record.')
  const family = 'local-' + record.id
  const font = await new FontFace(family, record.bytes).load()
  return () => {
    if (registered.has(record.title)) forgetFont(record.title)
    document.fonts.add(font)
    registered.set(record.title, { font, size:record.bytes.byteLength })
    fonts.set(record.title, '100px "' + family + '"')
  }
}
export async function loadFonts() {
  const records = await all('fonts')
  for (const title of registered.keys()) if (!records.some(r => r.title === title)) forgetFont(title)
  for (const record of records) {
    if (fonts.has(record.title)) continue
    try { (await face(record))() } catch { console.warn('Could not load a saved font.') }
  }
}
export function importFont(receive) {
  pickFiles('.ttf,.otf', false, ([file]) => busy('Importing font…', async () => {
    const invalid = new UserError('Choose a single-face TTF or OTF file up to 20 MB.')
    if (!/\.(ttf|otf)$/i.test(file.name) || file.size > 20_000_000 || file.size < 12) throw invalid
    const bytes = await file.arrayBuffer()
    if (![0x10000, 0x4f54544f, 0x74727565].includes(new DataView(bytes).getUint32(0))) throw invalid
    const record = { id: id(), title: file.name.slice(0, -4), bytes }
    if (!record.title.trim()) throw invalid
    if (fonts.has(record.title)) {
      const previous = (await all('fonts')).find(item => item.title === record.title)
      const saved = previous && new Uint8Array(previous.bytes)
      if (saved?.length === bytes.byteLength && new Uint8Array(bytes).every((v, i) => v === saved[i])) {
        return receive(record.title)
      }
      throw new UserError('This font name is already in use.')
    }
    const register = await face(record).catch(() => { throw invalid })
    await add('fonts', record)
    register()
    await receive(record.title)
  }))
}
