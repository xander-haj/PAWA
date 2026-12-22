import { canvas, clamp, context, copy, read, sample, unit } from './pixels.js'

// Sliding sums clamp the edges. Alpha weights prevent darkening around cutouts.
function boxPass(src, radius, vertical) {
  const { width: w, height: h, data } = src
  const out = new ImageData(w, h)
  const length = vertical ? h : w, lines = vertical ? w : h
  const step = vertical ? 4*w : 4, pitch = vertical ? 4 : 4*w
  const size = radius*2 + 1
  for (let line = 0; line < lines; line++) {
    let red = 0, green = 0, blue = 0, alpha = 0
    function sum(position, sign) {
      const i = line*pitch + clamp(position, 0, length - 1)*step
      const a = data[i+3] * sign
      alpha += a
      red += data[i]*a
      green += data[i+1]*a
      blue += data[i+2]*a
    }
    for (let n = -radius; n <= radius; n++) sum(n, 1)
    for (let n = 0; n < length; n++) {
      const i = line*pitch + n*step
      out.data[i] = red / (alpha || 1)
      out.data[i+1] = green / (alpha || 1)
      out.data[i+2] = blue / (alpha || 1)
      out.data[i+3] = alpha / size
      sum(n - radius, -1)
      sum(n + radius + 1, 1)
    }
  }
  return out
}

export function soften(image, radius, passes = 3) {
  if (radius < 0.5) return copy(image)
  let data = read(image)
  const size = Math.max(1, Math.round(radius))
  for (let i = 0; i < passes; i++) data = boxPass(boxPass(data, size, false), size, true)
  const result = canvas(image.width, image.height)
  context(result).putImageData(data, 0, 0)
  return result
}

// Kuwahara quadrants use rolling vertical sums so working memory scales with width.
export function oil(image, amount) {
  const { width: w, height: h } = image
  const r = Math.max(1, Math.round(unit(image)*(0.001 + amount*0.009)))
  const size = 2*r + 1, count = size*size
  const src = read(image).data, result = read(image)
  const above = new Float64Array(w*5), below = new Float64Array(w*5)
  function row(buffer, y, sign) {
    let i = clamp(y, 0, h - 1)*w*4
    for (let x = 0; x < w; x++, i += 4) {
      const j = x*5, a = src[i+3]/255
      const l = (0.2126*src[i] + 0.7152*src[i+1] + 0.0722*src[i+2])*a
      for (let c = 0; c < 3; c++) buffer[j+c] += src[i+c]*a*sign
      buffer[j+3] += l*sign
      buffer[j+4] += l*l*sign
    }
  }
  function column(sum, buffer, x, sign) {
    const j = clamp(x, 0, w-1)*5
    for (let c = 0; c < 5; c++) sum[c] += buffer[j+c]*sign
  }
  for (let n = 0; n < size; n++) {
    row(above, -n, 1)
    row(below, n, 1)
  }
  for (let y = 0; y < h; y++) {
    const boxes = Array.from({ length: 4 }, () => new Float64Array(5))
    for (let k = 0; k < 4; k++) for (let n = 0; n < size; n++) {
      column(boxes[k], k < 2 ? above : below, k%2 ? n : -n, 1)
    }
    for (let x = 0; x < w; x++) {
      let best = Infinity
      for (let k = 0; k < 4; k++) {
        const sum = boxes[k]
        const variance = sum[4] - sum[3]*sum[3]/count
        if (variance < best) {
          best = variance
          for (let c = 0; c < 3; c++) result.data[(y*w + x)*4 + c] = sum[c]/count
        }
        const start = k%2 ? x : x-size+1
        column(sum, k < 2 ? above : below, start, -1)
        column(sum, k < 2 ? above : below, start+size, 1)
      }
    }
    row(above, y-size+1, -1)
    row(above, y+1, 1)
    row(below, y, -1)
    row(below, y+size, 1)
  }
  const output = canvas(w, h)
  context(output).putImageData(result, 0, 0)
  return output
}

function cell(x, y) {
  const n = Math.sin(x*127.1 + y*311.7)*43758.5453
  return n - Math.floor(n)
}
// Extend border samples before translation so motion blur cannot erase opaque image edges.
function padded(image, pad) {
  const { width: w, height: h } = image
  const out = canvas(w+pad*2, h+pad*2), ctx = context(out)
  ctx.drawImage(image, pad, pad)
  ctx.drawImage(image, 0, 0, 1, h, 0, pad, pad, h)
  ctx.drawImage(image, w-1, 0, 1, h, pad+w, pad, pad, h)
  ctx.drawImage(out, 0, pad, out.width, 1, 0, 0, out.width, pad)
  ctx.drawImage(out, 0, pad+h-1, out.width, 1, 0, pad+h, out.width, pad)
  return out
}

export function spatial(image, fx, radius) {
  const { width: w, height: h } = image
  const result = canvas(w, h), ctx = context(result)
  const cx = fx.x*w, cy = fx.y*h, a = fx.hue*Math.PI
  if (fx.name === 'Motion' || fx.name === 'Focal Zoom') {
    if (!fx.amount) return copy(image)
    const steps = Math.min(81, Math.ceil(radius)*2 + 1)
    const pad = Math.ceil(radius)+1
    const source = fx.name === 'Motion' ? padded(image, pad) : image
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < steps; i++) {
      const t = i/(steps-1)
      ctx.globalAlpha = (Math.round((i+1)*255/steps)-Math.round(i*255/steps))/255
      if (fx.name === 'Motion') {
        const d = radius*(t*2-1)
        ctx.drawImage(source, Math.cos(a)*d-pad, -Math.sin(a)*d-pad)
      } else {
        const zoom = fx.amount*t*0.45
        ctx.drawImage(image, -cx*zoom, -cy*zoom, w*(1+zoom), h*(1+zoom))
      }
    }
    return result
  }
  const data = read(image), out = ctx.createImageData(w, h)
  const size = Math.max(1, radius)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sx = x, sy = y
    if (fx.name === 'Mirror') sx = Math.min(x, w-1-x)
    if (fx.name === 'Pixelate') {
      sx = cx + Math.round((x-cx)/size)*size
      sy = cy + Math.round((y-cy)/size)*size
    }
    if (fx.name === 'Crystal') {
      let best = Infinity
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const col = Math.floor(x/size)+i, row = Math.floor(y/size)+j
        const px = (col + cell(col, row))*size, py = (row + cell(row, col+13))*size
        const dist = (px-x)**2 + (py-y)**2
        if (dist < best) { best = dist; sx = px; sy = py }
      }
    }
    sample(data, sx, sy, out.data, (y*w+x)*4)
  }
  ctx.putImageData(out, 0, 0)
  return result
}
