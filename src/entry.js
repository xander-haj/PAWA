// Delay loading modules that use storage, structured cloning or text segmentation at module scope.
const root=document.getElementById('app')
async function open() {
  try {
    if (window.top!==window.self) {
      root.textContent='Open Freestyle directly in its own window.'
      return
    }
    if (!window.isSecureContext || !window.indexedDB || !window.crypto?.randomUUID ||
        !window.structuredClone || !window.createImageBitmap || !window.HTMLDialogElement?.prototype.showModal ||
        !window.AbortSignal?.prototype.throwIfAborted || !window.Intl?.Segmenter || !window.ResizeObserver ||
        !window.IntersectionObserver || !Array.prototype.findLastIndex) {
      root.textContent='Freestyle needs a current browser with HTTPS, image decoding and site storage enabled.'
      return
    }
    await import('./main.js')
  } catch {
    root.textContent='Couldn’t load Freestyle. Check site permissions and reconnect to reload the app.'
  }
}
open()
