import { protect, openFile, checkSpace } from './secure-file.js'
import { safeParse } from './vault.js'
import { zipWriter } from './install.js'
import { UserError } from './ui.js'
import { download } from './export.js'

export function check(ok) {
  if (!ok) throw new UserError('Invalid, incomplete or unsupported Freestyle All Data backup.')
}
const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8',{fatal:true})
export const json = value => new Blob([JSON.stringify(value)],{type:'application/json'})
export const parse = async blob => safeParse(decoder.decode(await blob.arrayBuffer()))
const table = Uint32Array.from({length:256},(_,n) => {
  for (let i=0;i<8;i++) n = (n>>>1) ^ (n&1 ? 0xedb88320 : 0)
  return n
})
export async function checksum(blob,signal) {
  let crc = -1
  for (let start=0;start<blob.size;start+=1048576) {
    signal.throwIfAborted()
    const chunk = new Uint8Array(await blob.slice(start,start+1048576).arrayBuffer())
    for (let i=0;i<chunk.length;i++) crc = (crc>>>8) ^ table[(crc^chunk[i])&255]
  }
  return (~crc)>>>0
}
function record(...fields) {
  const data = new Uint8Array(fields.reduce((n,v) => n+v.length,0))
  let offset = 0
  for (const field of fields) { data.set(field,offset); offset+=field.length }
  return data
}
function number(n,length=4) {
  const array = new Uint8Array(length)
  for (let i=0;i<length;i++) { array[i] = n%256; n = Math.floor(n/256) }
  return array
}
const short = n => number(n,2), wide = n => number(n,8)
const max = 0xffffffff
// This shared ZIP profile uses known local sizes. Individual members are bounded, while
// the aggregate archive can require 64-bit offsets, directory sizes or member counts.
function directory(entry,central) {
  const {path,offset,method,crc,packed,size} = entry
  const name = utf8.encode(path)
  const extra = central && offset>=max ? record(short(1),short(8),wide(offset)) : new Uint8Array()
  return record(central ? record(number(0x02014b50),short(45)) : number(0x04034b50),
    short(offset>=max ? 45 : 20),short(2048),short(method),short(0),short(33),
    number(crc),number(packed),number(size),short(name.length),short(extra.length),
    central ? record(new Uint8Array(10),number(Math.min(offset,max))) : [],name,extra)
}
function footer(count,start,size) {
  const big = count>=65535 || start>=max || size>=max
  const n = short(Math.min(count,65535))
  return record(big ? record(number(0x06064b50),wide(44),short(45),short(45),wide(0),
    wide(count),wide(count),wide(size),wide(start),number(0x07064b50),number(0),wide(start+size),number(1)) : [],
    number(0x06054b50),number(0),n,n,number(Math.min(size,max)),number(Math.min(start,max)),short(0))
}

export function validPath(path,size) {
  check(typeof path==='string' && path.length<=160 && path.split('/').every(p => /^[A-Za-z0-9_-]+(?:\.[a-z]+)?$/.test(p)))
  const limit=path==='manifest.json'?128*1024**2:path==='settings.json'?16*1024**2:
    path.endsWith('.json')?402653184:100000000
  check(Number.isSafeInteger(size) && size>0 && size<=limit)
}
async function workerWriter(name,signal) {
  const worker = zipWriter()
  const error = new UserError('Couldn’t save the ZIP. Check available storage and browser file support.')
  let failed = false, closed = false
  function send(message) {
    return new Promise((resolve,reject) => {
      if (failed || closed) return reject(error)
      worker.onerror = worker.onmessageerror = () => { failed=true; reject(error) }
      worker.onmessage = event => event.data===true ? resolve() : reject(error)
      worker.postMessage(message,message instanceof ArrayBuffer ? [message] : [])
    })
  }
  async function finish(flush) {
    if (closed) return
    try { await send({close:true,flush}) }
    finally { closed=true; worker.terminate() }
  }
  try { await send({open:name}) }
  catch (error) { worker.terminate(); throw error }
  return {
    async write(part) {
      if (part instanceof Uint8Array) return send(part.slice().buffer)
      for (let offset=0;offset<part.size;offset+=1048576) {
        signal.throwIfAborted()
        await send(await part.slice(offset,offset+1048576).arrayBuffer())
      }
    },
    close: () => finish(true),
    abort: () => finish(false)
  }
}

