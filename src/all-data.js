import { backupSaved } from './secure-file.js'
import { encrypted } from './library-db.js'
import { bitmap as checkedImage } from './file-checks.js'
import { writeZip, openBackup, json, check } from './portable-zip.js'
import { uuid, readSettings, settingsFile, fontTitle } from './portable-settings.js'
import { writeProject, readProject, date, time, imageSize } from './portable-project.js'
import { copy, encode, long } from './pixels.js'
import { all, get } from './storage.js'
import { face, standardFonts } from './media.js'
import { keys, status, stageLibrary, unchanged, total } from './library-db.js'
import { button, modal, el, note, report, waitForUnlock } from './ui.js'

const png = 'image/png'
const albumRoot = k => 'Collections/'+uuid(k)+'/'
const stickerRoot = k => 'Stickers/'+uuid(k)+'/'
function folder(info) {
  return info.deleted ? 'RecentlyDeleted/'+uuid(info.id)+'_'+Math.ceil(info.expires/1000)+'/' :
    'Projects/'+uuid(info.id)+'/'
}
async function exportLibrary(job) {
  await writeZip(job,async append => {
    const snapshot = status()
    const albums = await keys('albums'), stickers = await keys('stickers'), fonts = await keys('fonts')
    const projects = await keys('projects')
    const fontNames = Object.create(null)
    job.count = 2+albums.length+(await keys('photos')).length*2+stickers.length*3+fonts.length
    let inspected = 0
    const titles = new Set()
    for (const k of projects) {
      job.signal.throwIfAborted()
      const {doc} = await get('documents',k)
      for (const layer of doc.layers) if (layer.caption) titles.add(layer.caption.font)
      const photos = new Set(doc.layers.filter(l => l.asset).map(l => l.asset))
      const bg = doc.background
      if (bg.asset) photos.add(bg.asset)
      job.count += 1+photos.size+doc.layers.filter(l => l.shape).length+
        (['Color','Pattern','Texture'].includes(bg.kind)?1:0)
      job.update('Checking projects',++inspected,projects.length,'projects')
    }
    for (const k of fonts) {
      const f = await get('fonts',k)
      const suffix = new DataView(f.bytes).getUint32(0)===0x4f54544f?'otf':'ttf'
      fontNames[uuid(k)] = f.title
      titles.delete(f.title)
      await append('Fonts/'+uuid(k)+'.'+suffix,new Blob([f.bytes]))
    }
    check([...titles].every(name => standardFonts.has(name)))
    const settings = settingsFile(snapshot,await all('numbers'),fontNames)
    readSettings(settings,new Map(Object.values(fontNames).map(title => [title,title])))
    await append('settings.json',json(settings))
    for (const k of albums) {
      const a = await get('albums',k)
      const root = albumRoot(k)
      await append(root+'collection.json',json({id:uuid(k),name:a.title,photos:a.photos.map(uuid),
        created:date(a.created??a.modified),modified:date(a.modified)}))
      for (const photo of a.photos) {
        const record = await get('photos',photo)
        await append(root+uuid(photo)+'.png',record.blob)
        await append(root+uuid(photo)+'-thumb.png',record.thumb)
      }
    }
    for (const k of stickers) {
      const sticker = await get('stickers',k)
      await append(stickerRoot(k)+'title.txt',new Blob([sticker.name]))
      await append(stickerRoot(k)+'image.png',sticker.blob)
      await append(stickerRoot(k)+'thumb.png',sticker.thumb)
    }
    for (const k of projects) {
      const info = await get('projects',k)
      await writeProject(folder(info),info,await get('documents',k),append)
    }
    await unchanged(snapshot)
  })
}

