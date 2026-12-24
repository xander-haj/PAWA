import { UserError } from './ui.js'

const reject=() => { throw new UserError('Invalid or unsupported image. Try a smaller PNG or JPEG.') }
function bounds(w,h,max,remaining,type) {
  if (!w || !h || w>max || h>max || w*h*4>remaining) {
    throw new UserError('The decoded image exceeds the allowed dimensions or available project memory.')
  }
  return {w,h,type}
}
function jpeg(view) {
  for (let i=2;i+4<view.byteLength;) {
    if (view.getUint8(i++)!==255) reject()
    while (view.getUint8(i)===255) i++
    const marker=view.getUint8(i++)
    const length=view.getUint16(i)
    if (length<2) reject()
    if (marker===218 || marker===217) break
    if (marker>=192 && marker<=207 && ![196,200,204].includes(marker)) {
      if (length<8) reject()
      return [view.getUint16(i+5),view.getUint16(i+3)]
    }
    i+=length
  }
  reject()
}

// Check dimensions before handing compressed data to the browser. ISO image containers can
// have several derived images. Validate every spatial extent visible in the metadata.
export async function dimensions(file,max=16384,remaining=192*1024*1024,expected) {
  if (!(file instanceof Blob) || file.size<12 || file.size>100000000) reject()
  const small=await file.slice(0,40).arrayBuffer()
  const view=new DataView(small)
  const tag=String.fromCharCode(...new Uint8Array(small))
  const u16=i => view.getUint16(i,true)
  const u24=i => u16(i)+view.getUint8(i+2)*65536
  const size=(w,h,type) => {
    if (expected && type!==expected) reject()
    return bounds(w,h,max,remaining,type)
  }
  try {
    if (view.getUint32(0)===0x89504e47 && view.getUint32(4)===0x0d0a1a0a &&
        view.getUint32(8)===13 && tag.slice(12,16)==='IHDR') {
      return size(view.getUint32(16),view.getUint32(20),'image/png')
    }
    if (tag.startsWith('\xff\xd8\xff')) {
      const data=new DataView(await file.slice(0,1048576).arrayBuffer())
      return size(...jpeg(data),'image/jpeg')
    }
    if (/^GIF8[79]a/.test(tag)) return size(u16(6),u16(8),'image/gif')
    if (tag.startsWith('BM')) {
      if (view.getUint32(14,true)===12) return size(u16(18),u16(20),'image/bmp')
      return size(view.getUint32(18,true),Math.abs(view.getInt32(22,true)),'image/bmp')
    }
    if (tag.startsWith('RIFF') && tag.slice(8,12)==='WEBP') {
      const chunk=tag.slice(12,16)
      if (chunk==='VP8X') return size(1+u24(24),1+u24(27),'image/webp')
      if (chunk==='VP8L' && view.getUint8(20)===47) {
        const n=view.getUint32(21,true)
        return size(1+(n&16383),1+((n>>>14)&16383),'image/webp')
      }
      if (chunk==='VP8 ' && u24(23)===0x2a019d) return size(u16(26)&16383,u16(28)&16383,'image/webp')
    }
    if (/^ftyp(avif|avis|heic|heix|mif1|hevc|msf1)/.test(tag.slice(4))) {
      const data=new DataView(await file.slice(0,4194304).arrayBuffer())
      const type=/^avi/.test(tag.slice(8))?'image/avif':'image/heif'
      let result
      function boxes(start,end,depth) {
        for (let i=start;i+8<=Math.min(end,data.byteLength);) {
          const n=data.getUint32(i),kind=data.getUint32(i+4)
          if (n<8 || i+n>end) break
          if (depth===3 && kind===0x69737065 && n>=20) {
            const extent=size(data.getUint32(i+12),data.getUint32(i+16),type)
            if (!result || result.w*result.h<extent.w*extent.h) result=extent
          } else if (kind===[0x6d657461,0x69707270,0x6970636f][depth]) {
            boxes(i+(depth===0?12:8),i+n,depth+1)
          }
          i+=n
        }
      }
      boxes(0,file.size,0)
      if (result) return result
    }
  } catch (error) { if (error instanceof UserError) throw error }
  reject()
}

let decoding=Promise.resolve()
export function bitmap(blob,max=16384,remaining=192*1024*1024,expected) {
  const operation=decoding.then(async () => {
    const {type}=await dimensions(blob,max,remaining,expected)
    let image
    try {
      image=await createImageBitmap(blob.slice(0,blob.size,type),{imageOrientation:'from-image'})
      bounds(image.width,image.height,max,remaining,type)
      return image
    } catch (error) {
      image?.close()
      if (error instanceof UserError) throw error
      reject()
    }
  })
  decoding=operation.catch(() => undefined)
  return operation
}
export function checkFont(bytes) {
  const bad=() => { throw new UserError('Invalid single-face TTF or OTF font.') }
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength<12 || bytes.byteLength>20000000) bad()
  const view=new DataView(bytes)
  if (![0x10000,0x4f54544f,0x74727565].includes(view.getUint32(0))) bad()
  const count=view.getUint16(4),end=12+16*count
  if (!count || end>bytes.byteLength) bad()
  const tags=new Set(),ranges=[]
  for (let i=12;i<end;i+=16) {
    const tag=String.fromCharCode(...new Uint8Array(bytes,i,4))
    const offset=view.getUint32(i+8),length=view.getUint32(i+12)
    if (tags.has(tag) || offset+length>bytes.byteLength || (length && offset<end)) bad()
    if (length) { ranges.push([offset,offset+length]); tags.add(tag) }
  }
  ranges.sort((a,b) => a[0]-b[0])
  if (ranges.some(([start],i) => i && start<ranges[i-1][1])) bad()
  if (!['head','cmap','maxp','name'].every(tag => tags.has(tag))) bad()
}
export function checkBatch(items) {
  if (items.length>512 || items.reduce((n,item) => n+(item.size??0),0)>512*1024*1024) {
    throw new UserError('Choose up to 512 photos and 512 MiB per batch.')
  }
}
