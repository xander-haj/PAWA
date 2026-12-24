import { assetsOf, budget, id, validate } from './model.js'
import { snapshotLibrary, importLibrary } from './storage.js'
import { standardFonts, face, loadFonts } from './media.js'
import { validStyle, hexColor } from './preferences.js'
import { groups } from './filters.js'
import { frames, figures } from './art.js'
import { blends } from './render.js'
import { UserError } from './ui.js'
import { download } from './export.js'

const format = 'Freestyle-Web-1'
const check = ok => { if (!ok) throw new UserError('Invalid or incomplete Freestyle web backup.') }
const allowed = (n, low, high) => Number.isFinite(n) && n >= low && n <= high
const validName = name => typeof name === 'string' && name.trim() && name.length <= 256

// A length-prefixed manifest references byte ranges in a single Blob. Images stay binary throughout.
export async function backup() {
  const { projects, documents, fonts } = await snapshotLibrary()
  const parts = [], required = new Set()

  function append(data) {
    const size = data.size ?? data.byteLength
    parts.push(data)
    return size
  }
  const entries = new Map(documents.map(entry => [entry.id,entry]))
  const manifest = { format, projects: [], fonts: [] }
  for (const info of projects) {
    if (info.deleted) continue
    const entry = entries.get(info.id)
    check(entry?.revision === info.revision && entry.version === 1)
    const { doc, blobs } = entry
    recipe(doc)
    for (const layer of doc.layers) {
      if (layer.caption && !standardFonts.has(layer.caption.font)) required.add(layer.caption.font)
    }
    const assets = [...assetsOf(doc)].map(key => [key, append(blobs.get(key))])
    manifest.projects.push({ title: info.title, created: info.created ?? info.modified,
      doc, assets, thumb: append(info.thumb) })
  }
  for (const font of fonts) {
    if (required.has(font.title)) manifest.fonts.push({ title: font.title, size: append(font.bytes) })
  }
  if (manifest.fonts.length !== required.size) throw new UserError('A project font is missing. Import it before backing up.')
  if (!manifest.projects.length) throw new UserError('There are no active projects to back up.')
  const json = new TextEncoder().encode(JSON.stringify(manifest))
  check(json.length <= 64000000)
  const header = new DataView(new ArrayBuffer(4))
  header.setUint32(0, json.length)
  download(new Blob([header, json, ...parts]), 'Freestyle-web.freestyle')
}

function recipe(doc) {
  validate(doc)
  const bg = doc.background
  check(['White','Transparent','Color','Texture','Pattern','Photo'].includes(bg.kind))
  check(bg.kind !== 'Photo' || bg.asset)
  check(allowed(bg.scale,0.2,3) && hexColor(bg.color) && hexColor(bg.detail))
  for (const layer of doc.layers) {
    const { caption, geometry, bounds, shape } = layer
    check(validName(layer.kind) && [layer.asset,caption,shape].filter(Boolean).length === 1)
    check([layer.x,layer.y,layer.extent,layer.opacity].every(Number.isFinite))
    check(validName(layer.id) && blends.includes(layer.blend) && frames.includes(layer.frame))
    check(allowed(layer.outline,0,8) && allowed(layer.border,0,20) && allowed(layer.rounding,0,50))
    check(allowed(layer.shadow,0,1) && allowed(layer.blur,0,8) && allowed(layer.dx,-12,12) && allowed(layer.dy,-12,12))
    check(allowed(layer.tiltX,-1,1) && allowed(layer.tiltY,-1,1) && allowed(layer.strength,0,1))
    check([layer.shadowInk,layer.outlineInk,layer.borderInk].every(hexColor))
    check(geometry && [0,1,2,3].includes(geometry.turns) && allowed(geometry.angle,-45,45) &&
      allowed(geometry.horizontal,-1,1) && allowed(geometry.vertical,-1,1))
    if (bounds) check([bounds.x,bounds.y,bounds.w,bounds.h].every(n => allowed(n,0,1)))
    if (caption) check(validStyle(caption) && (caption.wrap == null || allowed(caption.wrap,1,250000)))
    if (shape) check(hexColor(shape.fill) && hexColor(shape.outline) &&
      figures.includes(shape.figure) && allowed(shape.ratio,0.3,3) && allowed(shape.width,0,16))
  }
  const effects = Object.values(groups).flat()
  for (const item of [doc,bg,...doc.layers]) {
    for (const effect of item.effects) {
      check(effects.includes(effect.name) && [effect.first,effect.second].every(hexColor))
      check([effect.amount,effect.hue,effect.saturation,effect.lightness].every(n => allowed(n,-1,1)))
      check([effect.x,effect.y,effect.strength,effect.tolerance].every(n => allowed(n,0,1)))
      check(effect.curves.length === 4 && effect.curves.every(c => c.length === 5 && c.every(n => allowed(n,0,1))))
    }
  }
}

export async function restoreBackup(file) {
  check(file.size > 4)
  const length = new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0)
  let offset = 4 + length
  check(length <= 64000000 && offset <= file.size)
  const manifest = JSON.parse(await file.slice(4,offset).text(), (key,value) => {
    check(!['__proto__','constructor','prototype'].includes(key))
    return value
  })
  check(manifest?.format === format && Array.isArray(manifest.projects) && manifest.projects.length &&
    Array.isArray(manifest.fonts))
  function take(size, type) {
    check(Number.isSafeInteger(size) && size > 0 && offset + size <= file.size)
    offset += size
    return file.slice(offset-size, offset, type)
  }
  async function image(size, thumb = false) {
    const blob = take(size, thumb ? 'image/jpeg' : 'image/png')
    const header = new DataView(await blob.slice(0,24).arrayBuffer())
    if (thumb) check(header.getUint16(0) === 0xffd8 && size < 2000000)
    else check(size <= 100000000 && header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a &&
      header.getUint32(12) === 0x49484452 && header.getUint32(16) <= 4096 && header.getUint32(20) <= 4096)
    const decoded = await createImageBitmap(blob)
    const { width, height } = decoded
    decoded.close()
    check(Math.max(width,height) <= (thumb ? 360 : 4096))
    return { blob, cost: width * height * 4 }
  }
  const projects = [], fonts = [], required = new Set()
  for (const { title, created, doc, assets, thumb } of manifest.projects) {
    check(validName(title) && Number.isFinite(created) && Array.isArray(assets))
    recipe(doc)
    const keys = assetsOf(doc), blobs = new Map()
    let remaining = budget
    for (const [key, size] of assets) {
      check(validName(key) && keys.delete(key))
      const { blob, cost } = await image(size)
      remaining -= cost
      check(remaining >= 0)
      blobs.set(key, blob)
    }
    check(!keys.size)
    for (const l of doc.layers) if (l.caption && !standardFonts.has(l.caption.font)) required.add(l.caption.font)
    const identity = { id: id(), revision: id() }
    projects.push({
      info: { ...identity, title, created, modified: Date.now(), w: doc.w, h: doc.h, thumb: (await image(thumb,true)).blob },
      entry: { ...identity, version: 1, doc: { ...doc, selection: null }, blobs }
    })
  }
  for (const { title, size } of manifest.fonts) {
    check(required.has(title) && size <= 20000000 && !fonts.some(f => f.title === title))
    const bytes = await take(size).arrayBuffer()
    check([0x10000,0x4f54544f,0x74727565].includes(new DataView(bytes).getUint32(0)))
    const record = { id: id(), title, bytes }
    await face(record)
    fonts.push(record)
  }
  check(offset === file.size)
  await importLibrary(projects, fonts, required)
  await loadFonts()
  return projects.length
}
