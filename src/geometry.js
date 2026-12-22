import { canvas, context, copy, long, rad, read, sample } from './pixels.js'
import { shapeImage } from './art.js'

export function source(item, assets) {
  return item.shape ? shapeImage(item.shape) : assets.image(item.asset)
}
export function oriented(image, g) {
  return g.turns % 2 ? { w: image.height, h: image.width } : { w: image.width, h: image.height }
}

// Unit square to quadrilateral homography. Invert for layer projection, sample forward for crop correction.
export function perspective(image, horizontal, vertical, correct = false) {
  if (!horizontal && !vertical) return image
  const k = correct ? 0.24 : 0.42
  const t = k * Math.max(0, vertical), b = k * Math.max(0, -vertical)
  const l = k * Math.max(0, correct ? horizontal : -horizontal)
  const r = k * Math.abs(horizontal) - l
  const dx1 = b - t, dx2 = 2 * b - 1, dx3 = 2 * (t - b)
  const dy1 = 2 * r - 1, dy2 = r - l, dy3 = 2 * (l - r)
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det
  const a = 1 - 2*t + g*(1-t), c = b - t + h*b
  const d = r - l + g*r, e = 1 - 2*l + h*(1-l)
  const src = read(image), w = image.width, height = image.height
  const out = canvas(w, height), ctx = context(out)
  const result = ctx.createImageData(w, height)
  for (let j = 0; j < height; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) / w, y = (j + 0.5) / height
    let u, v
    if (correct) {
      const z = g*x + h*y + 1
      u = (a*x + c*y + t) / z
      v = (d*x + e*y + l) / z
    } else {
      const p = a - x*g, q = c - x*h, s = d - y*g, f = e - y*h
      const z = p*f - q*s
      u = ((x-t)*f - (y-l)*q) / z
      v = ((y-l)*p - (x-t)*s) / z
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) continue
    }
    sample(src, u*w - 0.5, v*height - 0.5, result.data, 4 * (j*w + i))
  }
  ctx.putImageData(result, 0, 0)
  return out
}

export function transform(image, g, edge = Infinity) {
  const { w, h } = oriented(image, g)
  const factor = Math.min(1, edge / long(image))
  const result = canvas(w * factor, h * factor), ctx = context(result)
  const angle = rad(g.angle)
  const zoom = Math.cos(angle) + Math.abs(Math.sin(angle)) * Math.max(w / h, h / w)
  ctx.translate(result.width / 2, result.height / 2)
  ctx.scale(result.width / w, result.height / h)
  ctx.rotate(angle)
  ctx.scale(g.flipX ? -zoom : zoom, g.flipY ? -zoom : zoom)
  ctx.rotate(g.turns * Math.PI / 2)
  ctx.drawImage(image, -image.width / 2, -image.height / 2)
  ctx.resetTransform()
  return perspective(result, g.horizontal, g.vertical, true)
}
export function region(image, rect, edge = Infinity) {
  const factor = Math.min(1, edge / Math.max(rect.w, rect.h))
  const result = canvas(rect.w * factor, rect.h * factor)
  context(result).drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, result.width, result.height)
  return result
}
export function raw(item, assets, edge = Infinity) {
  const img = source(item, assets), g = item.geometry
  if (!(g.angle || g.turns || g.flipX || g.flipY || g.horizontal || g.vertical)) {
    return item.crop ? region(img, item.crop, edge) : copy(img, Math.min(edge, long(img)))
  }
  const size = oriented(img, g)
  const limit = item.crop ? edge * long(img) / Math.max(item.crop.w, item.crop.h) : edge
  const result = transform(img, g, limit)
  if (!item.crop) return result
  const sx = result.width / size.w, sy = result.height / size.h
  const { x, y, w, h } = item.crop
  return region(result, { x: x*sx, y: y*sy, w: w*sx, h: h*sy }, edge)
}
