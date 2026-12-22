import { canvas, clamp, context, copy, read, rgb, sample, seed, unit } from './pixels.js'
import { figure } from './art.js'

export const tips = ['Pen','Pencil','Watercolor','Charcoal','Stars','Flowers','Hearts','Erase','Fill']
export const retouch = ['Clone','Cleanup','Dispersion','Trails','Warp','Swirl Right','Swirl Left','Inflate','Squeeze']
export const brush = () => ({ size: 7, hardness: 0.9, opacity: 1, color: '#ff2d55' })

function* samples(points, step) {
  let p = points[0], remaining = step
  yield p
  for (const q of points.slice(1)) {
    let distance = Math.hypot(q.x-p.x,q.y-p.y)
    while (distance >= remaining && remaining > 0) {
      const f = remaining/distance
      p = { x: p.x+(q.x-p.x)*f, y: p.y+(q.y-p.y)*f }
      yield p
      distance -= remaining
      remaining = step
    }
    remaining -= distance
    p = q
  }
  if (remaining < step/2) yield p
}

export function pathOf(points) {
  const path = new Path2D()
  path.moveTo(points[0].x,points[0].y)
  for (const p of points.slice(1)) path.lineTo(p.x,p.y)
  if (points.length === 1) path.lineTo(points[0].x+0.01,points[0].y)
  return path
}

function fill(image, p, settings) {
  const result = copy(image), pixels = read(result)
  const { width: w, height: h, data } = pixels
  const start = Math.min(h-1,Math.floor(p.y))*w + Math.min(w-1,Math.floor(p.x))
  const target = data.slice(4*start,4*start+4)
  const replacement = [...rgb(settings.color),255]
  const seen = new Uint8Array(w*h), queue = new Uint32Array(w*h)
  let count = 0
  function enqueue(index) {
    if (seen[index]) return
    seen[index] = 1
    for (let k = 0; k < 4; k++) if (Math.abs(data[index*4+k]-target[k]) > 12) return
    queue[count++] = index
  }
  enqueue(start)
  while (count) {
    const index = queue[--count], i = index*4
    const old = (1-settings.opacity)*data[i+3], next = settings.opacity*255
    for (let c = 0; c < 3; c++) data[i+c] = (data[i+c]*old+replacement[c]*next)/(old+next || 1)
    data[i+3] = old+next
    if (index%w) enqueue(index-1)
    if (index%w < w-1) enqueue(index+1)
    if (index >= w) enqueue(index-w)
    if (index < w*(h-1)) enqueue(index+w)
  }
  context(result).putImageData(pixels,0,0)
  return result
}

export function draw(image, points, tip, settings) {
  if (tip === 'Fill') return fill(image,points[0],settings)
  const width = Math.max(1,unit(image)*settings.size/100)
  const stroke = canvas(image.width,image.height), ctx = context(stroke)
  ctx.strokeStyle = ctx.fillStyle = settings.color
  ctx.lineCap = ctx.lineJoin = 'round'
  const stamp = { Stars: 'Star', Flowers: 'Flower', Hearts: 'Heart' }[tip]
  if (stamp) {
    for (const {x,y} of samples(points,width*1.05)) ctx.fill(figure(stamp,x-width/2,y-width/2,width,width))
  } else if (tip === 'Pencil' || tip === 'Charcoal') {
    const random = seed(), size = Math.max(1,width/(tip === 'Pencil' ? 14 : 6))
    for (const p of samples(points,Math.max(1,width/10))) {
      for (let i = 0; i < 18; i++) {
        const r = width*random()/2, a = random()*Math.PI*2
        ctx.globalAlpha = random()*0.85
        ctx.fill(figure('Circle',p.x+r*Math.cos(a),p.y+r*Math.sin(a),size,size))
      }
    }
  } else if (tip === 'Watercolor') {
    ctx.globalAlpha = 0.08
    for (const {x,y} of samples(points,Math.max(1,width*0.12))) {
      ctx.fill(figure('Circle',x-width/2,y-width/2,width,width))
    }
  } else {
    const path = pathOf(points), steps = settings.hardness > 0.99 ? 1 : 18
    for (let i = 0; i < steps; i++) {
      ctx.globalAlpha = 1/(steps-i)
      ctx.lineWidth = Math.max(0.25,width*(1-(1-settings.hardness)*i/steps))
      ctx.stroke(path)
    }
  }
  const result = copy(image), out = context(result)
  out.globalAlpha = settings.opacity
  if (tip === 'Erase') out.globalCompositeOperation = 'destination-out'
  out.drawImage(stroke,0,0)
  return result
}

