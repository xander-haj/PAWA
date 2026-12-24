import { assetsOf, budget, id, validate } from './model.js'
import { standardFonts, face } from './media.js'
import { validStyle, hexColor } from './preferences.js'
import { groups } from './filters.js'
import { frames, figures } from './art.js'
import { blends } from './render.js'
import { UserError } from './ui.js'

const format = 'Freestyle-Web-1'
const check = ok => { if (!ok) throw new UserError('Invalid or incomplete Freestyle web backup.') }
const allowed = (n, low, high) => Number.isFinite(n) && n >= low && n <= high
const validName = name => typeof name === 'string' && name.trim() && name.length <= 256

import { keys, get, status, unchanged, fontDirectory, appendCopies } from './library-db.js'
import { checksum, json, destination } from './portable-zip.js'
import { bitmap } from './file-checks.js'
import { openFile, protect, checkSpace } from './secure-file.js'
import { safeParse } from './vault.js'

// Collect only recipes and lengths, then stream each payload from the same logical snapshot.
export async function backup(signal,finish,locked) {
  let out=await destination(signal,locked,true)
  try {
    if (locked) out=await protect(out,signal)
    const snapshot=status(),required=new Set(),ids=[]
    const manifest={format,projects:[],fonts:[],checksums:[]}
    let payload=0
    async function inspect(blob) {
      payload+=blob.size
      check(payload<=256*1024**3 && manifest.checksums.length<1000000)
      manifest.checksums.push(await checksum(blob,signal))
    }
    for (const key of await keys('projects')) {
      signal.throwIfAborted()
      const info=await get('projects',key)
      if (info.deleted) continue
      const {doc,blobs,revision}=await get('documents',key)
      check(revision===info.revision)
      for (const l of doc.layers) if (l.caption && !standardFonts.has(l.caption.font)) required.add(l.caption.font)
      const assets=[...assetsOf(doc)].map(id => [id,blobs.get(id).size])
      for (const [id] of assets) await inspect(blobs.get(id))
      await inspect(info.thumb)
      manifest.projects.push({title:info.title,created:info.created??info.modified,doc,assets,thumb:info.thumb.size})
      ids.push(key)
    }
    if (!ids.length) throw new UserError('There are no active projects to back up.')
    const fonts=await fontDirectory()
    for (const title of required) {
      if (!fonts.has(title)) throw new UserError('Import the missing project font before backing up.')
      const {bytes}=await get('fonts',fonts.get(title))
      await inspect(new Blob([bytes]))
      manifest.fonts.push({title,size:bytes.byteLength})
    }
    manifest.crc=await checksum(json(manifest),signal)
    const headerBytes=new TextEncoder().encode(JSON.stringify(manifest))
    check(payload+4+headerBytes.length<=256*1024**3)
    if (headerBytes.length>64000000) throw new UserError('The project list is too large. Use Export All Data.')
    const header=new DataView(new ArrayBuffer(4))
    header.setUint32(0,headerBytes.length)
    await out.write(new Blob([header,headerBytes]))
    for (const [i,key] of ids.entries()) {
      signal.throwIfAborted()
      const {blobs}=await get('documents',key)
      for (const [id] of manifest.projects[i].assets) {
        signal.throwIfAborted()
        await out.write(blobs.get(id))
      }
      await out.write((await get('projects',key)).thumb)
    }
    for (const title of required) {
      signal.throwIfAborted()
      await out.write(new Blob([(await get('fonts',fonts.get(title))).bytes]))
    }
    await unchanged(snapshot)
    signal.throwIfAborted()
    finish()
    await out.close()
  } catch (error) {
    await out.abort().catch(() => console.warn('Backup cleanup interrupted.'))
    throw error
  }
}

function fields(object,allowed) {
  check(object && Object.getPrototypeOf(object)===Object.prototype &&
    Object.keys(object).every(k => allowed.includes(k)))
}
const rectangle=['x','y','w','h']
const layerFields=['id','asset','kind','x','y','extent','angle','crop','geometry','locked','hidden','opacity',
  'strength','blend','effects','flipX','flipY','tiltX','tiltY','rounding','outline','outlineInk','border',
  'borderInk','borderAlpha','frame','shadow','shadowInk','blur','dx','dy','caption','shape','bounds','mask']
