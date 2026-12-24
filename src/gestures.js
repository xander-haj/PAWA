import { degrees } from './rotation.js'
import { clamp, context, rad } from './pixels.js'
import { page, selectedLayer } from './model.js'
import { bounds } from './render.js'
import { layout, resizeText } from './text.js'
import { command } from './layers.js'
import { el, icon, report } from './ui.js'

const delta = (p, q) => ({ x: p.x-q.x, y: p.y-q.y })
const middle = (p, q) => ({ x: (p.x+q.x)/2, y: (p.y+q.y)/2 })
const angle = p => Math.atan2(p.y, p.x)
const length = p => Math.max(1, Math.hypot(p.x,p.y))
function rotate(p, a) {
  return { x: p.x*Math.cos(a) - p.y*Math.sin(a), y: p.x*Math.sin(a) + p.y*Math.cos(a) }
}
function half(box, a) {
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
  return { x: (box.w*c + box.h*s)/2, y: (box.h*c + box.w*s)/2 }
}
function position(node, x, y) {
  node.style.left = x + 'px'
  node.style.top = y + 'px'
}
function handles(box, item) {
  if (item.locked) return {}
  const x = Math.max(30, box.w/2+13), y = Math.max(30, box.h/2+13)
  const points = { Delete: { x: -x, y: -y }, Rotate: { x, y: -y }, Resize: { x, y } }
  if (item.caption) points.Width = { x: box.w/2, y: 0 }
  return points
}

function align(raw, axis, extent, spans, size, min, max, held) {
  if (held?.snap && Math.abs(raw-held.center) <= 10) return held
  let nearest = 15, result
  function add(line, center) {
    const distance = Math.abs(raw - center)
    if (line < 0 || line > size || center < min || center > max || distance >= nearest) return
    nearest = distance
    result = { line, center, snap: distance <= 5 }
  }
  add(size/2, size/2)
  add(0, extent)
  add(size, size-extent)
  for (const span of spans) {
    const mid = span.box[axis], radius = span.half[axis]
    add(mid, mid)
    for (const edge of [mid-radius,mid+radius]) {
      add(edge, edge-extent)
      add(edge, edge+extent)
    }
  }
  return result
}

function reflow(item, base, width, p) {
  const shift = resizeText(item, base, width)*p.unit
  item.x = clamp(base.x + shift*Math.cos(base.angle)/p.w)
  item.y = clamp(base.y + shift*Math.sin(base.angle)/p.h)
}

