import { bitmap as checkedImage } from './file-checks.js'
import { blank, budget, id, layer, assetsOf } from './model.js'
import { recipe } from './backup.js'
import { shapeImage } from './art.js'
import { Renderer } from './render.js'
import { encode } from './pixels.js'
import { check, json } from './portable-zip.js'
import { hex, ink, letter, textStyle, uuid } from './portable-settings.js'

const reference = 978307200
export const date = ms => ms/1000-reference
export function time(seconds) {
  const ms = Math.round((seconds+reference)*1000)
  check(Number.isFinite(seconds) && Math.abs(ms)<=8640000000000000)
  return ms
}
const rect = r => [[r.x,r.y],[r.w,r.h]]
const box = ([[x,y],[w,h]]) => ({x,y,w,h})
const size = s => ({width:s.w,height:s.h})
const key = value => uuid(value).toLowerCase()
async function base64(blob) {
  check(blob && blob.size<=100000000)
  return new Promise((resolve,reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(blob)
  })
}
function binary(text,type) {
  check(typeof text==='string' && text.length<=133333336)
  const parts = []
  for (let i=0;i<text.length;i+=262144) {
    const data = atob(text.slice(i,i+262144))
    const bytes = new Uint8Array(data.length)
    for (let j=0;j<data.length;j++) bytes[j]=data.charCodeAt(j)
    parts.push(bytes)
  }
  return new Blob(parts,{type})
}
export async function imageSize(blob,thumb=false) {
  check(blob.size>0 && blob.size<=(thumb ? 2000000 : 100000000))
  const head = new DataView(await blob.slice(0,24).arrayBuffer())
  if (thumb) check(head.getUint16(0)===0xffd8)
  else check(head.getUint32(0)===0x89504e47 && head.getUint32(4)===0x0d0a1a0a &&
    head.getUint32(12)===0x49484452 && head.getUint32(16)<=4096 && head.getUint32(20)<=4096)
  const bitmap = await checkedImage(blob,thumb?360:4096,budget,thumb?'image/jpeg':'image/png')
  const {width:w,height:h} = bitmap
  bitmap.close()
  check(Math.max(w,h)<=(thumb ? 360 : 4096))
  return {x:0,y:0,w,h}
}
function nativeCaption(c) {
  const {font,...style} = letter(c)
  for (const name of ['fill','stroke','shadow']) {
    const {r,g,b,a} = style[name]
    style[name] = {red:r,green:g,blue:b,alpha:a}
  }
  return {...style,text:c.text,fontName:c.deviceFont && c.font==='System Bold' ? c.deviceFont : font}
}
const simple = ['hidden','locked','opacity','strength','blend','tiltX','tiltY','rounding','outline','border',
  'frame','shadow','blur','dx','dy']
function attributes(l) {
  return Object.fromEntries(simple.map(k => [k,l[k]]))
}
const figure = (s,convert) => s && {...s,fill:convert(s.fill),outline:convert(s.outline)}
const tiles = ['Paper','Linen','Dots','Grid','Stripes','Checks']

