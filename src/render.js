import { canvas, context, copy, cover, long, morphology, unit } from './pixels.js'
import { decorateFrame, tile } from './art.js'
import { renderText, shadow } from './text.js'
import { raw, region, perspective } from './geometry.js'
import { filter } from './filters.js'
import { page } from './model.js'

export const blends = ['Normal', 'Multiply', 'Color Burn', 'Darken', 'Lighten', 'Screen', 'Overlay', 'Soft Light',
  'Hard Light', 'Difference', 'Double Exposure']

export function baseImage(item, assets, edge = 4096) {
  if (item.caption) return renderText(item.caption, edge)
  const image = raw(item, assets, edge)
  return { image, w: image.width, h: image.height, margin: 0 }
}

function raster(item, assets, edge) {
  let { image, w, h, margin } = baseImage(item, assets, edge)
  image = filter(image, item.effects, assets)
  if (item.mask) {
    const ctx = context(image)
    ctx.save()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(assets.image(item.mask), 0, 0, image.width, image.height)
    ctx.restore()
    if (item.bounds) {
      const b = item.bounds
      image = region(image, { x: b.x*w, y: b.y*h, w: b.w*w, h: b.h*h })
      w = image.width
      h = image.height
    }
  }
  if (item.rounding || item.border || item.frame !== 'Plain') image = decorateFrame(image, item)
  if (item.flipX || item.flipY) {
    const flipped = canvas(image.width, image.height), ctx = context(flipped)
    ctx.translate(item.flipX ? image.width : 0, item.flipY ? image.height : 0)
    ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1)
    ctx.drawImage(image, 0, 0)
    image = flipped
  }
  image = perspective(image, item.tiltX, item.tiltY)
  const u = unit(image) / 100
  const extra = Math.ceil(u * (item.outline + (item.shadow ? 3*item.blur + Math.max(Math.abs(item.dx),
    Math.abs(item.dy)) : 0)))
  if (extra) {
    const expanded = canvas(image.width + 2*extra, image.height + 2*extra)
    context(expanded).drawImage(image, extra, extra)
    let outlined = expanded
    if (item.outline) {
      const alpha = Math.round(item.borderAlpha * 255).toString(16).padStart(2, '0')
      outlined = morphology(expanded, Math.max(1, item.outline*u), item.outlineInk + alpha)
      context(outlined).drawImage(expanded, 0, 0)
    }
    margin += extra * (w + 2*margin) / image.width
    image = outlined
    if (item.shadow) {
      image = canvas(outlined.width, outlined.height)
      const ctx = context(image)
      shadow(ctx, item.shadowInk, item.shadow, item.dx*u, item.dy*u, item.blur*u)
      ctx.drawImage(outlined, 0, 0)
    }
  }
  return { image, w, h, margin }
}

export function bounds(item, box, p) {
  const scale = item.extent * p.unit / Math.max(box.w, box.h)
  return {
    x: p.x + item.x * p.w, y: p.y + item.y * p.h,
    w: Math.max(1, box.w * scale), h: Math.max(1, box.h * scale), margin: box.margin * scale
  }
}

function composite(output, item, box, p) {
  const ctx = context(output)
  const { x, y, w, h, margin } = bounds(item, box, p)
  const exposure = item.blend === 'Double Exposure'
  function paint(target, mode) {
    target.save()
    target.translate(x, y)
    target.rotate(item.angle)
    target.globalAlpha = item.opacity * (exposure ? 0.5 : 1)
    target.globalCompositeOperation = mode
    target.drawImage(box.image, -w/2 - margin, -h/2 - margin, w + 2*margin, h + 2*margin)
    target.restore()
  }
  const mode = exposure ? 'screen' : item.blend.toLowerCase().replaceAll(' ', '-')
  if (item.blend === 'Normal' || !item.strength) return paint(ctx, 'source-over')
  if (item.strength === 1) return paint(ctx, mode)
  // Blend the two complete composites in premultiplied space, without doubling edge alpha.
  const normal = copy(output)
  paint(context(normal), 'source-over')
  paint(ctx, mode)
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  ctx.globalAlpha = item.strength
  ctx.fillRect(0, 0, output.width, output.height)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 1 - item.strength
  ctx.drawImage(normal, 0, 0)
  ctx.restore()
}

function background(output, bg, assets, p, edge) {
  const ctx = context(output)
  if (bg.kind === 'Transparent') return
  if (bg.kind === 'Photo' && bg.asset) {
    const photo = assets.image(bg.asset)
    const image = filter(copy(photo, Math.min(edge, long(photo))), bg.effects, assets)
    cover(ctx, image, p.x, p.y, p.w, p.h)
    return
  }
  ctx.save()
  ctx.translate(p.x, p.y)
  if (bg.kind === 'Texture' || bg.kind === 'Pattern') {
    ctx.fillStyle = ctx.createPattern(tile(bg), 'repeat')
    const factor = Math.max(p.w, p.h) * bg.scale / 1536
    ctx.scale(factor, factor)
    ctx.fillRect(0, 0, p.w / factor, p.h / factor)
  } else {
    ctx.fillStyle = bg.kind === 'Color' ? bg.color : '#fff'
    ctx.fillRect(0, 0, p.w, p.h)
  }
  ctx.restore()
}

export class Renderer {
  cache = new Map()
  bytes = 0
  constructor(assets) { this.assets = assets }
  clear() {
    this.cache.clear()
    this.bytes = 0
  }

  // Geometry, opacity and blending do not change the layer bitmap.
  box(item, edge = 1024) {
    if (edge > 1536) return raster(item, this.assets, edge)
    const { x, y, angle, extent, locked, hidden, strength, opacity, blend, ...recipe } = item
    const key = JSON.stringify([edge, recipe])
    const cached = this.cache.get(key)
    if (cached) return cached.box
    const box = raster(item, this.assets, edge)
    const size = box.image.width * box.image.height * 4
    if (size>48_000_000) return box
    while (this.cache.size && this.bytes + size > 48_000_000) {
      const oldest = this.cache.keys().next().value
      this.bytes -= this.cache.get(oldest).size
      this.cache.delete(oldest)
    }
    this.cache.set(key, { size, box })
    this.bytes += size
    return box
  }
  draw(doc, edge = Math.max(doc.w, doc.h), flatten = false, full = false, outputSize = null) {
    const factor = edge / Math.max(doc.w, doc.h)
    let image = canvas(outputSize?.width ?? doc.w * factor, outputSize?.height ?? doc.h * factor)
    const p = page(doc, image.width, image.height)
    const detail = full ? 4096 : Math.min(1536, Math.max(360, edge))
    background(image, doc.background, this.assets, p, detail)
    for (const item of doc.layers) {
      if (!item.hidden && item.opacity) composite(image, item, this.box(item, detail), p)
    }
    image = filter(image, doc.effects, this.assets)
    if (flatten) {
      const ctx = context(image)
      ctx.save()
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = typeof flatten === 'string' ? flatten : '#fff'
      ctx.fillRect(0, 0, image.width, image.height)
      ctx.restore()
    }
    return image
  }
}
