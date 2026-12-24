// Dedicated worker for browsers where private files only have synchronous write access.
// The caller waits for acknowledgement before sending another buffer.
let handle, offset = 0
self.onmessage = async ({data}) => {
  try {
    if (data?.open) {
      if (handle || offset || typeof data.open!=='string' ||
          !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.zip$/.test(data.open)) throw Error()
      const root = await navigator.storage.getDirectory()
      const folder = await root.getDirectoryHandle('freestyle-exports')
      const file = await folder.getFileHandle(data.open)
      handle = await file.createSyncAccessHandle()
    } else if (data?.close===true && typeof data.flush==='boolean') {
      if (handle) {
        if (data.flush) await handle.flush()
        await handle.close()
        handle = null
      }
    } else {
      if (!handle || !(data instanceof ArrayBuffer) || data.byteLength>1048576) throw Error()
      let bytes = new Uint8Array(data)
      while (bytes.length) {
        const n = await handle.write(bytes,{at:offset})
        if (!n) throw new Error('Couldn’t write the temporary archive.')
        offset+=n
        bytes=bytes.subarray(n)
      }
    }
    self.postMessage(true)
  } catch {
    self.postMessage(false)
  }
}
