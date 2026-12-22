import { canvas, clamp, context, morphology } from './pixels.js'
import { fonts } from './media.js'
import { rounded } from './art.js'

export function caption(text = '') {
  return {
    text, font: 'System Bold', fill: '#000000', stroke: '#ffffff', width: 0, shadow: '#000000',
    opacity: 0, blur: 5, x: 4, y: 6, alignment: 'Center', tracking: 0, spacing: 0, curve: 0, bend: 0,
    highlight: false, marker: '#ffff00', wrap: null
  }
}
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
function setup(ctx, c) {
  ctx.font = fonts.get(c.font)
  ctx.letterSpacing = c.tracking + 'px'
  ctx.fillStyle = c.fill
}

export function layout(c) {
  const ctx = context(canvas(1, 1))
  setup(ctx, c)
  const measure = text => Math.ceil(ctx.measureText(text).width) + 1
  const paragraphs = c.text.split(/\r\n|[\n\r\u2028\u2029]/).map(line =>
    line.split(/([\t \u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]+)/))
  const lines = []
  let width = c.wrap ?? 1200
  for (const parts of paragraphs) {
    for (let i = 0; i < parts.length; i += 2) width = Math.max(width, measure(parts[i]))
  }
  for (const parts of paragraphs) {
    let run = parts[0]
    for (let i = 1; i < parts.length; i += 2) {
      const next = run + parts[i] + parts[i + 1]
      if (measure(next) <= width) run = next
      else {
        if (run) lines.push(run)
        run = parts[i + 1]
      }
    }
    lines.push(run)
  }
  if (c.wrap == null) width = Math.max(1, ...lines.map(measure))
  const curved = c.curve || c.bend
  const padding = curved ? 70 : 18
  const rise = width * (Math.abs(c.curve) * 0.22 + Math.abs(c.bend) * 0.12)
  const margin = c.opacity ? 3*c.blur + Math.max(Math.abs(c.x), Math.abs(c.y)) : 0
  const metrics = ctx.measureText('Mg')
  const ascent = metrics.fontBoundingBoxAscent || 95
  const lineHeight = ascent + (metrics.fontBoundingBoxDescent || 25) + c.spacing
  const w = width + 2*padding, h = lineHeight*lines.length - c.spacing + 2*(padding + rise)
  return { w, h, max: Math.max(w, h), margin, lines, width, padding, ascent, rise, lineHeight, curved }
}

export function renderText(c, edge) {
  const box = layout(c)
  const { w, h, lines, margin, padding, width, ascent, rise, lineHeight, curved } = box
  const scale = Math.min(edge, 2048) / (box.max + 2*margin)
  const fill = canvas((w + 2*margin)*scale, (h + 2*margin)*scale)
  const ctx = context(fill)
  ctx.scale(scale, scale)
  ctx.translate(margin + padding, margin + padding + rise)
  setup(ctx, c)
  lines.forEach((line, i) => {
    const gap = width - ctx.measureText(line).width
    const start = c.alignment === 'Left' ? 0 : c.alignment === 'Center' ? gap / 2 : gap
    const y = ascent + lineHeight*i
    if (!curved) return ctx.fillText(line, start, y)
    for (const { segment, index } of graphemes.segment(line)) {
      const x = start + ctx.measureText(line.slice(0, index)).width
      const u = x / width - 0.5
      const phase = Math.PI*2*u
      const offset = c.curve*0.22*(8*u*u - 1) + c.bend*0.12*Math.sin(phase)
      const slope = c.curve*3.52*u + c.bend*0.24*Math.PI*Math.cos(phase)
      ctx.save()
      ctx.translate(x, y + offset*width)
      ctx.rotate(Math.atan(slope))
      ctx.fillText(segment, 0, 0)
      ctx.restore()
    }
  })
  let glyphs = fill
  if (c.width) {
    glyphs = morphology(fill, Math.max(1, c.width*scale), c.stroke)
    context(glyphs).drawImage(fill, 0, 0)
  }
  const image = canvas(fill.width, fill.height), out = context(image)
  if (c.highlight) {
    out.fillStyle = c.marker
    out.fill(rounded(margin*scale, margin*scale, w*scale, h*scale, 12*scale))
  }
  if (c.opacity) shadow(out, c.shadow, c.opacity, c.x*scale, c.y*scale, c.blur*scale)
  out.drawImage(glyphs, 0, 0)
  return { image, w, h, margin }
}

export function shadow(ctx, color, opacity, x, y, blur) {
  ctx.shadowColor = color + Math.round(opacity * 255).toString(16).padStart(2, '0')
  ctx.shadowOffsetX = x
  ctx.shadowOffsetY = y
  ctx.shadowBlur = blur
}

export function resizeText(item, baseline, width) {
  const before = layout(baseline.caption)
  item.caption.wrap = clamp(Math.round(width), 1, 250000)
  const after = layout(item.caption)
  item.caption.wrap = after.width
  item.extent = clamp(baseline.extent * after.max / before.max, 0.001, 8192)
  return (after.w - before.w) * baseline.extent / before.max / 2
}