export function editPixels(image, points, tool, anchor, settings) {
  const src = read(image), dest = read(image), out = dest.data
  const { width: w, height: h } = src
  const radius = Math.max(1, unit(image)*settings.size/200)
  const random = seed(), start = points[0]
  const path = [...samples(points,Math.max(1,radius*0.45))]
  if (tool === 'Warp' && path.at(-1) !== points.at(-1)) path.push(points.at(-1))
  let last = start
  for (const p of path) {
    const dx = p.x-last.x, dy = p.y-last.y, distance = Math.hypot(dx,dy)
    const vx = distance ? dx/distance : 1, vy = distance ? dy/distance : 0
    last = p
    const left = Math.max(0, Math.floor(p.x-radius)), top = Math.max(0, Math.floor(p.y-radius))
    const right = Math.min(w,p.x+radius), bottom = Math.min(h,p.y+radius)
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const u = x-p.x, v = y-p.y, t = Math.sqrt(u*u+v*v)/radius
      if (t >= 1) continue
      const weight = (1-t*t)**2*settings.opacity, index = 4*(y*w+x)
      let sx = x, sy = y, amount = 1
      if (tool === 'Clone') {
        sx += anchor.x-start.x
        sy += anchor.y-start.y
        amount = clamp((1-t)/Math.max(0.01,1-settings.hardness))*settings.opacity
      } else if (tool === 'Cleanup') {
        const d = radius*1.08, opacity = clamp((1-t)*4)*settings.opacity
        const a = opacity*(1-u/d)/4, b = opacity*(1+u/d)/4, c = opacity*(1-v/d)/4, f = opacity*(1+v/d)/4
        if (opacity) {
          sample(src,p.x-d,y,out,index,a/(1-b-c-f))
          sample(src,p.x+d,y,out,index,b/(1-c-f))
          sample(src,x,p.y-d,out,index,c/(1-f))
          sample(src,x,p.y+d,out,index,f)
        }
        continue
      } else if (tool === 'Dispersion' || tool === 'Trails') {
        const scatter = tool === 'Dispersion'
        if (scatter && random() > weight*0.63) continue
        for (let k = 1; k <= (scatter ? 1 : 6); k++) {
          const d = scatter ? random()*radius*3 : k*radius*0.38
          const drift = scatter ? (random()-0.5)*radius : 0
          const a = Math.trunc(x+vx*d-vy*drift), b = Math.trunc(y+vy*d+vx*drift)
          if (a < 0 || b < 0 || a >= w || b >= h) continue
          sample(src,x,y,out,4*(b*w+a),scatter ? 1 : weight*(7-k)/7)
          if (scatter) out[index+3] *= 1-settings.opacity
        }
        continue
      } else if (tool === 'Warp') {
        sx -= dx*weight
        sy -= dy*weight
      } else if (tool.startsWith('Swirl')) {
        const angle = (tool === 'Swirl Right' ? -1.8 : 1.8)*weight
        sx = p.x+u*Math.cos(angle)-v*Math.sin(angle)
        sy = p.y+u*Math.sin(angle)+v*Math.cos(angle)
      } else {
        const scale = 1 + (tool === 'Inflate' ? -0.8 : 0.8)*weight
        sx = p.x+u*scale
        sy = p.y+v*scale
      }
      sample(src,sx,sy,out,index,amount)
    }
  }
  const result = canvas(w,h)
  context(result).putImageData(dest,0,0)
  return result
}