async function exportFolder() {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('freestyle-exports',{create:true})
}

// A reload may interrupt the delayed cleanup of a download. Leave recent downloads alone.
export async function discardOldExports() {
  if (!navigator.storage?.getDirectory) return
  const folder = await exportFolder()
  for await (const [name,file] of folder.entries()) {
    if (file.kind!=='file' || !/^[a-f0-9-]{36}\.zip$/.test(name)) continue
    if ((await file.getFile()).lastModified<Date.now()-86400000) await folder.removeEntry(name)
  }
}
export async function destination(signal,locked,project=false) {
  const suggestedName=(project?'Freestyle-web.freestyle':'Freestyle-Backup.zip')+(locked?'.locked':'')
  if (window.showSaveFilePicker && navigator.userActivation?.isActive!==false) {
    const file = await window.showSaveFilePicker({suggestedName,types:locked?[{description:'Encrypted backup',accept:{'application/octet-stream':['.locked']}}]:
      project?[{description:'Freestyle projects',accept:{'application/octet-stream':['.freestyle']}}]:
      [{description:'ZIP',accept:{'application/zip':['.zip']}}]})
    const stream=await file.createWritable()
    return {
      write:part => stream.write(part),
      async close() { await stream.close(); return true },
      abort:() => stream.abort()
    }
  }
  if (!navigator.storage?.getDirectory) throw new UserError('Use a browser with writable file storage to export a ZIP.')
  const root = await exportFolder()
  const name = crypto.randomUUID()+'.zip'
  const temp = await root.getFileHandle(name,{create:true})
  const clear = () => root.removeEntry(name)
  let writer
  try { writer = temp.createWritable ? await temp.createWritable() : await workerWriter(name,signal) }
  catch (error) { await clear(); throw error }
  return {
    write: part => writer.write(part),
    async close() {
      await writer.close()
      download(await temp.getFile(),suggestedName)
      setTimeout(() => clear().catch(() => console.warn('Temporary export cleanup failed.')),120000)
    },
    async abort() { try { await writer.abort() } finally { await clear() } }
  }
}

export async function writeZip(job,produce) {
  let output = await destination(job.signal,job.locked)
  if (job.locked) {
    try { output=await protect(output,job.signal) }
    catch (error) { await output.abort(); throw error }
  }
  let offset = 0
  const entries = new Map()
  let expanded=0
  async function write(part) {
    job.signal.throwIfAborted()
    await output.write(part)
    offset += part.size ?? part.length
  }
  async function append(path,file) {
    validPath(path,file.size)
    expanded+=file.size
    check(expanded<=256*1024**3)
    check(!entries.has(path) && entries.size<1000000)
    if (path==='settings.json') await parse(file)
    const crc = await checksum(file,job.signal)
    let data = file
    if (path.endsWith('.json') && typeof CompressionStream === 'function') {
      let stream
      try { stream = new CompressionStream('deflate-raw') } catch { stream = null }
      if (stream) {
        const packed = await new Response(file.stream().pipeThrough(stream,{signal:job.signal})).blob()
        if (packed.size<file.size) data = packed
      }
    }
    const entry = {path,offset,method:data===file ? 0 : 8,crc,packed:data.size,size:file.size}
    entries.set(path,entry)
    await write(directory(entry,false))
    await write(data)
    job.update('Exporting',entries.size,job.count)
  }
  try {
    await produce(append)
    const files = Array.from(entries.values(),({path,crc,size}) => ({path,crc,size}))
    await append('manifest.json',json({format:'Freestyle-All-1',files}))
    const start = offset
    let group = []
    for (const entry of entries.values()) {
      group.push(directory(entry,true))
      if (group.length===512) { await write(new Blob(group)); group=[] }
    }
    if (group.length) await write(new Blob(group))
    await write(footer(entries.size,start,offset-start))
    job.signal.throwIfAborted()
    job.seal()
    job.confirmed=await output.close()
  } catch (error) {
    await output.abort().catch(() => console.warn('Couldn’t discard temporary archive.'))
    throw error
  }
}

