import { UserError } from './ui.js'

export const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v))
export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
export const rad = angle => angle * Math.PI / 180
export const context = image => image.getContext('2d')
export const read = image => context(image).getImageData(0, 0, image.width, image.height)
export const long = image => Math.max(image.width, image.height)
export const unit = image => Math.min(image.width, image.height)
export function canvas(w, h) {
  if (![w,h].every(n => Number.isFinite(n) && n>=0 && n<=16384) ||
      Math.round(w)*Math.round(h)>32*1024*1024) throw new UserError('This render needs too much memory. Reduce its size.')
  const image = document.createElement('canvas')
  image.width = Math.max(1, Math.round(w))
  image.height = Math.max(1, Math.round(h))
  if (!context(image)) throw new UserError('Insufficient memory for this image.')
  context(image).imageSmoothingQuality = 'high'
  return image
}
export function copy(image, edge = long(image)) {
  const factor = edge / long(image)
  const result = canvas(image.width * factor, image.height * factor)
  context(result).drawImage(image, 0, 0, result.width, result.height)
  return result
}
export function cover(ctx, image, x, y, w, h) {
  const scale = Math.max(w / image.width, h / image.height)
  const width = image.width * scale, height = image.height * scale
  ctx.drawImage(image, x + (w - width) / 2, y + (h - height) / 2, width, height)
}
export function encode(image, type = 'image/png', quality = 0.96) {
  return new Promise((resolve, reject) => {
    image.toBlob(blob => {
      if (blob && blob.type === type) resolve(blob)
      else reject(new UserError('Couldn’t encode the picture. Check available memory.'))
    }, type, quality)
  })
}
export function seed() {
  let state = 8352n
  return () => {
    state = BigInt.asUintN(64, state * 6364136223846793005n + 1442695040888963407n)
    return Number(state >> 32n) / 4294967295
  }
}

// Bilinear sampling in premultiplied space avoids color fringes around transparent edges.
export function sample(src, x, y, out, index, amount = 1) {
  const { width, height, data } = src
  x = clamp(x, 0, width - 1)
  y = clamp(y, 0, height - 1)
  const ix = Math.floor(x), iy = Math.floor(y)
  const a = 4 * (iy * width + ix)
  const b = a + (ix + 1 < width ? 4 : 0)
  const row = iy + 1 < height ? 4 * width : 0
  const dx = x - ix, dy = y - iy
  const aa = data[a + 3] * (1 - dx) * (1 - dy) * amount
  const ab = data[b + 3] * dx * (1 - dy) * amount
  const ac = data[a + row + 3] * (1 - dx) * dy * amount
  const ad = data[b + row + 3] * dx * dy * amount
  const old = out[index + 3] * (1 - amount)
  const alpha = aa + ab + ac + ad + old
  for (let k = 0; k < 3; k++) {
    const value = data[a + k] * aa + data[b + k] * ab + data[a + row + k] * ac + data[b + row + k] * ad
    out[index + k] = alpha ? (value + out[index + k] * old) / alpha : 0
  }
  out[index + 3] = alpha
}

// Monotonic queues keep dilation and erosion linear in the number of pixels.
export function morphology(image, amount, color = '#ffffff') {
  const { width: w, height: h } = image
  const pixels = read(image)
  const radius = Math.round(Math.abs(amount))
  const high = amount >= 0
  const queue = new Int32Array(Math.max(w, h))
  function pass(count, length, stride, pitch) {
    const line = new Uint8Array(length)
    for (let i = 0; i < count; i++) {
      const start = i * pitch * 4 + 3
      let first = 0, end = 0, next = 0
      for (let j = 0; j < length; j++) {
        while (next < length && next <= j + radius) {
          const v = line[next] = pixels.data[start + next * stride * 4]
          while (end > first && (high ? line[queue[end - 1]] <= v : line[queue[end - 1]] >= v)) end--
          queue[end++] = next++
        }
        while (queue[first] < j - radius) first++
        pixels.data[start + j * stride * 4] = line[queue[first]]
      }
    }
  }
  pass(h, w, 1, w)
  pass(w, h, w, 1)
  const result = canvas(w, h)
  const ctx = context(result)
  ctx.putImageData(pixels, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  return result
}
