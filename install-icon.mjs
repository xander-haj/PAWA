import { crc32, deflateSync } from 'node:zlib'

// Rasterize the stacked prints of the bundled Freestyle mark for PNG-only install surfaces.
function print(x,y,degrees,cx,cy) {
  const a = degrees*Math.PI/180
  return [(x-cx)*Math.cos(a)+(y-cy)*Math.sin(a), (y-cy)*Math.cos(a)-(x-cx)*Math.sin(a)]
}
function inside([x,y],w,h,r) {
  return Math.max(0,Math.abs(x)-w+r)**2 + Math.max(0,Math.abs(y)-h+r)**2 <= r*r
}
const pink = [255,112,210]
function sample(x,y) {
  const front = print(x,y,7,558,556)
  if (inside(front,296,275,83)) {
    const [u,v] = front
    if ((u-117)**2+(v+111)**2<=72**2) return pink
    const ridge = Math.min(Math.abs(u+89)*1.25-71, Math.abs(u-130)*1.2+17)
    return Math.abs(u)<236 && v>ridge && v<215 ? [25,23,30] : [255,255,255]
  }
  return inside(print(x,y,-14,475,476),284,277,82) ? pink : [21,20,25]
}
function word(value) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}
function chunk(name,data) {
  const block = Buffer.concat([Buffer.from(name),data])
  return Buffer.concat([word(data.length),block,word(crc32(block))])
}
export function iconPNG(n) {
  const pixels = Buffer.alloc(n*(1+n*3))
  let i=0
  for (let y=0;y<n;y++) {
    i++
    for (let x=0;x<n;x++) {
      const sum=[0,0,0]
      for (const dx of [0.25,0.75]) for (const dy of [0.25,0.75]) {
        sample((x+dx)*1024/n,(y+dy)*1024/n).forEach((v,c) => { sum[c]+=v })
      }
      for (const v of sum) pixels[i++]=Math.round(v/4)
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(n),word(n),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}
