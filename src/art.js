import { canvas, context, rgb, seed, unit } from './pixels.js'

export const figures = ['Circle', 'Ellipse', 'Square', 'Rectangle', 'Line', 'Triangle', 'Diamond', 'Star',
  'Heart', 'Burst', 'Flower', 'Hexagon']
export const frames = ['Plain', 'Double', 'Stitched', 'Film', 'Corner flourishes', 'Scalloped']
export const shapeSpec = () => ({
  figure: 'Circle', fill: '#ff2d55', outline: '#ffffff', filled: true, width: 3, ratio: 1.5
})

export function figure(name, x, y, w, h) {
  const path = new Path2D()
  const u = Math.min(w, h), cx = x + w / 2, cy = y + h / 2
  if (name === 'Circle') path.arc(cx, cy, u / 2, 0, Math.PI * 2)
  else if (name === 'Ellipse') path.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (name === 'Square') path.rect(cx - u / 2, cy - u / 2, u, u)
  else if (name === 'Rectangle') path.rect(x, y, w, h)
  else if (name === 'Line') {
    path.moveTo(x, cy)
    path.lineTo(x + w, cy)
    return path
  } else if (name === 'Heart') {
    path.moveTo(cx, y + h)
    path.bezierCurveTo(x - 0.56*w, y + 0.27*h, x + 0.32*w, y - 0.28*h, cx, y + 0.17*h)
    path.bezierCurveTo(x + 0.68*w, y - 0.28*h, x + 1.56*w, y + 0.27*h, cx, y + h)
  } else {
    const count = { Triangle: 3, Diamond: 4, Star: 10, Burst: 32, Flower: 240 }[name] || 6
    for (let i = 0; i < count; i++) {
      const a = Math.PI * (2 * i / count - 0.5)
      let r = i % 2 ? ({ Star: 0.23, Burst: 0.36 }[name] ?? 0.5) : 0.5
      if (name === 'Flower') r = 0.4 + 0.1 * Math.cos(8 * a)
      path.lineTo(cx + w * r * Math.cos(a), cy + h * r * Math.sin(a))
    }
  }
  path.closePath()
  return path
}
export function shapeImage(spec, edge = 1536) {
  const aspect = spec.figure === 'Line' ? 5 : ['Rectangle', 'Ellipse'].includes(spec.figure) ? spec.ratio : 1
  const image = canvas(edge * Math.min(1, aspect), edge / Math.max(1, aspect))
  const ctx = context(image), t = spec.width * edge / 100
  const path = figure(spec.figure, t / 2, t / 2, image.width - t, image.height - t)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.fillStyle = spec.fill
  ctx.strokeStyle = spec.outline
  if (spec.filled && spec.figure !== 'Line') ctx.fill(path)
  if (t) {
    ctx.lineWidth = t
    ctx.stroke(path)
  }
  return image
}
export function rounded(x, y, w, h, r) {
  const path = new Path2D()
  path.roundRect(x, y, w, h, r)
  return path
}
export function decorateFrame(image, item) {
  const { width: w, height: h } = image
  const u = unit(image) / 100
  const radius = item.rounding * u, t = item.border * u
  const result = canvas(w, h), ctx = context(result)
  const box = rounded(0, 0, w, h, radius)
  ctx.clip(box)
  ctx.drawImage(image, 0, 0)
  ctx.globalAlpha = item.borderAlpha
  ctx.strokeStyle = ctx.fillStyle = item.borderInk
  if (t) {
    ctx.lineWidth = 2 * t
    ctx.stroke(box)
  }
  ctx.lineWidth = Math.max(u * 0.55, t / 8)
  const gap = t + u * 2.5
  if (item.frame === 'Double' || item.frame === 'Stitched') {
    if (item.frame === 'Stitched') {
      ctx.setLineDash([u * 2, u * 1.5])
      ctx.lineCap = 'round'
    }
    ctx.stroke(rounded(gap, gap, w - gap * 2, h - gap * 2, Math.max(0, radius - gap)))
  } else if (item.frame === 'Film') {
    const rail = Math.max(t, 6 * u)
    const n = Math.min(300, Math.max(1, Math.floor(w / (rail * 1.3))))
    for (const y of [0, h - rail]) {
      ctx.fillStyle = item.borderInk
      ctx.fillRect(0, y, w, rail)
      ctx.fillStyle = rgb(item.borderInk).reduce((a, b) => a + b) > 382 ? '#000' : '#fff'
      for (let i = 0; i < n; i++) {
        ctx.fill(rounded((i + 0.25) * w / n, y + rail * 0.22, w / n / 2, rail * 0.56, rail * 0.08))
      }
    }
  } else if (item.frame === 'Corner flourishes') {
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      ctx.save()
      ctx.translate(a < 0 ? w : 0, b < 0 ? h : 0)
      ctx.scale(a, b)
      ctx.beginPath()
      ctx.moveTo(26 * u, 6 * u)
      ctx.quadraticCurveTo(5 * u, 5 * u, 6 * u, 26 * u)
      ctx.stroke()
      ctx.fill(figure('Star', 8 * u, 8 * u, 6 * u, 6 * u))
      ctx.restore()
    }
  } else if (item.frame === 'Scalloped') {
    for (const vertical of [false, true]) {
      const n = Math.min(400, Math.max(1, Math.floor((vertical ? h : w) / (5 * u))))
      for (let i = 0; i <= n; i++) for (const end of [false, true]) {
        const x = vertical ? (end ? w - t : t) : w * i / n
        const y = vertical ? h * i / n : (end ? h - t : t)
        ctx.fill(figure('Circle', x - 2.5 * u, y - 2.5 * u, 5 * u, 5 * u))
      }
    }
  }
  return result
}

export function tile({ tile, color, detail }) {
  const image = canvas(128, 128), ctx = context(image)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = detail
  if (tile === 'Paper' || tile === 'Linen') {
    const random = seed()
    for (let i = 0; i < 3600; i++) {
      const x = random() * 128, y = random() * 128
      ctx.globalAlpha = random() * 0.28
      ctx.fillRect(x, y, tile === 'Paper' ? 2 : 12, 1)
      if (tile === 'Linen') ctx.fillRect(x, y, 1, 12)
    }
  } else if (tile === 'Grid') {
    ctx.fillRect(0, 0, 128, 2)
    ctx.fillRect(0, 0, 2, 128)
  } else for (const v of [0, 64]) {
    if (tile === 'Checks') ctx.fillRect(v, v, 64, 64)
    if (tile === 'Dots') ctx.fill(figure('Circle', v + 24, v + 24, 16, 16))
    if (tile === 'Stripes') ctx.fillRect(v, 0, 32, 128)
  }
  return image
}
