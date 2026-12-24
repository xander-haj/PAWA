import { askKey, newSalt, seal, unseal } from './vault.js'
import { UserError, button, modal, note, report } from './ui.js'
import { saveSettings } from './library-db.js'

const magic='FSTYLE01'
const block=1024*1024
const overhead=28
const header=24
const context=(index,end) => magic+':'+index+':'+(end?'final':'data')
const invalid=() => new UserError('Invalid or incomplete encrypted backup.')

// Fixed-size authenticated frames allow random reads without decrypting a multi-GB file into memory.
// The last (possibly empty) frame is authenticated separately so truncation cannot remove a suffix.
export async function protect(output,signal) {
  const salt=newSalt()
  const key=await askKey('Encrypt backup',salt,null,true)
  let pending=new Blob(),index=0
  await output.write(new Blob([magic,salt]))
  async function frame(part,end) {
    signal.throwIfAborted()
    const data=await seal(key,await part.arrayBuffer(),context(index++,end))
    await output.write(data)
  }
  return {
    async write(data) {
      const bytes=new Blob([pending,data])
      let i=0
      while (i+block<=bytes.size) {
        await frame(bytes.slice(i,i+block),false)
        i+=block
      }
      pending=bytes.slice(i)
    },
    async close() {
      await frame(pending,true)
      return output.close()
    },
    abort:() => output.abort()
  }
}
export async function openFile(file,signal) {
  if (await file.slice(0,8).text()!==magic) return file
  const body=file.size-header
  if (body<overhead) throw invalid()
  const count=Math.floor(body/(block+overhead))
  const size=body-(count+1)*overhead
  if (size<0 || size<count*block) throw invalid()
  const salt=new Uint8Array(await file.slice(8,header).arrayBuffer())
  const read=(key,n) => {
    const start=header+n*(block+overhead)
    return unseal(key,file.slice(start,start+block+overhead),context(n,n===count))
  }
  const key=await askKey('Unlock backup',salt,k => read(k,count))
  let last=-1,buffer
  return {
    size,
    async slice(start,end,type) {
      if (start<0 || end>size || end<start) throw invalid()
      const parts=[]
      while (start<end) {
        signal.throwIfAborted()
        const n=Math.floor(start/block)
        if (n!==last) { buffer=await read(key,n); last=n }
        const length=Math.min(end-start,block-start%block)
        parts.push(new Uint8Array(buffer,start%block,length))
        start+=length
      }
      return new Blob(parts,{type})
    }
  }
}
export async function checkSpace(bytes) {
  const storage=navigator.storage
  if (!storage?.estimate) return
  const {usage,quota}=await storage.estimate()
  if (quota>0 && quota-usage<bytes) throw new UserError('Insufficient site storage to stage this backup.')
}
export async function backupSaved(confirmed,when) {
  const remember=() => saveSettings({backupAt:when}).catch(() => {
    report(null,'The backup was saved, but its date could not be recorded. Check browser storage.')
  })
  if (confirmed) return remember()
  // A download link offers no completion event. Never record a canceled browser download as saved.
  const m=modal('Did the backup finish?')
  m.body.append(note('Check the file in Downloads. Confirm only after the file has finished saving.'))
  m.foot.append(button('Cancel',m.close),button('Backup saved',async () => {
    await remember()
    m.close()
  },'primary'))
}