const effectFields=['name','strength','amount','x','y','hue','saturation','lightness','first','second',
  'tolerance','curves','mask','shiftEdge']

export function recipe(doc) {
  fields(doc,['w','h','layers','selection','effects','trim','background'])
  if (doc.trim) {
    fields(doc.trim,['w','h','rect'])
    fields(doc.trim.rect,rectangle)
  }
  validate(doc)
  check(doc.layers.length<=2048)
  const uuid=v => typeof v==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
  for (const id of assetsOf(doc)) check(uuid(id))
  check(doc.selection==null || doc.layers.some(l => l.id===doc.selection))
  const bg = doc.background
  fields(bg,['kind','color','detail','tile','scale','effects','asset'])
  check(['White','Transparent','Color','Texture','Pattern','Photo'].includes(bg.kind))
  check(['Paper','Linen','Dots','Grid','Stripes','Checks'].includes(bg.tile))
  check(bg.kind !== 'Photo' || bg.asset)
  check(allowed(bg.scale,0.2,3) && hexColor(bg.color) && hexColor(bg.detail))
  for (const layer of doc.layers) {
    const { caption, geometry, bounds, shape } = layer
    fields(layer,layerFields)
    fields(geometry,['turns','flipX','flipY','angle','horizontal','vertical'])
    if (shape) fields(shape,['figure','fill','outline','filled','width','ratio'])
    if (layer.crop) fields(layer.crop,rectangle)
    if (bounds) {
      fields(bounds,rectangle)
      check(bounds.w>0 && bounds.h>0 && bounds.x+bounds.w<=1.0000001 && bounds.y+bounds.h<=1.0000001)
    }
    if (caption) fields(caption,['text','font','fill','stroke','width','shadow','opacity','blur','x','y',
      'alignment','tracking','spacing','curve','bend','highlight','marker','wrap','deviceFont'])
    check(uuid(layer.id) && ['Photo','Sticker','Merged','Drawing','Shape','Text'].includes(layer.kind))
    check([layer.hidden,layer.locked,layer.flipX,layer.flipY,geometry?.flipX,geometry?.flipY]
      .every(v => typeof v==='boolean') && allowed(layer.borderAlpha,0,1))
    check(validName(layer.kind) && [layer.asset,caption,shape].filter(Boolean).length === 1)
    check([layer.x,layer.y,layer.extent,layer.opacity].every(Number.isFinite))
    check(validName(layer.id) && blends.includes(layer.blend) && frames.includes(layer.frame))
    check(allowed(layer.outline,0,8) && allowed(layer.border,0,20) && allowed(layer.rounding,0,50))
    check(allowed(layer.shadow,0,1) && allowed(layer.blur,0,8) && allowed(layer.dx,-12,12) && allowed(layer.dy,-12,12))
    check(allowed(layer.tiltX,-1,1) && allowed(layer.tiltY,-1,1) && allowed(layer.strength,0,1))
    check([layer.shadowInk,layer.outlineInk,layer.borderInk].every(hexColor))
    check(geometry && [0,1,2,3].includes(geometry.turns) && allowed(geometry.angle,-45,45) &&
      allowed(geometry.horizontal,-1,1) && allowed(geometry.vertical,-1,1))
    if (bounds) check([bounds.x,bounds.y,bounds.w,bounds.h].every(n => allowed(n,0,1)))
    if (caption) check(validStyle(caption) && (caption.wrap == null || allowed(caption.wrap,1,250000)))
    if (shape) check(typeof shape.filled==='boolean' && hexColor(shape.fill) && hexColor(shape.outline) &&
      figures.includes(shape.figure) && allowed(shape.ratio,0.3,3) && allowed(shape.width,0,16))
  }
  const effects = Object.values(groups).flat()
  for (const item of [doc,bg,...doc.layers]) {
    check(item.effects.length<=256)
    for (const effect of item.effects) {
      fields(effect,effectFields)
      check(effects.includes(effect.name) && [effect.first,effect.second].every(hexColor))
      check([effect.amount,effect.hue,effect.saturation,effect.lightness].every(n => allowed(n,-1,1)))
      check([effect.x,effect.y,effect.strength,effect.tolerance].every(n => allowed(n,0,1)))
      check(effect.curves.length === 4 && effect.curves.every(c => c.length === 5 && c.every(n => allowed(n,0,1))))
    }
  }
}

