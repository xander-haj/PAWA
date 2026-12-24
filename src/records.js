import { names, policyValid } from './db-engine.js'
import { recipe } from './backup.js'
import { assetsOf, validSize, budget } from './model.js'
import { validate, hexColor } from './preferences.js'
import { validateSets } from './text-palette.js'
import { dimensions, checkFont } from './file-checks.js'
import { UserError } from './ui.js'

function check(value) {
  if (!value) throw new UserError('Invalid library record. Keep the original data and check your backup.')
}
const uuid=value => typeof value==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
const label=(v,max=400) => typeof v==='string' && v.trim() && v.length<=max
const date=n => Number.isSafeInteger(n) && Math.abs(n)<=8640000000000000
export function validKey(name,id) {
  check(names.includes(name) && (name==='numbers'?label(id,500):uuid(id)))
}
export function inspectControl(value) {
  const {epoch,prefix,version,sizes,policy,settings:s,salt}=value
  fields(value,['epoch','prefix','version','sizes','policy','settings','salt'])
  fields(policy,['enabled','warnings','threshold','limit'])
  fields(s,['','sets','recent','alignment','tab','size','last','export','backupAt','remind','lockAfter'])
  check(uuid(epoch) && ['','next-'].includes(prefix) && Number.isSafeInteger(version) && version>=0)
  check(names.every(n => Number.isSafeInteger(sizes[n]) && sizes[n]>=0) && Object.keys(sizes).length===names.length)
  check(policyValid(policy) && (!salt || (salt instanceof Uint8Array && salt.length===16)))
  check(s && typeof s==='object' && !Array.isArray(s))
  if (s['']!=null) validate(s[''])
  if (s.sets!=null) validateSets(s.sets)
  if (s.recent!=null) check(Array.isArray(s.recent) && s.recent.length<=24 && s.recent.every(hexColor))
  if (s.tab!=null) check(['Projects','Collections'].includes(s.tab))
  if (s.last!=null) check(uuid(s.last))
  if (s.alignment!=null) check(typeof s.alignment==='boolean')
  if (s.size!=null) {
    fields(s.size,['w','h'])
    check(validSize(s.size.w) && validSize(s.size.h))
  }
  if (s.export!=null) {
    const e=s.export
    fields(e,['pattern','resolution','format','backing','quality'])
    check(['Ask every time','PNG','JPEG'].includes(e.format) && [25,50,75,100].includes(e.resolution) &&
      label(e.pattern,400) && hexColor(e.backing) && Number.isFinite(e.quality) && e.quality>=1 && e.quality<=100)
  }
  if (s.remind!=null) check([0,1,7,30].includes(s.remind))
  if (s.backupAt!=null) check(date(s.backupAt))
  if (s.lockAfter!=null) check([1,5,15,30,60].includes(s.lockAfter))
  return value
}
function fields(value,list) {
  check(value && Object.getPrototypeOf(value)===Object.prototype &&
    Object.keys(value).every(k => list.includes(k)))
}
const image=async (value,max,type='image/png') => {
  check(value instanceof Blob && value.type===type)
  return dimensions(value,max,budget,type)
}
export async function inspectSticker({id,name,category,thumb}) {
  validKey('stickers',id)
  check(label(name,240) && category==='Mine')
  await image(thumb,180)
}
export async function inspectRecord(name,r) {
  validKey(name,r.id)
  if (name==='projects') {
    fields(r,['id','title','created','modified','revision','deleted','expires','w','h','thumb'])
    check(label(r.title) && date(r.modified) && (r.created==null || date(r.created)) &&
      uuid(r.revision) && validSize(r.w) && validSize(r.h))
    check((r.deleted==null && r.expires==null) || (date(r.deleted) && date(r.expires) && r.expires>r.deleted))
    await image(r.thumb,360,'image/jpeg')
  } else if (name==='documents') {
    fields(r,['id','doc','blobs','version','revision'])
    check(uuid(r.revision) && r.version===1 && r.blobs instanceof Map)
    recipe(r.doc)
    const ids=assetsOf(r.doc)
    check(ids.size===r.blobs.size)
    const sizes=new Map()
    let remaining=budget
    for (const id of ids) {
      check(uuid(id))
      const {w,h}=await image(r.blobs.get(id),4096)
      sizes.set(id,{w,h})
      remaining-=w*h*4
      check(remaining>=0)
    }
    for (const layer of r.doc.layers) if (layer.asset && layer.crop) {
      const size=sizes.get(layer.asset)
      const {x,y,w,h}=layer.crop
      const rotated=layer.geometry.turns%2
      check(x+w<=(rotated?size.h:size.w) && y+h<=(rotated?size.w:size.h))
    }
  } else if (name==='albums') {
    fields(r,['id','title','photos','modified','created','cover'])
    check(label(r.title) && date(r.modified) && (r.created==null || date(r.created)) &&
      Array.isArray(r.photos) && r.photos.every(uuid) && new Set(r.photos).size===r.photos.length)
    if (r.cover) await image(r.cover,384)
  } else if (name==='photos' || name==='stickers') {
    fields(r,name==='photos'?['id','blob','thumb']:['id','blob','thumb','name','category'])
    if (name==='stickers') await inspectSticker(r)
    else await image(r.thumb,384)
    await image(r.blob,4096)
  } else if (name==='fonts') {
    fields(r,['id','title','bytes'])
    check(label(r.title,256))
    checkFont(r.bytes)
  } else {
    fields(r,['id','count'])
    check(Number.isSafeInteger(r.count) && r.count>0)
  }
}