async function indexZip(file,job) {
  const entries = new Map()
  let offset = 0
  async function read(n) {
    check(offset+n<=file.size)
    const data = new Uint8Array(await (await file.slice(offset,offset+n)).arrayBuffer())
    offset += n
    return data
  }
  const equal = (a,b) => check(a.length===b.length && a.every((x,i) => x===b[i]))
  while (true) {
    job.signal.throwIfAborted()
    const start = offset
    const head = await read(30)
    const view = new DataView(head.buffer)
    if (view.getUint32(0,true)===0x02014b50) { offset=start; break }
    const length = view.getUint16(26,true)
    check(length>0 && length<=160 && entries.size<1000000)
    const name = await read(length), path = decoder.decode(name)
    const method = view.getUint16(8,true), packed = view.getUint32(18,true), size = view.getUint32(22,true)
    validPath(path,size)
    check(!entries.has(path) && (method===0 ? packed===size : method===8 && packed<=size && path.endsWith('.json')))
    const entry = {path,offset:start,method,packed,size,crc:view.getUint32(14,true),data:offset}
    equal(record(head,name),directory(entry,false))
    entries.set(path,entry)
    offset+=packed
    check(offset<=file.size)
    job.update('Reading ZIP',offset,file.size,'bytes')
  }
  const start = offset
  for (const entry of entries.values()) {
    job.signal.throwIfAborted()
    const expected = directory(entry,true)
    equal(await read(expected.length),expected)
  }
  const end = footer(entries.size,start,offset-start)
  equal(await read(end.length),end)
  check(offset===file.size)
  return entries
}
async function inflate(blob,size,signal) {
  let stream
  try { stream = new DecompressionStream('deflate-raw') }
  catch { throw new UserError('Extract this ZIP first, then choose Import from folder.') }
  const reader = blob.stream().pipeThrough(stream,{signal}).getReader()
  const chunks = []
  let remaining = size
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    remaining -= value.length
    if (remaining<0) { await reader.cancel(); check(false) }
    chunks.push(value)
  }
  check(!remaining)
  return new Blob(chunks)
}

export async function openBackup(source,job) {
  const folder = Array.isArray(source)
  if (!folder) source=await openFile(source,job.signal)
  const entries = folder ? new Map() : await indexZip(source,job)
  if (folder) check(source.length<=1000000)
  if (folder) for (const file of source) {
    const path = file.webkitRelativePath.split('/').slice(1).join('/')
    if (path.split('/').at(-1)==='.DS_Store') continue
    validPath(path,file.size)
    check(!entries.has(path) && entries.size<1000000)
    entries.set(path,{file,size:file.size})
  }
  const count = entries.size
  let aggregate=0
  for (const e of entries.values()) {
    aggregate+=e.size
    check(Number.isSafeInteger(aggregate) && aggregate<=256*1024**3)
  }
  await checkSpace(aggregate)
  async function take(path,type='') {
    job.signal.throwIfAborted()
    const e = entries.get(path)
    check(e)
    entries.delete(path)
    let data = e.file || await source.slice(e.data,e.data+e.packed)
    if (e.method===8) data = await inflate(data,e.size,job.signal)
    if (e.crc!=null) check(await checksum(data,job.signal)===e.crc)
    job.update('Checking files',count-entries.size,count)
    return data.slice(0,data.size,type)
  }
  check(entries.get('manifest.json')?.size<=128*1024*1024)
  check(entries.get('settings.json')?.size<=16*1024*1024)
  const manifest = await parse(await take('manifest.json'))
  check(Object.keys(manifest).every(k => ['format','files'].includes(k)))
  check(manifest.format==='Freestyle-All-1' && Array.isArray(manifest.files) && manifest.files.length===entries.size)
  for (const item of manifest.files) {
    const {path,size,crc}=item
    check(Object.keys(item).length===3)
    const e = entries.get(path)
    check(e && !e.listed && e.size===size && Number.isInteger(crc) && (folder || e.crc===crc))
    Object.assign(e,{crc,listed:true})
    check(crc>=0 && crc<=max)
  }
  return { entries, take, read: async path => parse(await take(path)) }
}