export async function writeProject(path,info,entry,append) {
  check(entry?.revision===info.revision && entry.version===1)
  const {doc,blobs} = entry
  recipe(doc)
  const images = new Map()
  const mask = async k => k ? await base64(blobs.get(k)) : undefined
  async function effects(items) {
    const result = []
    for (const f of items) result.push({...f,first:ink(f.first),second:ink(f.second),
      mask:await mask(f.mask),maskID:f.mask})
    return result
  }
  async function convert(l,backdrop) {
    const look = { ...attributes(l),kind:l.caption?'Photo':l.kind,horizontal:l.flipX,vertical:l.flipY,
      outlineInk:ink(l.outlineInk,l.borderAlpha),borderInk:ink(l.borderInk,l.borderAlpha),
      shadowInk:ink(l.shadowInk),mask:await mask(l.mask),maskID:l.mask,maskBounds:l.bounds && rect(l.bounds),
      effects:await effects(l.effects),shape:figure(l.shape,ink),backdrop }
    const g = l.geometry
    const result = {id:uuid(l.id),look,placement:{center:[l.x,l.y],extent:l.extent,angle:l.angle},
      cropGeometry:{...g,mirrorX:g.flipX,mirrorY:g.flipY}}
    if (l.caption) result.content = {text:{_0:nativeCaption(l.caption)}}
    else {
      const asset = uuid(l.asset??id())
      if (!images.has(asset)) {
        const data = l.shape ? await encode(shapeImage(l.shape)) : blobs.get(l.asset)
        images.set(asset,await imageSize(data))
        await append(path+asset+'.png',data)
      }
      const bounds = {...images.get(asset)}
      if (g.turns%2) [bounds.w,bounds.h] = [bounds.h,bounds.w]
      result.content = {photo:{_0:rect(l.crop??bounds)}}
      result.assetID = asset
    }
    return result
  }
  const layers = []
  for (const l of doc.layers) layers.push(await convert(l))
  const bg = doc.background
  let background
  if (!['White','Transparent'].includes(bg.kind)) {
    const source = layer('Photo',bg.asset)
    source.effects = bg.effects
    if (!bg.asset) {
      const image = new Renderer().draw({...doc,layers:[],effects:[],trim:null,...(doc.trim ?
        {w:doc.trim.w,h:doc.trim.h} : {})},bg.kind==='Color'?1:1536)
      source.asset = id()
      blobs.set(source.asset,await encode(image))
    }
    background = await convert(source,{kind:bg.kind,color:ink(bg.color),accent:ink(bg.detail),tile:bg.tile,scale:bg.scale})
  }
  const summary = {id:uuid(info.id),title:info.title,created:date(info.created??info.modified),
    modified:date(info.modified),canvas:size(doc),thumbnail:await base64(info.thumb)}
  await append(path+'project.json',json({version:3,summary,layers,background,transparent:bg.kind==='Transparent',
    trim:doc.trim && {original:size(doc.trim),region:rect(doc.trim.rect)},canvasEffects:await effects(doc.effects),
    deleted:info.deleted??null,expires:info.expires??null}))
}

