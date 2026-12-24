import { page, action, button, busy, color, confirmAction, el, input, modal, note, pickFiles, row, UserError } from './ui.js'
import { addColor, readSets, writeSets, clearRecent } from './text-palette.js'
import { importFont, loadFonts, forgetFont, thumbnail, fontCacheBytes, clearFontCache } from './media.js'
import { all, expire, publish, recover, removeAsset } from './storage.js'
import { backup, restoreBackup } from './backup.js'
import { download, bytes } from './export.js'
import { prefs, importSettings, writeLocal } from './preferences.js'
import { applyAppearance } from './appearance.js'

function notice(message) {
  const m = modal('Freestyle')
  m.body.append(message)
  m.foot.append(button('OK',m.close,'primary'))
}
export async function deleted() {
  await expire()
  const m = page('Recently Deleted')
  async function show() {
    const items = (await all('projects')).filter(p => p.deleted).sort((a,b) => b.deleted-a.deleted)
    m.body.replaceChildren()
    if (!items.length) m.body.append(note('No recently deleted projects.'))
    for (const project of items) {
      const img = thumbnail(project.thumb)
      img.className = 'mini'
      m.body.append(row(img,el('strong','',project.title)),note('Expires '+new Date(project.expires).toLocaleString()),
        row(button('Restore',async () => { await recover(project); await show() },'accent'),
          button('Delete forever',() => confirmAction('Delete forever?',project.title,'Delete',async () => {
            await publish(project,null)
            await show()
          }),'danger')))
    }
  }
  await show()
}
export async function manage(type) {
  const fonts = type === 'fonts'
  if (fonts) await loadFonts()
  const m = page(fonts ? 'Imported Fonts' : 'Saved Stickers')
  async function show() {
    const records = await all(type)
    m.body.replaceChildren()
    if (fonts) m.body.append(button('Import Font',() => importFont(show),'wide','Import Font'))
    if (!records.length) m.body.append(note(fonts ? 'No imported fonts.' : 'No saved stickers.'))
    for (const item of records) {
      const name = fonts ? item.title : item.name
      const remove = async () => {
        if (fonts && (prefs.font === name || (prefs.rememberStyle && prefs.lastStyle?.font === name) ||
            prefs.styles.some(s => s.style.font === name))) {
          throw new UserError('Change the default or saved text style using this font first.')
        }
        await removeAsset(type,item)
        if (fonts) forgetFont(name)
        await show()
      }
      const preview = fonts ? null : thumbnail(item.thumb)
      if (preview) preview.className = 'mini'
      m.body.append(row(preview,el('strong','',name),
        action('Remove '+name,() => confirmAction('Remove from library?',name,'Remove',remove),'Delete')))
    }
  }
  await show()
}
export function palettes() {
  const m = page('Color Palettes')
  let ink = prefs.accent
  const list = el('div','stack')
  function show() {
    const sets = readSets()
    function change(mutator) {
      const latest = readSets()
      if (JSON.stringify(latest) !== JSON.stringify(sets)) { show(); throw new UserError('Palettes changed. Try again.') }
      mutator(latest)
      writeSets(latest)
      show()
    }
    list.replaceChildren()
    for (const [i,item] of sets.entries()) {
      const rename = input('Palette name',item.name)
      rename.maxLength = 80
      list.append(row(rename,button('Rename',() => {
        const name = rename.value.trim()
        if (!name || sets.some((s,j) => j !== i && s.name.toLowerCase() === name.toLowerCase())) {
          throw new UserError('Choose a unique palette name.')
        }
        change(sets => { sets[i].name = name })
      }),action('Delete '+item.name,() => confirmAction('Delete palette?',item.name,'Delete',
        () => change(sets => sets.splice(i,1))),'Delete')))
      const dots = el('div','color-set')
      for (const value of item.colors) {
        const dot = button('Remove '+value,() => confirmAction('Remove color?',value,'Remove',
          () => change(sets => { sets[i].colors = item.colors.filter(v => v !== value) })),'only swatch')
        dot.style.setProperty('--fill',value)
        dots.append(dot)
      }
      list.append(dots)
    }
  }
  show()
  m.body.append(color('Color',ink,v => { ink = v }),button('Add to Set',() => addColor(ink,show),'wide','Add'),
    list,button('Clear recent colors',() => { clearRecent(); notice('Recent colors cleared.') }))
}

// Measure serialized recipes and the payloads owned by each store without counting shared references twice.
function payload(value) {
  if (value instanceof Blob) return value.size
  if (value instanceof ArrayBuffer) return value.byteLength
  if (value instanceof Map) return [...value.values()].reduce((sum,v) => sum + payload(v),0)
  if (value && typeof value === 'object') return Object.entries(value).reduce((n,[key,v]) => n+key.length+payload(v),0)
  return new TextEncoder().encode(JSON.stringify(value)).length
}
export async function storage() {
  const m = page('Storage & Backup')
  const usage = el('div','stack')
  const cache = el('span')
  cache.setAttribute('aria-live','polite')
  async function measure() {
    const groups = { Projects:['projects','documents'], Collections:['albums','photos'], Stickers:['stickers'],
      Fonts:['fonts'] }
    const rows = []
    let total = 0
    for (const [name,stores] of Object.entries(groups)) {
      let size = 0
      for (const key of stores) size += payload(await all(key))
      total += size
      rows.push(row(el('strong','',name),bytes(size)))
    }
    cache.textContent = bytes(fontCacheBytes())
    usage.replaceChildren(el('h3','',bytes(total)+' · Estimated library size'),...rows,
      row(el('strong','','Temporary cache'),cache),
      note('Estimated from loaded fonts. This memory is separate from saved library storage.'))
  }
  function exportPrefs() {
    const data = { format:'Freestyle-Web-Settings-1', prefs, palettes:readSets() }
    download(new Blob([JSON.stringify(data)],{type:'application/json'}),'Freestyle-settings.json')
  }
  function importPrefs() {
    pickFiles('.json',false,async ([file]) => {
      if (file.size > 5000000) throw new UserError('Settings file too large.')
      const data = JSON.parse(await file.text())
      if (data.format !== 'Freestyle-Web-Settings-1') throw new UserError('Choose a Freestyle web settings file.')
      confirmAction('Import preferences?','Replace current preferences and color palettes?','Import',() => {
        const previous = readSets()
        writeSets(data.palettes)
        try { importSettings(data.prefs) } catch (error) { writeSets(previous); throw error }
        writeLocal('export',null)
        writeLocal('size',null)
        applyAppearance()
        notice('Preferences imported.')
      })
    })
  }
  m.body.append(usage,note('Web backups include active editable projects and the imported fonts they use.'),
    button('Back up all projects',() => busy('Preparing backup…',backup),'wide','Download'),
    button('Restore projects as copies',() => pickFiles('.freestyle',false,async ([file]) => {
      const count = await busy('Restoring projects…',() => restoreBackup(file))
      await measure()
      notice('Restored projects · '+count.toLocaleString())
    }),'wide','Files'),button('Export preferences',exportPrefs,'wide','Download'),
    button('Import preferences',importPrefs,'wide','Files'),
    button('Clear temporary cache',() => {
      clearFontCache()
      cache.textContent = bytes(fontCacheBytes())
      notice('Temporary cache cleared.')
    },'wide','Delete'))
  await measure()
}
