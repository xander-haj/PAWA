import { prefs } from './preferences.js'
import { canvas, clamp, context, copy, cover, long, morphology, read, unit } from './pixels.js'
import { baseImage } from './render.js'
import { filter } from './filters.js'
import { soften } from './blur.js'
import { figure, figures } from './art.js'
import { raw } from './geometry.js'
import { fullRect, geometry, insert, layer, page } from './model.js'
import { brush, draw, editPixels, pathOf, retouch, tips } from './brush.js'
import { pickImages } from './media.js'
import { button, choices, color, el, note, range, row, strip } from './ui.js'

function pad(e, settings, mode, anchor, finish) {
  let points = [], pointer
  const trace = el('canvas', 'trace')
  e.overlay.append(trace)
  const position = event => {
    const r = e.paper.getBoundingClientRect()
    return { x: clamp((event.clientX-r.left)/r.width)*trace.width,
      y: clamp((event.clientY-r.top)/r.height)*trace.height }
  }
  function render() {
    const image = e.paper.firstChild
    if (!image) return
    trace.width = image.width
    trace.height = image.height
    const ctx = context(trace), p = anchor()
    const scale = trace.width / Math.max(1,e.paper.clientWidth)
    if (p && mode() === 'Clone') {
      ctx.strokeStyle = '#ff6ed1'
      ctx.lineWidth = 2*scale
      ctx.stroke(figure('Circle',p.x-8*scale,p.y-8*scale,16*scale,16*scale))
    }
    if (!points.length) return
    const size = unit(image)*settings.size/100
    ctx.lineCap = ctx.lineJoin = 'round'
    const outline = mode() === 'Freehand'
    ctx.lineWidth = outline ? 2*scale : Math.max(1,size)
    ctx.strokeStyle = mode() === 'Erase' ? prefs.accent : settings.color
    ctx.globalAlpha = 0.58
    ctx.stroke(pathOf(points))
    if (outline) return
    const last = points.at(-1)
    ctx.lineWidth = scale
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'white'
    ctx.stroke(figure('Circle',last.x-size/2,last.y-size/2,size,size))
  }
  e.desk.onpointerdown = event => {
    if (pointer != null || event.button || !e.paper.contains(event.target) || ['Photo','Shape'].includes(mode())) return
    pointer = event.pointerId
    e.desk.setPointerCapture(pointer)
    render()
    points = [position(event)]
    render()
  }
  e.desk.onpointermove = event => {
    if (pointer !== event.pointerId) return
    points.push(position(event))
    render()
  }
  e.desk.onpointerup = e.desk.onpointercancel = event => {
    if (pointer !== event.pointerId) return
    const stroke = points
    pointer = null
    points = []
    if (event.type === 'pointerup') finish(stroke)
    render()
  }
  return render
}

export function paint(e, advanced, item) {
  const settings = brush(), history = []
  let image = item ? raw(item,e.assets) : canvas(e.doc.w,e.doc.h)
  const tools = advanced ? retouch : tips
  const capacity = clamp(Math.floor(48000000/(image.width*image.height*4)),1,12)
  let tool = tools[0], anchor, render
  if (advanced) settings.color = '#ffffff'
  function finish(points) {
    if (tool === 'Clone' && !anchor) anchor = points[0]
    else {
      const result = advanced ? editPixels(image,points,tool,anchor,settings) : draw(image,points,tool,settings)
      history.push(image)
      if (history.length > capacity) history.shift()
      image = result
    }
    e.controls()
  }
  function controls() {
    const undo = button('Undo Stroke', () => { image = history.pop(); e.controls() })
    undo.disabled = !history.length
    const bar = row(undo)
    if (tool === 'Clone') bar.append(anchor ? button('Pick Source', () => { anchor = null; e.controls() }) :
      note('Tap a source, then paint.'))
    const nodes = [choices(tools,tool,v => { tool = v; e.controls() }),bar]
    if (!advanced && tool !== 'Erase') nodes.push(color('Brush',settings.color,v => { settings.color = v }))
    if (tool !== 'Fill') nodes.push(range('Size',settings.size,advanced ? 0.5 : 0.3,48,v => { settings.size = v }))
    if (['Clone','Pen','Erase'].includes(tool)) {
      nodes.push(range('Hardness',settings.hardness,0,1,v => { settings.hardness = v }))
    }
    nodes.push(range(advanced ? 'Strength' : 'Opacity',settings.opacity,0,1,v => { settings.opacity = v }))
    return nodes
  }
  e.open({
    title: advanced ? 'Retouch & Stretch' : 'Draw', controls,
    mount() { render = pad(e,settings,() => tool,() => anchor,finish) },
    preview() { e.show(image); render() },
    apply() {
      e.edit((doc, current) => {
        const key = e.assets.put(image)
        if (!item) insert(doc,layer('Drawing',key),long(image)/unit(image))
        else {
          Object.assign(current, { asset: key, geometry: geometry(), crop: null })
          delete current.shape
        }
      })
    }
  })
}