export async function readProject(path,identity,expires,archive,fonts,put) {
  const stored = await archive.read(path+'project.json')
  const s = stored.summary
  check([1,2,3].includes(stored.version) && uuid(s.id)===identity && typeof s.title==='string' &&
    s.title.trim() && s.title.length<=400 && Array.isArray(stored.layers) && stored.layers.length<=2048)
  check(stored.transparent==null || typeof stored.transparent==='boolean')
  const doc = blank(s.canvas.width,s.canvas.height)
  const blobs = new Map(), originals = new Map()
  let remaining = budget
  async function keep(k,blob) {
    const r = await imageSize(blob)
    remaining-=r.w*r.h*4
    check(remaining>=0)
    blobs.set(k,blob)
  }
  async function mask(item) {
    if (item.mask==null) return
    const k = item.maskID ? key(item.maskID) : id()
    const data = binary(item.mask,'image/png')
    if (!blobs.has(k)) await keep(k,data)
    else {
      const old = new Uint8Array(await blobs.get(k).arrayBuffer())
      const next = new Uint8Array(await data.arrayBuffer())
      check(old.length===next.length && old.every((b,i) => b===next[i]))
    }
    return k
  }
  async function effects(items) {
    const values = []
    check(items==null || (Array.isArray(items) && items.length<=256))
    for (const f of items??[]) {
      const {maskID,...rest} = f
      values.push({...rest,first:hex(f.first),second:hex(f.second),mask:await mask(f)})
    }
    return values
  }
  async function convert(v) {
    const l = v.look, placement = v.placement
    check(v.content && Object.keys(v.content).length===1)
    const item = layer(l?.kind??'Photo')
    item.id = key(v.id)
    Object.assign(item,{x:placement.center[0],y:placement.center[1],angle:placement.angle,extent:placement.extent})
    if (l) {
      check(['Photo','Drawing','Shape','Sticker','Merged'].includes(l.kind) &&
        [l.hidden,l.locked,l.horizontal,l.vertical].every(v => typeof v==='boolean'))
      if (l.shape) check(typeof l.shape.filled==='boolean')
      Object.assign(item,attributes(l),{flipX:l.horizontal,flipY:l.vertical,outlineInk:hex(l.outlineInk),
        borderInk:hex(l.borderInk),borderAlpha:l.borderInk.a,shadowInk:hex(l.shadowInk),
        mask:await mask(l),bounds:l.maskBounds && box(l.maskBounds),effects:await effects(l.effects)})
      check(Number.isFinite(item.borderAlpha) && item.borderAlpha>=0 && item.borderAlpha<=1)
    }
    const c = v.content.text?._0
    if (c) {
      item.kind = 'Text'
      item.caption = {...textStyle(c,fonts),text:c.text,wrap:c.type?.wrapWidth??null}
    } else {
      const asset = key(v.assetID??v.id)
      if (!originals.has(asset)) {
        check(!blobs.has(asset))
        const blob = await archive.take(path+uuid(asset)+'.png','image/png')
        originals.set(asset,{blob,bounds:await imageSize(blob)})
      }
      const {blob,bounds} = originals.get(asset)
      if (l?.shape) item.shape = figure(l.shape,hex)
      else {
        item.asset = asset
        if (!blobs.has(asset)) await keep(asset,blob)
      }
      const g = v.cropGeometry
      if (g) check(typeof g.mirrorX==='boolean' && typeof g.mirrorY==='boolean')
      if (g) item.geometry = {turns:g.turns,flipX:g.mirrorX,flipY:g.mirrorY,angle:g.angle,
        horizontal:g.horizontal,vertical:g.vertical}
      const crop = box(v.content.photo._0)
      const [w,h] = g?.turns%2 ? [bounds.h,bounds.w] : [bounds.w,bounds.h]
      check(crop.x+crop.w<=w && crop.y+crop.h<=h)
      if (crop.w!==w || crop.h!==h || crop.x || crop.y) item.crop = crop
    }
    return item
  }
  if (stored.trim) doc.trim = {w:stored.trim.original.width,h:stored.trim.original.height,rect:box(stored.trim.region)}
  if (doc.trim) check(Object.values(doc.trim.rect).every(Number.isInteger))
  doc.effects = await effects(stored.canvasEffects)
  if (stored.background) {
    const photo = await convert(stored.background)
    check(photo.asset && !photo.caption)
    const bg = stored.background.look?.backdrop
    if (bg) {
      check(tiles.includes(bg.tile))
      Object.assign(doc.background,{kind:bg.kind,color:hex(bg.color),detail:hex(bg.accent),tile:bg.tile,scale:bg.scale})
    } else doc.background.kind='Photo'
    if (doc.background.kind==='Photo') Object.assign(doc.background,{asset:photo.asset,effects:photo.effects})
  } else if (stored.transparent) doc.background.kind='Transparent'
  for (const layer of stored.layers) doc.layers.push(await convert(layer))
  recipe(doc)
  const used = assetsOf(doc)
  for (const k of blobs.keys()) if (!used.has(k)) blobs.delete(k)
  const thumb = binary(s.thumbnail,'image/jpeg')
  await imageSize(thumb,true)
  const info = {id:key(identity),revision:id(),title:s.title,w:doc.w,h:doc.h,thumb,
    modified:time(s.modified),created:time(s.created??s.modified)}
  if (expires) {
    // Native retention uses whole seconds. Only reuse finer timestamps for the same retention period.
    const precise = Number.isSafeInteger(stored.expires) && Math.ceil(stored.expires/1000)*1000===expires
    const deleted = precise && Number.isSafeInteger(stored.deleted) ? stored.deleted : info.modified
    Object.assign(info,{deleted:deleted||1,expires:precise ? stored.expires : expires})
  }
  await put('documents',{id:info.id,revision:info.revision,doc,blobs,version:1})
  await put('projects',info)
}
