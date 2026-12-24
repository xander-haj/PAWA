import { clamp } from './pixels.js'
import { UserError } from './ui.js'

export const presets = [
  ['Square', 2048, 2048], ['Portrait', 1080, 1350], ['Story', 1080, 1920], ['Landscape', 1920, 1080],
  ['3:4', 1536, 2048], ['4:3', 2048, 1536], ['2:3', 1200, 1800], ['3:2', 1800, 1200],
  ['5:4', 1350, 1080], ['Instagram Square', 1080, 1080], ['Instagram 4:5', 1080, 1350],
  ['Instagram Wide', 1080, 566], ['Stories / Reels 9:16', 1080, 1920], ['Facebook Post', 1200, 630],
  ['Facebook Cover', 820, 312], ['Pinterest', 1000, 1500], ['X Post', 1600, 900], ['X Header', 1500, 500],
  ['YouTube 16:9', 1920, 1080], ['YouTube Cover', 2560, 1440]
]
export const dimensions = (w, h) => w.toLocaleString() + ' × ' + h.toLocaleString() + ' px'
export const id = () => crypto.randomUUID()
export const budget = 192 * 1024 * 1024
export const validSize = n => Number.isInteger(n) && n >= 1 && n <= 4096
export const selectedLayer = doc => doc.layers.find(l => l.id === doc.selection)
export const fullRect = (w, h) => ({ x: 0, y: 0, w, h })
export const frame = doc => doc.trim?.rect ?? fullRect(doc.w, doc.h)
export const original = doc => doc.trim ?? doc
export const geometry = () => ({ turns: 0, flipX: false, flipY: false, angle: 0, horizontal: 0, vertical: 0 })
export const blank = (w, h) => ({
  w, h, layers: [], selection: null, effects: [], trim: null,
  background: { kind: 'White', color: '#ffffff', detail: '#555555', tile: 'Dots', scale: 1, effects: [] }
})

export function layer(kind, asset) {
  return {
    id: id(), asset, kind, x: 0.5, y: 0.5, extent: 0.7, angle: 0, crop: null, geometry: geometry(),
    locked: false, hidden: false, opacity: 1, strength: 1, blend: 'Normal', effects: [],
    flipX: false, flipY: false, tiltX: 0, tiltY: 0, rounding: 0, outline: 0, outlineInk: '#ffffff',
    border: 0, borderInk: '#000000', borderAlpha: 1, frame: 'Plain', shadow: 0,
    shadowInk: '#000000', blur: 2, dx: 1, dy: 1
  }
}

// The trim is a window on the original page. Every layer uses that same coordinate system.
export function page(doc, width = doc.w, height = doc.h) {
  const r = frame(doc), base = original(doc)
  const w = width * base.w / r.w, h = height * base.h / r.h
  return { x: -r.x * width / r.w, y: -r.y * height / r.h, w, h, unit: Math.min(w, h) }
}
export function place(doc, item, x = 0.5, y = 0.5, extent = 0.7) {
  const p = page(doc)
  item.x = clamp((doc.w * x - p.x) / p.w)
  item.y = clamp((doc.h * y - p.y) / p.h)
  item.extent = clamp(extent * Math.min(doc.w, doc.h) / p.unit, 0.001, 8192)
}
export function insert(doc, item, extent, offset = 0) {
  place(doc, item, 0.5 + offset, 0.5 + offset, extent)
  doc.layers.push(item)
  doc.selection = item.id
  return item
}
export function insertPhotos(doc, keys) {
  const first = !doc.layers.length && ['White', 'Transparent'].includes(doc.background.kind)
  keys.forEach((key, i) => {
    const offset = (i % 5 - Math.min(4, keys.length - 1) / 2) * 0.05
    insert(doc, layer('Photo', key), 0.7, offset)
  })
  if (first) doc.selection = null
}
export function assetsOf(doc) {
  const keys = new Set()
  for (const item of [doc, doc.background, ...doc.layers]) {
    if (item.asset) keys.add(item.asset)
    if (item.mask) keys.add(item.mask)
    for (const fx of item.effects) if (fx.mask) keys.add(fx.mask)
  }
  return keys
}

export function validate(doc) {
  const validRect = (r, w, h) => r && [r.x,r.y,r.w,r.h].every(Number.isFinite) &&
    r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x + r.w <= w && r.y + r.h <= h
  const invalid = () => { throw new UserError('This project has invalid layer or canvas data.') }
  if (!validSize(doc.w) || !validSize(doc.h) || !Array.isArray(doc.layers)) invalid()
  const base = original(doc)
  if (!validSize(base.w) || !validSize(base.h) || !validRect(frame(doc), base.w, base.h)) invalid()
  if (doc.trim && (!doc.trim.rect || !Object.values(doc.trim.rect).every(Number.isInteger))) invalid()
  if (doc.layers.length>2048 || new Set(doc.layers.map(l => l.id)).size !== doc.layers.length) invalid()
  for (const l of doc.layers) {
    if (!(l.extent >= 0.001 && l.extent <= 8192 && l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1)) invalid()
    if (!Number.isFinite(l.angle) || !(l.opacity >= 0 && l.opacity <= 1)) invalid()
    if (l.crop && !validRect(l.crop, 4096, 4096)) invalid()
    if (l.caption && (typeof l.caption.text!=='string' || !l.caption.text.trim() || l.caption.text.length > 1024)) invalid()
    if (!(l.asset || l.caption || l.shape)) invalid()
  }
  for (const item of [doc, doc.background, ...doc.layers]) {
    if (!Array.isArray(item.effects) || item.effects.length>256) invalid()
    for (const fx of item.effects) {
      if (!(Math.abs(fx.amount) <= 1 && fx.strength >= 0 && fx.strength <= 1)) invalid()
      if (fx.shiftEdge !== undefined && (!Number.isFinite(fx.shiftEdge) || Math.abs(fx.shiftEdge) > 3)) invalid()
    }
  }
}
