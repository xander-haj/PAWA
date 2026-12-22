import { clamp } from './pixels.js'
import { oriented, source, transform } from './geometry.js'
import { dimensions, frame, fullRect, geometry, original, presets } from './model.js'
import { button, choices, el, range, strip } from './ui.js'

function integral(r, size) {
  const x = clamp(Math.floor(r.x), 0, size.w-1), y = clamp(Math.floor(r.y), 0, size.h-1)
  return { x, y, w: clamp(Math.ceil(r.x+r.w)-x,1,size.w-x), h: clamp(Math.ceil(r.y+r.h)-y,1,size.h-y) }
}
function resize(r, x, y, dx, dy, size, ratio, minimum) {
  if (!x && !y) {
    return { ...r, x: clamp(r.x+dx,0,size.w-r.w), y: clamp(r.y+dy,0,size.h-r.h) }
  }
  const cx = r.x+r.w/2, cy = r.y+r.h/2
  const maxW = !x ? 2*Math.min(cx,size.w-cx) : x < 0 ? r.x+r.w : size.w-r.x
  const maxH = !y ? 2*Math.min(cy,size.h-cy) : y < 0 ? r.y+r.h : size.h-r.y
  let w = clamp(r.w+x*dx, Math.min(minimum,r.w), maxW)
  let h = clamp(r.h+y*dy, Math.min(minimum,r.h), maxH)
  if (ratio) {
    const request = !y || (x && Math.abs(dx) >= Math.abs(dy*ratio)) ? w : h*ratio
    w = Math.min(maxW, maxH*ratio, Math.max(request, Math.min(r.w,minimum*Math.max(1,ratio))))
    h = w/ratio
  }
  return { w, h, x: !x ? cx-w/2 : x < 0 ? r.x+r.w-w : r.x, y: !y ? cy-h/2 : y < 0 ? r.y+r.h-h : r.y }
}

