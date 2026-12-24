// A closed stroke supplies the initial mask. Only pixels near its boundary can switch sides.
// All coordinates are source pixels on the mask editor's bounded (at most 1536 px) working image.
function refine({ width: w, height: h, data }, mask) {
  const count = w*h
  const inside = new Uint8Array(count)
  const depth = new Uint16Array(count)
  const far = w+h+1
  let area = 0
  for (let i = 0; i < count; i++) {
    inside[i] = mask.data[4*i+3] >= 128 ? 1 : 0
    area += inside[i]
    depth[i] = far
  }
  if (area < 4) return false
  if (area === count) return true

  // Two raster sweeps measure city-block distance to the nearest pixel on the other side.
  function measure(i, j) {
    depth[i] = Math.min(depth[i], inside[i] === inside[j] ? depth[j]+1 : 1)
  }
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (x) measure(i, i-1)
      if (y) measure(i, i-w)
    }
  }
  let deepest = 0
  for (let y = h-1, i = count-1; y >= 0; y--) {
    for (let x = w-1; x >= 0; x--, i--) {
      if (x < w-1) measure(i, i+1)
      if (y < h-1) measure(i, i+w)
      if (inside[i]) deepest = Math.max(deepest, depth[i])
    }
  }
  if (deepest < 3) return true
  const radius = Math.min(192, Math.max(2, Math.round(deepest*0.48)))
  const keep = new Float32Array(count).fill(Infinity)
  const drop = new Float32Array(count).fill(Infinity)
  function seed() {
    for (let i = 0; i < count; i++) {
      // Deep interior and exterior pixels are fixed seeds. Thin regions retain a weaker local vote.
      const cost = 6*Math.max(0, radius-depth[i])
      keep[i] = inside[i] ? cost : Infinity
      drop[i] = inside[i] ? Infinity : cost
    }
  }

  // Approximate geodesic distances from both seed sets. Crossing a color or alpha edge costs
  // more than following a uniform region. Discount small differences from noise and compression.
  function stepCost(i, j) {
    const a = i*4, b = j*4
    const contrast = Math.max(Math.abs(data[a]-data[b]), Math.abs(data[a+1]-data[b+1]),
      Math.abs(data[a+2]-data[b+2]), Math.abs(data[a+3]-data[b+3]))
    const edge = Math.max(0, contrast-8)
    return 1 + radius * Math.min(6, edge*edge/2304)
  }
  function relax(i, j, weighted) {
    const step = weighted ? stepCost(i,j) : 1
    keep[i] = Math.min(keep[i], keep[j]+step)
    drop[i] = Math.min(drop[i], drop[j]+step)
  }
  function propagate(weighted) {
    seed()
    for (let pass = 0; pass < (weighted ? 4 : 2); pass++) {
      const d = pass % 2 ? -1 : 1
      for (let y = 0, i = d === 1 ? 0 : count-1; y < h; y++) {
        for (let x = 0; x < w; x++, i += d) {
          if (depth[i] >= radius) continue
          if (x) relax(i, i-d, weighted)
          if (y) relax(i, i-w*d, weighted)
        }
      }
    }
  }

  // Subtract the purely spatial bias at corners and where the tracing nearly touches the image border.
  propagate(false)
  const baseline = new Float32Array(count)
  for (let i = 0; i < count; i++) baseline[i] = drop[i]-keep[i]
  propagate(true)
  for (let i = 0; i < count; i++) {
    if (depth[i] >= radius) continue
    const evidence = drop[i]-keep[i]-baseline[i]
    if (!Number.isFinite(evidence) || Math.abs(evidence) <= radius*0.12) continue
    const prior = (inside[i] ? 1 : -1) * (2*depth[i]-1)
    const alpha = Math.max(0, Math.min(1, 0.5 + (evidence+prior)/Math.max(2, radius*0.08)))
    mask.data[4*i+3] = 255*alpha
    mask.data[4*i] = mask.data[4*i+1] = mask.data[4*i+2] = 255
  }
  return true
}

self.onmessage = ({ data: { image, mask } }) => {
  if (refine(image, mask)) self.postMessage(mask, [mask.data.buffer])
  else self.postMessage(null)
}
