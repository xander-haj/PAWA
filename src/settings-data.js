import { page, described, toggle, action, button, busy, color, confirmAction, el, input, modal, note, pickFiles, report, row, UserError } from './ui.js'
import { addColor, readSets, writeSets, validateSets, clearRecent } from './text-palette.js'
import { importFont, forgetFont, thumbnail, fontCacheBytes, clearFontCache } from './media.js'
import { projectPage, trashBytes, encrypted, fontDirectory, stickerDirectory } from './library-db.js'
import { browserMetrics } from './storage-view.js'
import { protection } from './library-lock.js'
import { safeParse } from './vault.js'
import { expire, publish, recover, removeAsset } from './storage.js'
import { backup, restoreBackup } from './backup.js'
import { controls, usageRows } from './capacity.js'
import { exportAll, importAll } from './all-data.js'
import { download, bytes } from './export.js'
import { prefs, importSettings } from './preferences.js'
import { applyAppearance } from './appearance.js'

function notice(message) {
  const m = modal('Freestyle')
  m.body.append(message)
  m.foot.append(button('OK',m.close,'primary'))
}
export async function deleted() {
  await expire()
  const m = page('Recently Deleted')
  let current=1
  async function show(number=current) {
    const {items,page,pages,unreadable}=await projectPage('Trash',number)
    current=page
    m.foot.replaceChildren()
    if (pages>1) {
      const previous=button('Previous',() => show(page-1))
      const next=button('Next',() => show(page+1))
      previous.disabled=page===1
      next.disabled=page===pages
      m.foot.append(previous,note(page+' / '+pages),next)
    }
    m.body.replaceChildren()
    if (unreadable) m.body.append(note('Some previews could not be read. Reload before making changes.'))
    else if (!items.length) m.body.append(note('No recently deleted projects.'))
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
  return m
}
export async function manage(type) {
  const fonts = type === 'fonts'
  const m = page(fonts ? 'Imported Fonts' : 'Saved Stickers')
  async function show() {
    const records=fonts ? [...await fontDirectory()].map(([title,id]) => ({id,title})) : await stickerDirectory()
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
    async function change(mutator) {
      const latest = readSets()
      if (JSON.stringify(latest) !== JSON.stringify(sets)) { show(); throw new UserError('Palettes changed. Try again.') }
      mutator(latest)
      await writeSets(latest)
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
        return change(sets => { sets[i].name = name })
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
    list,button('Clear recent colors',async () => { await clearRecent(); notice('Recent colors cleared.') }))
}

export async function storage(editing=false) {
  const m = page('Storage & Backup')
  const usage = el('div','stack')
  const cache = el('span')
  cache.setAttribute('aria-live','polite')
  let trash = 0
  async function measureTrash() {
    trash=await trashBytes()
    if (!m.dialog.open) return
    measure()
  }
  function measure() {
    cache.textContent=bytes(fontCacheBytes())
    usage.replaceChildren(...usageRows(trash),row(el('strong','','Temporary cache'),cache),
      note('Temporary memory and browser overhead are outside the limit.'))
  }
  m.body.append(usage)
  const maintenance=browserMetrics(m)
  m.body.append(controls(measure))
  if (!editing) {
    m.body.append(el('h3','','Library security'))
    protection(m)
  }
  let locked=encrypted()
  m.body.append(el('h3','','All Data'),
    toggle('Encrypt backup files',locked,value => { locked=value }),
    note('Applies to full and project backups. Keep the backup password safe. Separate preferences and image exports are unencrypted.'),
    described(button('Export All Data',() => exportAll(locked),'primary','Download'),
      'Saves a backup of your entire library, including Recently Deleted and settings.'))
  if (!editing) m.body.append(
    described(button('Import All Data',()=>importAll(),'wide','Files'),
      'Replaces your current library and settings with a full backup after you confirm.'),
    el('details','',el('summary','','Already extracted the ZIP?'),
      described(button('Import from folder',()=>importAll(true),'wide','Files'),
        'Select the extracted backup folder to replace your library after confirmation.')))
  else m.body.append(note('Return Home to restore backups. Export includes only saved edits.'))
  window.addEventListener('librarychange',measure)
  m.dialog.addEventListener('close',()=>window.removeEventListener('librarychange',measure),{once:true})
  function exportPrefs() {
    const data = { format:'Freestyle-Web-Settings-1', prefs, palettes:readSets() }
    download(new Blob([JSON.stringify(data)],{type:'application/json'}),'Freestyle-settings.json')
  }
  function importPrefs() {
    pickFiles('.json',false,async ([file]) => {
      if (file.size > 5000000) throw new UserError('Settings file too large.')
      const data = safeParse(await file.text())
      if (data.format !== 'Freestyle-Web-Settings-1') throw new UserError('Choose a Freestyle web settings file.')
      confirmAction('Import preferences?','Replace current preferences and color palettes?','Import',async () => {
        await importSettings(data.prefs,validateSets(data.palettes))
        applyAppearance()
        notice('Preferences imported.')
      })
    })
  }
  if (!editing) {
    const saveProjects=() => busy('Preparing backup…',(signal,seal) => backup(signal,seal,locked))
    const restoreProjects=() => pickFiles('.freestyle,.locked',false,async ([file]) => {
      const count = await busy('Restoring projects…',(signal,seal) => restoreBackup(file,signal,seal))
      await measure()
      notice('Restored projects · '+count.toLocaleString())
    })
    m.body.append(el('h3','','Projects'),
      described(button('Back up all projects',saveProjects,'wide','Download'),
        'Saves only active projects and the imported fonts they use.'),
      described(button('Restore projects as copies',restoreProjects,'wide','Files'),
        'Adds projects from a project backup and keeps your existing projects.'),
      el('h3','','Preferences'),button('Export preferences',exportPrefs,'wide','Download'),
      described(button('Import preferences',importPrefs,'wide','Files'),
        'Replaces your settings and color palettes after you confirm. Your projects stay unchanged.'))
  }
  m.body.append(el('h3','','Maintenance'),...maintenance)
  if (!editing) m.body.append(
    described(button('Clear temporary cache',() => {
      clearFontCache()
      cache.textContent = bytes(fontCacheBytes())
      notice('Temporary cache cleared.')
    },'wide','Delete'),'Unloads imported fonts from memory. Saved fonts and projects stay in your library.'))
  if (!editing) m.body.append(button('Recently Deleted',async () => {
    const view = await deleted()
    view.dialog.addEventListener('close',() => measureTrash().catch(report),{once:true})
  },'wide','Delete'))
  measure()
  await measureTrash()
}