function opaqueBounds(image) {
  const { width: w, height: h, data } = read(image)
  let left = w, right = 0, top = h, bottom = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!data[(y*w+x)*4+3]) continue
    left = Math.min(left,x)
    right = Math.max(right,x+1)
    top = Math.min(top,y)
    bottom = Math.max(bottom,y+1)
  }
  if (!right) return fullRect(1,1)
  return { x: left/w, y: top/h, w: (right-left)/w, h: (bottom-top)/h }
}
function trim(item, alpha, p) {
  const a = item.bounds || fullRect(1,1), b = opaqueBounds(alpha)
  const { width: w, height: h } = alpha
  const before = Math.max(a.w*w,a.h*h), after = Math.max(b.w*w,b.h*h)
  const factor = item.extent*p.unit/before
  const dx = (b.x-a.x+(b.w-a.w)/2)*w*factor*(item.flipX ? -1 : 1)
  const dy = (b.y-a.y+(b.h-a.h)/2)*h*factor*(item.flipY ? -1 : 1)
  item.x = clamp(item.x+(dx*Math.cos(item.angle)-dy*Math.sin(item.angle))/p.w)
  item.y = clamp(item.y+(dx*Math.sin(item.angle)+dy*Math.cos(item.angle))/p.h)
  item.extent = clamp(item.extent*after/before,0.001,8192)
  item.bounds = b
}

function luminance(image) {
  const pixels = read(image), data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    data[i+3] *= (data[i]*0.2126+data[i+1]*0.7152+data[i+2]*0.0722)/255
    data[i] = data[i+1] = data[i+2] = 255
  }
  context(image).putImageData(pixels,0,0)
  return image
}

export function mask(e, initial, selective) {
  const image = selective ? copy(selective.image,Math.min(long(selective.image),1536)) :
    filter(baseImage(e.item,e.assets,1536).image,e.item.effects,e.assets)
  const { width: w, height: h } = image
  const settings = { ...brush(), color: '#ffffff' }, history = []
  let mode = initial, feather = 0, edge = 0, render
  const solid = () => {
    const result = canvas(w,h), ctx = context(result)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0,0,w,h)
    return result
  }
  let alpha = solid()
  const saved = selective ? selective.initial : e.item.mask
  if (saved) {
    alpha = canvas(w,h)
    context(alpha).drawImage(e.assets.image(saved),0,0,w,h)
    if (selective) luminance(alpha)
  }
  function replace(value) {
    history.push(alpha)
    if (history.length > 5) history.shift()
    alpha = value
    e.controls()
  }
  function refine() {
    let result = edge ? morphology(alpha,edge*unit(alpha)/100) : alpha
    if (feather) result = soften(result,feather*unit(alpha)/100)
    return result
  }
  function filled(path) {
    const result = canvas(w,h), ctx = context(result)
    ctx.fillStyle = '#fff'
    ctx.fill(path)
    replace(result)
  }
  function finish(points) {
    if (mode === 'Freehand') {
      if (points.length > 2) filled(pathOf(points))
    } else replace(draw(alpha,points,mode === 'Restore' ? 'Pen' : 'Erase',settings))
  }
  function controls() {
    const undo = button('Undo', () => { alpha = history.pop(); e.controls() })
    undo.disabled = !history.length
    const modes = ['Erase','Restore','Freehand','Shape','Photo']
    const nodes = [choices(modes,mode,v => { mode = v; e.controls() }),
      strip(undo, button('Hide All', () => replace(canvas(w,h))), button('Show All', () => replace(solid())),
        button('Invert', () => {
          const result = solid(), ctx = context(result)
          ctx.globalCompositeOperation = 'destination-out'
          ctx.drawImage(alpha,0,0)
          replace(result)
        }))]
    if (mode === 'Erase' || mode === 'Restore') {
      nodes.push(range('Size',settings.size,0.3,48,v => { settings.size = v }),
        range('Hardness',settings.hardness,0,1,v => { settings.hardness = v }),
        range('Opacity',settings.opacity,0,1,v => { settings.opacity = v }))
    } else if (mode === 'Shape') {
      nodes.push(strip(...figures.filter(v => v !== 'Line').map(v => button(v,() => filled(figure(v,0,0,w,h))))))
    } else if (mode === 'Photo') {
      nodes.push(button('Choose luminance mask', () => pickImages(false, ([img]) => {
        const result = canvas(w,h)
        cover(context(result),img,0,0,w,h)
        replace(luminance(result))
      }), 'wide'))
    } else nodes.push(note('Trace the area to keep, then lift to close the outline.'))
    nodes.push(range('Feather',feather,0,3,v => { feather = v; e.preview() }),
      range('Edge',edge,-3,3,v => { edge = v; e.preview() }))
    return nodes
  }
  e.open({
    title: selective ? 'Effect Mask' : 'Cutout & Mask', controls,
    mount() {
      render = pad(e,settings,() => mode,() => null,finish)
    },
    preview() {
      const result = copy(image), ctx = context(result)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.drawImage(refine(),0,0)
      e.show(result)
      render()
    },
    apply() {
      const result = refine()
      if (selective) {
        const mask = canvas(w,h), ctx = context(mask)
        ctx.fillRect(0,0,w,h)
        ctx.drawImage(result,0,0)
        selective.done(e.assets.put(mask))
      } else {
        e.edit((doc,item) => {
          item.mask = e.assets.put(result)
          const crop = initial === 'Shape' || initial === 'Freehand'
          if (!item.caption && (item.bounds || crop)) trim(item,result,page(doc))
        })
      }
    }
  })
}