export async function restoreBackup(source,signal,finish) {
  const file=await openFile(source,signal)
  check(file.size>4 && file.size<=256*1024**3)
  const length=new DataView(await (await file.slice(0,4)).arrayBuffer()).getUint32(0)
  let offset=4+length
  check(length<=64000000 && offset<=file.size)
  const manifest=safeParse(await (await file.slice(4,offset)).text())
  fields(manifest,['format','projects','fonts','checksums','crc'])
  // Earlier Freestyle-Web-1 archives predate checksums. A partial integrity table is invalid.
  if (Object.hasOwn(manifest,'crc') || Object.hasOwn(manifest,'checksums')) {
    const {crc,...content}=manifest
    check(Array.isArray(content.checksums) && content.checksums.length<=1000000)
    check(crc===await checksum(json(content),signal))
  }
  let part=0
  check(manifest?.format===format && Array.isArray(manifest.projects) && manifest.projects.length &&
    manifest.projects.length<=1000000 && Array.isArray(manifest.fonts) && manifest.fonts.length<=1000000)
  for (const p of manifest.projects) fields(p,['title','created','doc','assets','thumb'])
  for (const f of manifest.fonts) fields(f,['title','size'])
  await checkSpace(file.size)
  async function take(size,type) {
    signal.throwIfAborted()
    check(Number.isSafeInteger(size) && size>0 && offset+size<=file.size)
    offset+=size
    const data=await file.slice(offset-size,offset,type)
    if (manifest.checksums) check(manifest.checksums[part++]===await checksum(data,signal))
    return data
  }
  async function image(size,thumb=false,remaining=budget) {
    const type=thumb?'image/jpeg':'image/png'
    check(size<=(thumb?2000000:100000000))
    const blob=await take(size,type)
    const decoded=await bitmap(blob,thumb?360:4096,remaining,type)
    const cost=decoded.width*decoded.height*4
    decoded.close()
    return {blob,cost}
  }
  const required=new Set()
  await appendCopies(async put => {
    for (const {title,created,doc,assets,thumb} of manifest.projects) {
      check(typeof title==='string' && title.trim() && title.length<=400 && Number.isSafeInteger(created) &&
        Array.isArray(assets))
      recipe(doc)
      const keys=assetsOf(doc),blobs=new Map()
      let remaining=budget
      for (const [key,size] of assets) {
        check(keys.delete(key))
        const {blob,cost}=await image(size,false,remaining)
        remaining-=cost
        blobs.set(key,blob)
      }
      check(!keys.size)
      for (const l of doc.layers) if (l.caption && !standardFonts.has(l.caption.font)) required.add(l.caption.font)
      const identity={id:id(),revision:id()}
      await put('documents',{...identity,version:1,doc:{...doc,selection:null},blobs})
      await put('projects',{...identity,title,created,modified:Date.now(),w:doc.w,h:doc.h,
        thumb:(await image(thumb,true)).blob})
    }
    const saved=await fontDirectory()
    for (const {title,size} of manifest.fonts) {
      check(required.delete(title) && size<=20000000)
      const bytes=await (await take(size)).arrayBuffer()
      const record={id:id(),title,bytes}
      await face(record)
      if (saved.has(title)) {
        const old=(await get('fonts',saved.get(title))).bytes
        const incoming=new Uint8Array(bytes)
        check(old.byteLength===size && new Uint8Array(old).every((b,i) => incoming[i]===b))
      } else await put('fonts',record)
    }
    signal.throwIfAborted()
    if (manifest.checksums) check(part===manifest.checksums.length)
    check(offset===file.size && [...required].every(name => saved.has(name)))
  },() => { signal.throwIfAborted(); finish() })
  return manifest.projects.length
}
