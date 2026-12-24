import { action, button, el, input, modal, note, options, row, toggle } from './ui.js'
import { status, total, savePolicy } from './library-db.js'
import { exportAll } from './all-data.js'

const units = {MB:1000000,GB:1000000000}
export function format(n) {
  const unit = n>=1e9?'GB':n>=1e6?'MB':n>=1e3?'KB':'B'
  return (n/({ ...units,KB:1000,B:1 })[unit]).toLocaleString(undefined,{maximumFractionDigits:3})+' '+unit
}
export function usageRows(trash=0) {
  const snapshot = status()
  const {policy:p,sizes:s} = snapshot
  const n = total(snapshot)
  const rows = [el('h3','',format(n)+(p.enabled?' / '+format(p.limit):' saved'))]
  if (p.enabled) {
    const meter = el('progress')
    meter.setAttribute('aria-label','Storage used')
    meter.max=p.limit
    meter.value=Math.min(n,p.limit)
    meter.style.width='100%'
    rows.push(meter,note(Math.floor(n/p.limit*100).toLocaleString()+'% used · '+
      (n>p.limit?format(n-p.limit)+' over limit':format(p.limit-n)+' remaining')))
  }
  const groups = {Projects:s.projects+s.documents-trash,'Recently Deleted':trash,
    Collections:s.albums+s.photos,Stickers:s.stickers,Fonts:s.fonts}
  groups['Other data']=n-Object.values(groups).reduce((a,b)=>a+b,0)
  for (const [name,size] of Object.entries(groups)) rows.push(row(el('strong','',name),format(size)))
  return rows
}

export function controls(refresh) {
  const draft = status().policy
  let unit = draft.limit>=1e9?'GB':'MB'
  const value = input('Maximum storage',draft.limit/units[unit],'number')
  Object.assign(value,{step:'any',min:0,inputMode:'decimal'})
  const threshold = input('Warning threshold (%)',draft.threshold,'number')
  Object.assign(threshold,{min:1,max:95,step:1})
  const result = note('')
  result.setAttribute('role','status')
  const group = el('div','stack',el('label','field','Maximum storage',value),options('Unit',Object.keys(units),unit,u => { unit=u }),
    toggle('Show storage warnings',draft.warnings,v => { draft.warnings=v; threshold.disabled=!v }),
    el('label','field','Warning threshold (%)',threshold))
  threshold.disabled=!draft.warnings
  group.hidden=!draft.enabled
  const save = button('Save storage controls',async () => {
    if (draft.enabled) {
      draft.limit=Math.round(value.valueAsNumber*units[unit])
      draft.threshold=threshold.valueAsNumber
    }
    const policy = draft.enabled ? {...draft} : {...status().policy,enabled:false}
    await savePolicy(policy)
    refresh()
    result.textContent=policy.enabled && total(status())>policy.limit ?
      'Above the new limit. Existing data stays, further growth is blocked.' : 'Storage controls saved.'
    window.dispatchEvent(new Event('capacitysaved'))
  })
  return el('div','stack',el('h3','','Storage controls'),
    note('This limit stops your library from growing beyond the size you choose. Your browser’s quota stays the same.'),
    toggle('Enable storage limit',draft.enabled,v => {
      draft.enabled=v
      group.hidden=!v
    }),group,save,result)
}

let dismissed=0, blocked=false
export function warnings(manage) {
  const bar = el('aside','capacity-bar')
  bar.setAttribute('aria-label','Storage warning')
  document.body.prepend(bar)
  function update() {
    const snapshot=status()
    if (!snapshot) return
    const p=snapshot.policy, n=total(snapshot), percent=Math.floor(n/p.limit*100)
    const level = !p.enabled || !p.warnings ? 0 : n>=p.limit ? 3 : percent>=95 ? 2 : percent>=p.threshold ? 1 : 0
    if (!level) dismissed=0
    bar.hidden=!blocked && level<=dismissed
    if (bar.hidden) return
    const title=blocked?'Save blocked by storage limit':level===3?'Storage limit reached':
      level===2?'Storage almost full · '+format(p.limit-n)+' left':percent+'% of your storage limit used'
    const message=el('strong','',title)
    message.setAttribute('role','status')
    const more=()=> {
      const m=modal('Storage limit')
      m.body.append(note('Export All Data to keep your saved projects, collections, stickers, fonts and settings. '+
        'Check the backup before removing items. Exporting does not free space. Unsaved edits stay in this session.'))
      m.foot.append(button('Export All Data',exportAll),button('Manage Storage',manage))
    }
    bar.replaceChildren(message,button('Read more',more),button('Manage Storage',manage),
      action('Dismiss warning',()=> { dismissed=level; blocked=false; update() },'Close'))
  }
  let previous = total(status())
  window.addEventListener('librarychange',() => {
    const next = total(status())
    if (next<previous) blocked=false
    previous=next
    update()
  })
  window.addEventListener('capacityblocked',()=> { blocked=true; update() })
  window.addEventListener('capacitysaved',()=> { dismissed=0; blocked=false; update() })
  update()
}