export function crop(e) {
  const item = e.item, base = original(e.doc)
  const image = item && source(item,e.assets)
  let g = item ? structuredClone(item.geometry) : geometry()
  const size = () => image ? oriented(image,g) : base
  const full = () => fullRect(size().w,size().h)
  let r = item ? item.crop || full() : frame(e.doc)
  const old = r
  let ratio = 0, preset = 'Free', tab = 'Crop'
  const box = el('div', 'crop-box')
  const reset = button('Reset', () => {
    g = geometry()
    r = full()
    free()
    e.controls()
  })
  function free() { ratio = 0; preset = 'Free' }
  function turn(dir) {
    const { w,h } = size()
    const x = dir > 0 ? h-r.y-r.h : r.y
    const y = dir > 0 ? r.x : w-r.x-r.w
    r = { x, y, w: r.h, h: r.w }
    g = { ...g, turns: (g.turns+dir+4)%4, flipX: g.flipY, flipY: g.flipX,
      horizontal: -dir*g.vertical, vertical: dir*g.horizontal }
    free()
    e.controls()
  }
  function mirror(horizontal) {
    g.angle *= -1
    if (horizontal) {
      r = { ...r, x: size().w-r.x-r.w }
      g.flipX = !g.flipX
      g.horizontal *= -1
    } else {
      r = { ...r, y: size().h-r.y-r.h }
      g.flipY = !g.flipY
      g.vertical *= -1
    }
    e.preview()
  }
  function showGrid() {
    const { w,h } = size(), pixels = integral(r,size())
    reset.textContent = 'Reset · ' + dimensions(pixels.w,pixels.h)
    Object.assign(box.style, { left: r.x/w*100+'%', top: r.y/h*100+'%', width: r.w/w*100+'%', height: r.h/h*100+'%' })
  }
  function mount() {
    e.overlay.classList.add('cropping')
    e.overlay.append(box)
    box.replaceChildren()
    for (const x of [-1,0,1]) for (const y of [-1,0,1]) {
      if (!x && !y) continue
      const grip = el('span', 'crop-grip')
      grip.style.left = (x+1)*50 + '%'
      grip.style.top = (y+1)*50 + '%'
      grip.dataset.x = x
      grip.dataset.y = y
      grip.style.cursor = (x ? y ? x === y ? 'nwse' : 'nesw' : 'ew' : 'ns') + '-resize'
      box.append(grip)
    }
    let drag
    e.desk.onpointerdown = event => {
      if (drag || !box.contains(event.target)) return
      e.desk.setPointerCapture(event.pointerId)
      const { x,y } = event.target.dataset
      drag = { id: event.pointerId, x: +x || 0, y: +y || 0, start: event, r }
    }
    e.desk.onpointermove = event => {
      if (drag?.id !== event.pointerId) return
      const scale = e.paper.getBoundingClientRect().width/size().w
      r = resize(drag.r,drag.x,drag.y,(event.clientX-drag.start.clientX)/scale,
        (event.clientY-drag.start.clientY)/scale,size(),ratio,48/scale)
      showGrid()
    }
    e.desk.onpointerup = e.desk.onpointercancel = event => {
      if (event.pointerId !== drag?.id) return
      if (event.type === 'pointercancel') r = drag.r
      drag = null
      e.controls()
    }
    return () => e.overlay.classList.remove('cropping')
  }
  function controls() {
    const nodes = [reset]
    if (item) nodes.push(choices(['Crop','Rotate','Perspective'],tab,v => { tab = v; e.controls() }))
    const knob = (label,key,limit,step) => range(label,g[key],-limit,limit,v => { g[key] = v; e.preview() },step)
    if (tab === 'Perspective') return [...nodes,knob('Horizontal','horizontal',1),knob('Vertical','vertical',1)]
    if (item) nodes.push(knob('Straighten','angle',45,0.1))
    if (tab === 'Rotate') return [...nodes,strip(button('Left',() => turn(-1)),button('Right',() => turn(1)),
      button('Flip H',() => mirror(true)),button('Flip V',() => mirror(false)))]
    nodes.push(choices(['Free',...presets.map(p => p[0])],preset,name => {
      const choice = presets.find(p => p[0] === name)
      if (choice) {
        const { w,h } = size()
        ratio = choice[1]/choice[2]
        preset = name
        const width = Math.min(w,h*ratio), height = width/ratio
        r = { x: (w-width)/2, y: (h-height)/2, w: width, h: height }
      } else free()
      e.controls()
    }))
    const fine = el('details', '', el('summary', '', 'Crop edges'))
    const edges = [['Left',-1,0],['Right',1,0],['Top',0,-1],['Bottom',0,1]]
    for (const [label,x,y] of edges) {
      const value = () => x ? r.x + (x>0 ? r.w : 0) : r.y + (y>0 ? r.h : 0)
      fine.append(range(label,Math.round(value()),0,x ? size().w : size().h,v => {
        const d = v-value()
        r = resize(r,x,y,d,d,size(),ratio,1)
        showGrid()
      },1))
    }
    fine.onchange = () => { e.controls(); e.panel.querySelector('details').open = true }
    return [...nodes,fine]
  }
  e.open({ title: 'Crop', controls, mount, preview() {
    if (item) e.show(transform(image,g,1280))
    else e.show(e.renderer.draw({ ...e.doc, w: base.w, h: base.h, trim: null },1280))
    showGrid()
  }, apply() {
    const pixels = integral(r,size())
    e.edit((doc,l) => {
      if (l) {
        l.extent = clamp(l.extent*Math.max(pixels.w,pixels.h)/Math.max(old.w,old.h), Math.min(0.06,l.extent),8192)
        l.crop = pixels
        l.geometry = g
      } else {
        doc.trim = pixels.w === base.w && pixels.h === base.h ? null : { w: base.w, h: base.h, rect: pixels }
        doc.w = pixels.w
        doc.h = pixels.h
      }
    })
  } })
}