async function thumbnail(blob,edge,archive,path) {
  await imageSize(blob)
  if (archive.entries.has(path)) {
    const thumb = await archive.take(path,png)
    const bounds = await imageSize(thumb)
    check(Math.max(bounds.w,bounds.h)<=edge)
    return thumb
  }
  const bitmap = await checkedImage(blob)
  try { return await encode(copy(bitmap,Math.min(edge,long(bitmap)))) }
  finally { bitmap.close() }
}
async function restoreLibrary(job,source) {
  const snapshot = status()
  const archive = await openBackup(source,job)
  const file = await archive.read('settings.json')
  check(file.fontNames && typeof file.fontNames==='object' && !Array.isArray(file.fontNames))
  const paths = [...archive.entries.keys()]
  await stageLibrary(snapshot,async (next,put) => {
    const fonts = new Map()
    for (const path of paths.filter(p => p.startsWith('Fonts/'))) {
      const match = /^Fonts\/([A-F0-9-]+)\.(otf|ttf)$/.exec(path)
      check(match && archive.entries.get(path).size<=20000000)
      const id = uuid(match[1])
      check(id===match[1])
      const bytes = await (await archive.take(path)).arrayBuffer()
      check([0x10000,0x4f54544f,0x74727565].includes(new DataView(bytes).getUint32(0)))
      const name = file.fontNames[id]
      const record = {id:id.toLowerCase(),bytes,title:fontTitle(name,fonts)}
      check(![...fonts.values()].includes(record.title))
      await face(record)
      fonts.set(name,record.title)
      await put('fonts',record)
    }
    check(fonts.size===Object.keys(file.fontNames).length)
    next.settings = readSettings(file,fonts)
    for (const name of ['remind','lockAfter']) {
      if (snapshot.settings[name]!=null) next.settings[name]=snapshot.settings[name]
    }
    next.policy = snapshot.policy.enabled ? snapshot.policy : file.policy
    for (const [id,count] of Object.entries(file.numbers)) await put('numbers',{id,count})
    for (const path of paths) {
      job.signal.throwIfAborted()
      const [type,dir,filename] = path.split('/')
      if (type==='Collections' && filename==='collection.json') {
        const a = await archive.read(path)
        check(uuid(a.id)===dir && typeof a.name==='string' && a.name.trim() && a.name.length<=400)
        const record = {id:dir.toLowerCase(),title:a.name,photos:[],created:time(a.created??a.modified),
          modified:time(a.modified)}
        check(Array.isArray(a.photos))
        for (const value of a.photos) {
          const id = uuid(value).toLowerCase()
          const blob = await archive.take(albumRoot(dir)+uuid(id)+'.png',png)
          const thumb = await thumbnail(blob,384,archive,albumRoot(dir)+uuid(id)+'-thumb.png')
          record.cover ??= thumb
          record.photos.push(id)
          await put('photos',{id,blob,thumb})
        }
        await put('albums',record)
      } else if (type==='Stickers' && filename==='title.txt') {
        const root = stickerRoot(dir)
        check(archive.entries.get(path).size<=4096)
        const name = new TextDecoder('utf-8',{fatal:true}).decode(await (await archive.take(root+'title.txt')).arrayBuffer())
        check(name.trim() && name.length<=240)
        const blob = await archive.take(root+'image.png',png)
        await put('stickers',{id:dir.toLowerCase(),name,category:'Mine',blob,thumb:await thumbnail(blob,180,archive,root+'thumb.png')})
      } else if (['Projects','RecentlyDeleted'].includes(type) && filename==='project.json') {
        const deleted = type==='RecentlyDeleted'
        const [k,seconds] = dir.split('_')
        check(dir===(deleted ? uuid(k)+'_'+Number(seconds) : uuid(k)))
        const expires = deleted ? Number(seconds)*1000 : null
        check(!deleted || (Number.isSafeInteger(expires) && expires>0 && expires<=8640000000000000))
        await readProject(type+'/'+dir+'/',uuid(k),expires,archive,fonts,put)
      }
    }
    check(!archive.entries.size)
    const required = total(next)
    const raise = next.policy.enabled && required>next.policy.limit
    await job.confirm(snapshot.policy.enabled,raise ? required : null)
    if (raise) next.policy = {...next.policy,limit:required}
    job.seal()
  })
  location.reload()
}

async function transfer(source,locked=false) {
  const m = modal(source?'Import All Data':'Export All Data')
  m.dialog.classList.add('settings','transfer')
  const control = new AbortController()
  const meter = el('progress'), label = note('Preparing files…')
  label.setAttribute('role','status')
  meter.setAttribute('aria-label','Transfer progress')
  meter.style.width='100%'
  m.head.lastChild.remove()
  m.body.append(meter,label)
  const cancel = button('Cancel',() => control.abort())
  m.foot.append(cancel)
  m.dialog.oncancel = event => { event.preventDefault(); if (!cancel.disabled) control.abort() }
  const job = {
    signal:control.signal,locked,
    update(phase,done,count,unit='files') {
      meter.max=count
      meter.value=done
      label.textContent=phase+' · '+done.toLocaleString()+' of '+count.toLocaleString()+' '+unit+
        ' · '+(count-done).toLocaleString()+' remaining'
    },
    confirm(keepLimit,required) {
      control.signal.throwIfAborted()
      m.body.replaceChildren(el('strong','','Replace all saved data on this device?'),
        note(encrypted()?'The library will keep its current password.':'The restored library will be stored without encryption.'),
        note('Projects, collections, photos, stickers, fonts, Recently Deleted and preferences will be replaced. '+
          (required?'This backup exceeds the limit. Raise it to '+required.toLocaleString()+' bytes to continue.' :
            keepLimit?'Your current storage limit will stay in effect.':'Backup storage controls will be applied.')))
      return new Promise((resolve,reject) => {
        control.signal.addEventListener('abort',() => reject(control.signal.reason),{once:true})
        m.foot.append(button(required?'Raise Limit and Replace All Data':'Replace All Data',resolve,'danger'))
        cancel.focus()
      })
    },
    seal() {
      control.signal.throwIfAborted()
      cancel.disabled=true
      m.foot.replaceChildren()
      m.body.replaceChildren(note('Finishing…'))
    }
  }
  try {
    if (source) await restoreLibrary(job,source)
    else {
      await exportLibrary(job)
      await backupSaved(job.confirmed,Date.now())
    }
  } catch (error) {
    if (!control.signal.aborted && error.name!=='AbortError') report(error,'Transfer failed. Check the backup and available storage.')
  } finally { m.close() }
}
export function exportAll(locked=encrypted()) {
  return transfer(null,typeof locked==='boolean'?locked:encrypted())
}
export function importAll(folder=false) {
  const field = el('input')
  field.type='file'
  if (folder && !('webkitdirectory' in field)) {
    report(null,'Folder import is unavailable. Choose a backup file instead.')
    return
  }
  if (folder) field.webkitdirectory=true
  else field.accept='.zip,.locked,application/zip'
  field.onchange = async () => {
    await waitForUnlock()
    if (field.files.length) return transfer(folder?[...field.files]:field.files[0])
  }
  field.click()
}