export function gestures(e) {
  const desk = e.desk
  const angleLabel = el('output', 'rotation')
  angleLabel.hidden = true
  desk.append(angleLabel)
  function displayTurn(value) {
    angleLabel.value = degrees(value)
    angleLabel.hidden = false
    return value
  }
  let hide
  e.showKeyboardAngle = () => {
    displayTurn(e.item.angle)
    hide = setTimeout(() => { if (!fingers.size) angleLabel.hidden = true }, 1100)
  }
  const fingers = new Map()
  let start, base, item, handle, moved, tracking, guides = {}, spans, initial, pinch
  desk.tabIndex = 0
  desk.setAttribute('aria-label', 'Canvas · ' + (e.item?.caption?.text || e.item?.kind || 'No layer selected'))
  const rect = () => e.paper.getBoundingClientRect()
  const client = event => ({ x: event.clientX, y: event.clientY })
  function viewport({ scale, x, y }) {
    e.viewport = { scale, x, y }
    desk.style.setProperty('--zoom', scale)
    desk.style.setProperty('--pan-x', x * 100 / scale + '%')
    desk.style.setProperty('--pan-y', y * 100 / scale + '%')
  }
  viewport(e.viewport)
  // The paper and control overlay share geometry. Keep pointer positions in client space as both move.
  function zoom(from, to, ratio, origin) {
    const scale = clamp(origin.scale * ratio, 0.25, 8)
    const limit = Math.max(0, (scale - 1) / 2)
    const shift = (axis, extent, edge) => {
      const anchor = (from[axis] - edge) / extent - 0.5
      const pan = origin[axis] + (to[axis] - from[axis]) * origin.scale / extent
      return clamp(pan + (origin.scale - scale) * anchor, -limit, limit)
    }
    viewport({ scale, x: shift('x', origin.width, origin.left), y: shift('y', origin.height, origin.top) })
    e.decorate()
  }
  const origin = () => {
    const { width, height, left, top } = rect()
    return { ...e.viewport, width, height, left, top }
  }
  function wheel(event) {
    if (!event.ctrlKey || fingers.size || !e.paper.firstChild) return
    event.preventDefault()
    zoom(client(event), client(event), Math.exp(-event.deltaY * 0.01), origin())
  }
  desk.addEventListener('wheel', wheel, { passive: false })
  const point = event => ({ x: event.clientX-rect().left, y: event.clientY-rect().top })
  const board = () => page(e.doc, rect().width, rect().height)
  const box = l => bounds(l, e.renderer.box(l, e.edge), board())
  const inside = p => p.x >= 0 && p.y >= 0 && p.x <= rect().width && p.y <= rect().height
  function hit(p) {
    if (!inside(p)) return
    return e.doc.layers.findLast(l => {
      if (l.hidden || !l.opacity) return false
      const b = box(l), local = rotate(delta(p,b), -l.angle)
      if (Math.abs(local.x) > Math.max(18,b.w/2) || Math.abs(local.y) > Math.max(18,b.h/2)) return false
      if (l.caption || b.w < 36 || b.h < 36) return true
      const { image } = e.renderer.box(l, e.edge)
      const x = (local.x/(b.w + 2*b.margin) + 0.5)*image.width
      const y = (local.y/(b.h + 2*b.margin) + 0.5)*image.height
      return context(image).getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3] > 4
    })
  }
  function control(p) {
    if (!e.item) return
    const b = box(e.item), local = rotate(delta(p, b), -e.item.angle)
    let best = 22, found
    for (const [name, pos] of Object.entries(handles(b, e.item))) {
      const d = length(delta(local,pos))
      if (d <= best) { best = d; found = name }
    }
    return found
  }
  e.decorate = () => {
    e.overlay.replaceChildren()
    const active = selectedLayer(e.transient || e.doc)
    if (!active) return
    const b = box(active), outline = el('div', 'selection')
    position(outline, b.x, b.y)
    outline.style.width = b.w + 'px'
    outline.style.height = b.h + 'px'
    outline.style.transform = 'translate(-50%,-50%) rotate(' + active.angle + 'rad)'
    for (const [name, pos] of Object.entries(handles(b, active))) {
      const symbol = name === 'Delete' ? 'Close' : name
      const grip = el('div', 'grip ' + name, name === 'Width' ? null : icon(symbol))
      position(grip, b.w/2 + pos.x, b.h/2 + pos.y)
      outline.append(grip)
    }
    e.overlay.append(outline)
    for (const [axis, guide] of Object.entries(guides)) {
      if (!guide) continue
      const line = el('div', 'guide ' + axis + (guide.snap ? ' snap' : ''))
      if (axis === 'angle') {
        for (const a of [guide.line, guide.line + Math.PI/2]) {
          const ray = line.cloneNode()
          position(ray, b.x, b.y)
          ray.style.width = 2 * Math.hypot(rect().width, rect().height) + 'px'
          ray.style.transform = 'translate(-50%,-50%) rotate(' + a + 'rad)'
          e.overlay.append(ray)
        }
        continue
      }
      position(line, axis === 'x' ? guide.line : 0, axis === 'y' ? guide.line : 0)
      e.overlay.append(line)
    }
  }
  function rebase() {
    angleLabel.hidden = true
    start = [...fingers.values()]
    tracking = false
    base = item && structuredClone(item)
    spans = null
    guides = {}
  }
  desk.onpointerdown = event => {
    if (event.button || fingers.size >= 2 || !e.paper.firstChild) return
    desk.setPointerCapture(event.pointerId)
    desk.focus({ preventScroll: true })
    const p = point(event)
    fingers.set(event.pointerId, client(event))
    if (fingers.size === 1) {
      initial = p
      moved = false
      handle = control(p)
      const touched = hit(p)
      let target = handle ? e.item : touched
      if (touched && e.item && !e.item.locked) {
        const b = box(e.item), local = rotate(delta(p,b), -e.item.angle)
        if (Math.abs(local.x) < b.w/2 && Math.abs(local.y) < b.h/2) target = e.item
      }
      item = target && structuredClone(target)
    } else {
      pinch = origin()
      item = null
      e.tap = null
      e.transient = null
      e.preview()
      moved = true
      handle = null
    }
    rebase()
  }

  function neighbors() {
    const size = rect()
    if (!spans) {
      spans = []
      for (const other of e.doc.layers) {
        if (other.hidden || !other.opacity || other.id === item.id) continue
        const ob = box(other), r = half(ob, other.angle)
        if (ob.x+r.x < 0 || ob.y+r.y < 0 || ob.x-r.x > size.width || ob.y-r.y > size.height) continue
        spans.push({ box: ob, half: r, angle: other.angle })
      }
    }
    return spans
  }
  function turn(raw) {
    if (!e.alignmentEnabled) return displayTurn(raw)
    const quarter = Math.PI/2
    const delta = a => a - raw - quarter * Math.round((a - raw) / quarter)
    const old = guides.angle
    const held = old?.snap && Math.abs(delta(old.line)) <= rad(5)
    const targets = [0, quarter/2, ...neighbors().map(n => n.angle)]
    const target = held ? old.line : targets.reduce((a,b) => Math.abs(delta(a)) <= Math.abs(delta(b)) ? a : b)
    const distance = Math.abs(delta(target)), line = raw + delta(target)
    const snap = held || distance <= rad(2.5)
    if (snap && !held) navigator.vibrate?.(8)
    guides.angle = distance <= rad(8) ? { line, snap } : null
    return displayTurn(snap ? line : raw)
  }
  function move(b, shift) {
    const size = rect(), radius = half(b,item.angle), pg = board()
    for (const axis of ['x', 'y']) {
      const raw = b[axis] + shift[axis], extent = axis === 'x' ? pg.w : pg.h
      const old = guides[axis]
      const next = e.alignmentEnabled && align(raw, axis, radius[axis], neighbors(),
        axis === 'x' ? size.width : size.height, pg[axis], pg[axis]+extent, old)
      if (next?.snap && !old?.snap) navigator.vibrate?.(8)
      guides[axis] = next
      item[axis] = clamp(((next?.snap ? next.center : raw) - pg[axis])/extent)
    }
  }

  function trackPair(p, q) {
    const before = delta(start[1], start[0]), after = delta(q,p)
    const span = length(before), from = middle(...start), to = middle(p,q)
    const twist = angle(after) - angle(before)
    // Once a pinch or pan begins, incidental wrist rotation cannot edit the selection.
    if (!pinch.mode) {
      if (!e.item || e.item.locked || Math.abs(length(after)-span) >= Math.max(3,span*0.04)) {
        pinch.mode = 'zoom'
      } else if (Math.abs(Math.atan2(Math.sin(twist), Math.cos(twist))) >= rad(6)) {
        pinch.mode = 'rotate'
        item = structuredClone(e.item)
      } else if (length(delta(to,from)) >= Math.max(5,span*0.08)) {
        pinch.mode = 'zoom'
      } else return
    }
    if (pinch.mode === 'zoom') return zoom(from, to, length(after)/span, pinch)
    item.angle = turn(e.item.angle + twist)
    previewLayer()
  }
  function previewLayer() {
    e.transient = { ...e.doc, selection: item.id, layers: e.doc.layers.map(l => l.id === item.id ? item : l) }
    e.preview()
  }
  desk.onpointermove = event => {
    if (!fingers.has(event.pointerId)) return
    fingers.set(event.pointerId, client(event))
    const [p,q] = fingers.values()
    if (pinch) {
      if (q) trackPair(p,q)
      return
    }
    const shift = delta(p,start[0])
    if (!q && !tracking && length(shift) < 2) return
    tracking = true
    moved = true
    e.tap = null
    if (!item || item.locked || handle === 'Delete') return
    const pg = board(), b = box(base)
    const scale = factor => { item.extent = clamp(base.extent*factor, Math.min(base.extent, 0.06), 8192) }
    if (handle === 'Width') {
      const text = layout(base.caption)
      const width = text.width + rotate(shift, -base.angle).x*text.max/(base.extent*pg.unit)
      reflow(item, base, width, pg)
    } else if (handle) {
      const from = delta(initial,b), to = delta(point(event),b)
      if (handle === 'Resize') scale(length(to)/length(from))
      else item.angle = turn(base.angle + angle(to)-angle(from))
    } else move(b,shift)
    previewLayer()
  }

  function reset() {
    angleLabel.hidden = true
    pinch = null
    fingers.clear()
    e.transient = null
    handle = null
    guides = {}
    e.preview()
  }
  desk.onpointercancel = () => { e.tap = null; reset() }
  desk.onpointerup = event => {
    if (!fingers.has(event.pointerId)) return
    fingers.delete(event.pointerId)
    if (fingers.size) {
      rebase()
      e.decorate()
      return
    }
    const draft = e.transient, kind = handle, previous = e.tap
    e.tap = null
    reset()
    try {
      if (moved) {
        if (draft) e.commit(draft)
        return
      }
      if (kind === 'Delete') return command(e, 'Delete')
      if (kind) return
      const target = hit(initial)
      if (!target && inside(initial)) return command(e, e.family === 'Tools' ? 'Back' : 'Background')
      if (target?.caption && target === e.item && !target.locked) {
        const now = performance.now()
        if (previous?.id === target.id && now-previous.time < 400 && length(delta(initial, previous.p)) < 30) {
          return command(e, 'Edit Text')
        }
        e.tap = { id: target.id, time: now, p: initial }
      }
      e.select(target?.id || null)
    } catch (error) { report(error) }
  }
  desk.onkeydown = event => {
    if (event.key === 'Escape') return e.select(null)
    if (!e.item || e.item.locked) return
    const key = event.key
    if (key === 'Delete') return command(e, 'Delete')
    if (key === 'Enter' && e.item.caption) return command(e, 'Edit Text')
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','r','[',']'].includes(key)) return
    event.preventDefault()
    e.edit((doc, l) => {
      if (key === 'ArrowLeft') l.x = clamp(l.x-0.025)
      if (key === 'ArrowRight') l.x = clamp(l.x+0.025)
      if (key === 'ArrowUp') l.y = clamp(l.y-0.025)
      if (key === 'ArrowDown') l.y = clamp(l.y+0.025)
      if (key === 'r') l.angle += rad(15)
      if (['+','=','-'].includes(key)) l.extent = clamp(l.extent*(key === '-' ? 1/1.1 : 1.1), 0.001, 8192)
      if (l.caption && ['[',']'].includes(key)) {
        reflow(l, e.item, layout(l.caption).width*(key === '[' ? 0.9 : 1.1), page(doc))
      }
    })
    // Committing an edit replaces this gesture handler and its degree label.
    if (key === 'r') e.showKeyboardAngle()
  }
  return () => {
    e.showKeyboardAngle = null
    clearTimeout(hide)
    angleLabel.remove()
    desk.removeEventListener('wheel', wheel)
    for (const key of ['--zoom','--pan-x','--pan-y']) desk.style.removeProperty(key)
    fingers.clear()
    e.transient = null
    e.decorate = null
  }
}
