import { prefs, readLocal, writeLocal, hexColor } from './preferences.js'
import { reserveNumber } from './storage.js'
import { button, color, el, input, modal, note, options, range, report } from './ui.js'
import { dimensions } from './model.js'
import { encode } from './pixels.js'

export function download(file, name) {
  const link = el('a')
  link.download = name
  link.href = URL.createObjectURL(file)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
export function bytes(n) {
  if (n < 1024) return n.toLocaleString() + ' B'
  return (n < 1048576 ? n / 1024 : n / 1048576).toLocaleString(undefined, {
    maximumFractionDigits: 2
  }) + (n < 1048576 ? ' KB' : ' MB')
}
function filename(title, settings, image) {
  const date = new Date()
  const day = [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n => String(n).padStart(2,'0')).join('-')
  const tokens = { project: title, date: day, width: image.width, height: image.height }
  return settings.pattern.replace(/\{(project|date|width|height)\}/g, (_,k) => tokens[k])
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0,100) || 'Freestyle'
}

export function exportPicture(editor) {
  const m = modal('Download')
  m.dialog.classList.add('settings')
  const { doc } = editor
  const { quality, resolution, backing, pattern, format } = prefs
  const state = { quality, resolution, backing, pattern, format }
  const last = prefs.rememberExport && readLocal('export')
  if (last && ['JPEG','PNG'].includes(last.format) && [100,75,50,25].includes(last.resolution) &&
      Number.isFinite(last.quality) && last.quality >= 1 && last.quality <= 100 && hexColor(last.backing) &&
      typeof last.pattern === 'string' && last.pattern.trim()) Object.assign(state, {
    format: last.format, resolution: last.resolution, quality: last.quality, backing: last.backing, pattern: last.pattern
  })
  const info = note(''), result = note(''), name = input('Filename pattern', state.pattern)
  name.maxLength = 100
  const jpeg = el('div','stack',
    range('JPEG quality', state.quality, 1, 100, value => { state.quality = value; refresh() }, 1),
    color('JPEG backing', state.backing, value => { state.backing = value; refresh() }))
  let pending, timer, version = 0, saving = false
  const accept = button('Download', async () => {
    if (saving || !pending) return
    saving = true
    accept.disabled = true
    m.body.inert = true
    const snapshot = { ...state }
    try {
      const { file, image } = await pending()
      const base = filename(editor.info.title, snapshot, image)
      const ext = snapshot.format === 'JPEG' ? '.jpg' : '.png'
      let count = 1
      if (prefs.number) {
        // Keep Download available even if site storage filled up during autosave.
        try { count = await reserveNumber(base + ext) }
        catch { console.warn('Export numbering unavailable. Using the original filename.') }
      }
      if (!m.dialog.open) return
      download(file, base + (count > 1 ? '-' + count : '') + ext)
      writeLocal('export', snapshot)
      m.close()
    } finally {
      saving = false
      m.body.inert = false
      accept.disabled = false
    }
  }, 'primary')
  function refresh() {
    const token = ++version
    clearTimeout(timer)
    pending = null
    accept.disabled = true
    jpeg.hidden = state.format !== 'JPEG'
    const edge = Math.max(1, Math.round(Math.max(doc.w,doc.h) * state.resolution / 100))
    const scaled = v => Math.max(1, Math.round(v * state.resolution / 100))
    const size = { width:scaled(doc.w), height:scaled(doc.h) }
    info.textContent = dimensions(size.width,size.height)
    result.textContent = ''
    if (state.format === 'Ask every time' || !state.pattern.trim()) return
    const request = { ...state }
    const prepare = async () => {
      const jpg = request.format === 'JPEG'
      const image = editor.renderer.draw(doc, edge, jpg && request.backing, true, size)
      const file = await encode(image, jpg ? 'image/jpeg' : 'image/png', request.quality / 100)
      return { file, image: { width: image.width, height: image.height } }
    }
    if (!prefs.estimate) {
      pending = prepare
      accept.disabled = false
      return
    }
    result.textContent = 'Calculating size…'
    timer = setTimeout(async () => {
      try {
        const ready = prepare()
        pending = () => ready
        const { file, image } = await ready
        if (token !== version) return
        result.textContent = filename(editor.info.title, request, image) + ' · ' + bytes(file.size)
        accept.disabled = false
      } catch (error) {
        if (token === version) { result.textContent = 'Couldn’t prepare image.'; report(error) }
      }
    }, 180)
  }
  name.oninput = () => { state.pattern = name.value; refresh() }
  m.dialog.addEventListener('close', () => { version++; clearTimeout(timer); pending = null })
  m.body.append(options('Format', [['Choose format','Ask every time'],['PNG · Keep transparency','PNG'],'JPEG'],
    state.format, value => { state.format = value; refresh() }),
    options('Resolution', [100,75,50,25].map(n => [n+'%', n]), state.resolution,
      value => { state.resolution = Number(value); refresh() }), info, jpeg,
    el('label','field','Filename pattern',name), note('{project}, {date}, {width}, {height}'), result)
  m.foot.append(button('Cancel', m.close), accept)
  refresh()
}
