import { installControl } from './install.js'
import { toolStrip } from './tool-strip.js'
import { accentWheel } from './accent-wheel.js'
import { action, button, color, el, input, page, note, options, range, report, row, selected, toggle } from './ui.js'
import { prefs, reset, set, choices, colors, toolGroups, writeLocal } from './preferences.js'
import { applyAppearance, appIcon } from './appearance.js'
import { fonts, loadFonts } from './media.js'
import { presets, dimensions, validSize } from './model.js'
import { manage, storage, deleted, palettes } from './settings-data.js'

const control = (key, label, values = choices[key], done) => options(label, values, prefs[key], value => {
  set({ [key]: typeof prefs[key] === 'number' ? Number(value) : value })
  done?.()
})
const flag = (key, label, done) => toggle(label, prefs[key], value => { set({ [key]: value }); done?.() })
const ink = (key, label, done) => color(label, prefs[key], value => { set({ [key]: value }); done?.() })
const slider = (key,label,a,b,step) => range(label,prefs[key],a,b,v => set({ [key]:v }),step)
function field(key,label,limit) {
  const text = input(label,prefs[key])
  text.maxLength = limit
  text.onchange = () => {
    text.value = text.value.trim() || prefs[key]
    set({ [key]:text.value })
  }
  return el('label','stack',label,text)
}
const link = (label, icon, open) => button(label,open,'wide',icon)
const heading = name => el('h3','',name)
export async function settings(refresh) {
  const m = page('Settings')
  m.dialog.addEventListener('close', () => refresh().catch(report))
  m.body.append(heading('Appearance'),link('Appearance & App Icon','Color',appearance),
    link('Editor Workspace','Background',workspace), heading('Editing'),
    link('Text & Typography','Text',typography),link('Customize Toolbar','Tools',tools),
    heading('Defaults'),link('New Projects','Add',projects),link('Export Preferences','Download',exportsPage),
    heading('Library'),link('Projects & Collections','Projects',library),
    link('Recently Deleted','Delete',deleted),link('Color Palettes','Color',palettes),
    link('Imported Fonts','Font',() => manage('fonts')),link('Saved Stickers','Sticker',() => manage('stickers')),
    heading('Data'),installControl(),link('Storage & Backup','Files',() => storage()),
    button('Reset Preferences',() => {
      const confirm = page('Reset preferences?')
      confirm.body.append('This resets preferences, custom canvas presets and text styles. Projects and library assets stay.')
      confirm.foot.append(button('Cancel',confirm.close),button('Reset',() => {
        reset()
        applyAppearance()
        confirm.close()
      },'danger'))
    },'wide danger','Undo'),heading('About'),link('About Freestyle','Home',() => {
      page('About Freestyle').body.append(identity(),note('Photo editor for the web · Projects saved in this browser.'))
    }))
}
function identity() {
  const img = appIcon(el('img'))
  img.alt = 'Freestyle icon'
  return el('div','row identity',img,el('strong','','Freestyle'),el('span','primary','Create'))
}
function swatches(list, key, choose) {
  const box = el('div','color-set')
  for (const [name,value] of Object.entries(list)) {
    const b = selected(button(name,() => choose(value),'only swatch'),prefs[key] === value)
    b.style.setProperty('--fill',value)
    b.dataset.value = value
    box.append(b)
  }
  return box
}
function appearance() {
  const m = page('Appearance & App Icon')
  function choose(value, fromWheel = false) {
    if (!m.dialog.open) return
    set({ accent:value })
    update(fromWheel)
  }
  const wheel = accentWheel(prefs.accent, value => choose(value,true))
  const update = (fromWheel = false) => {
    applyAppearance()
    if (!fromWheel) wheel.sync(prefs.accent)
    match.querySelector('input').disabled = prefs.icon === 'Monochrome'
    for (const b of dots.children) selected(b,b.dataset.value === prefs.accent)
    picker.querySelectorAll('input').forEach(i => { if (document.activeElement !== i) i.value = prefs.accent })
  }
  const dots = swatches(colors,'accent',choose)
  const picker = color('Custom accent',prefs.accent,choose)
  const match = flag('match','Match icon to accent',update)
  match.querySelector('input').disabled = prefs.icon === 'Monochrome'
  m.body.append(identity(),heading('Accent color'),dots,picker,wheel.view,control('icon','Icon style',undefined,update),
    match,control('theme','Theme',undefined,update),
    control('size','Interface size',undefined,update),flag('reduced','Reduce animations',update))
}
function workspace() {
  const m = page('Editor Workspace')
  const preview = el('div','row identity',el('div','checker mini'))
  function update() {
    applyAppearance()
    preview.style.background = prefs.workspace
    for (const b of dots.children) selected(b,b.dataset.value === prefs.workspace)
    picker.querySelectorAll('input').forEach(i => { if (document.activeElement !== i) i.value = prefs.workspace })
  }
  const dots = swatches({ Black:'#000000',Charcoal:'#222126',Gray:'#808080',White:'#ffffff' },'workspace',value => {
    set({ workspace:value })
    update()
  })
  const picker = ink('workspace','Custom workspace',update)
  update()
  m.body.append(preview,dots,picker,control('grid','Transparency grid',undefined,update),
    control('cell','Checker size',[['Small',6],['Default',10],['Large',16]],update),
    flag('left','Left-handed mode',update))
}
async function typography() {
  await loadFonts()
  const m = page('Text & Typography')
  const list = el('div','stack')
  function refresh() {
    list.replaceChildren(...prefs.styles.map((item,index) => row(el('strong','',item.name),
      action('Delete '+item.name,() => {
        set({ styles: prefs.styles.filter((_,i) => i !== index) })
        refresh()
      },'Delete'))))
  }
  refresh()
  m.body.append(flag('rememberStyle','Remember last-used style',() => {
    if (!prefs.rememberStyle) set({ lastStyle:null })
  }),heading('New text'),
    control('font','Font',[...fonts.keys()]),ink('fill','Text color'),control('alignment','Alignment'),
    ink('stroke','Stroke'),slider('width','Thickness',0,12,0.1),ink('shadow','Shadow'),
    slider('opacity','Opacity',0,1,0.01),slider('blur','Blur',0,20,0.1),
    slider('x','Horizontal',-30,30,0.1),slider('y','Vertical',-30,30,0.1),
    heading('Typing'),flag('capitalize','Automatic capitalization'),flag('correct','Autocorrect'),
    flag('spell','Spell check'),heading('Saved styles'),list,note('Save a text layer’s formatting under Styles.'))
}
function ordered(items,draw,save) {
  const box = el('div','stack')
  items.forEach((item,i) => {
    const move = (direction, name) => {
      const b = action(name,() => {
        const next = [...items]
        next.splice(i+direction,0,...next.splice(i,1))
        save(next,item,name)
      },name)
      b.disabled = !items[i+direction]
      return b
    }
    box.append(row(...draw(item,i),move(-1,'Move Up'),move(1,'Move Down')))
  })
  return box
}
function tools() {
  const m = page('Customize Toolbar')
  let group = 'Canvas'
  const tabs = el('nav','tabs')
  tabs.setAttribute('aria-label','Toolbar')
  const preview = el('div','toolbar-preview')
  const list = el('div','stack')
  for (const name of Object.keys(toolGroups)) {
    tabs.append(button(name,() => {
      group = name
      m.body.scrollTop = 0
      refresh()
    }))
  }
  function refresh(changed, control) {
    for (const tab of tabs.children) selected(tab,tab.textContent === group)
    const names = [...prefs.order[group]]
    if (group === 'Canvas') names.push('Clear Canvas')
    const strip = toolStrip(group,names)
    strip.tabIndex = 0
    strip.setAttribute('role','group')
    strip.setAttribute('aria-label',group+' toolbar preview')
    preview.replaceChildren(strip)
    const pins = prefs.favorites[group]
    list.replaceChildren(ordered(prefs.order[group], name => {
      const pinned = pins.includes(name)
      const star = selected(action('Favorite '+name,() => {
        const next = pinned ? pins.filter(t => t !== name) : [...pins,name]
        set({ favorites:{ ...prefs.favorites,[group]:next } })
        refresh(name,'Favorite')
      },'Favorite'),pinned)
      return [star,el('strong','',name)]
    },(next,name,move) => {
      set({ order:{ ...prefs.order,[group]:next } })
      refresh(name,move)
    }))
    if (changed) {
      const tile = [...strip.children].find(node => node.dataset.tool === changed)
      tile?.scrollIntoView({ block:'nearest',inline:'center',behavior:'instant' })
      const row = list.firstChild.children[prefs.order[group].indexOf(changed)]
      const buttons = row.querySelectorAll('button')
      const target = buttons[control === 'Move Up' ? 1 : control === 'Move Down' ? 2 : 0]
      const focus = target.disabled ? buttons[0] : target
      focus.focus({ preventScroll:true })
      focus.scrollIntoView({ block:'nearest' })
    }
  }
  m.dialog.insertBefore(el('div','toolbar-header',tabs,preview),m.body)
  m.body.append(note('Star tools to pin them first. Use the arrows to reorder. ' +
    'The editor only shows tools for the current selection.'),list)
  refresh()
}
function projects() {
  const m = page('New Projects')
  const controls = el('div','stack')
  function refresh() {
    const all = [...prefs.presets.map(p => [p.name,p.w,p.h]), ...presets]
    const size = options('Default size',[['Custom',''], ...all.map(([name,w,h],i) =>
      [name+' · '+dimensions(w,h),i])], '', v => {
      if (!v) return
      const [,w,h] = all[v]
      set({ w,h })
      refresh()
    })
    const dimension = (label,key) => {
      const field = input(label,prefs[key],'number')
      Object.assign(field,{ min:1,max:4096,step:1,onchange:() => {
        if (!validSize(field.valueAsNumber)) { field.value = prefs[key]; return }
        set({ [key]:field.valueAsNumber })
        size.lastChild.value = ''
      } })
      return el('label','field',label,field)
    }
    const index = all.findIndex(([,w,h]) => w === prefs.w && h === prefs.h)
    size.lastChild.value = index < 0 ? '' : index
    const list = ordered(prefs.presets,(item,i) => [
      el('strong','',item.name,note(dimensions(item.w,item.h))),
      action('Rename '+item.name,() => save(i),'Edit Text'),
      action('Delete '+item.name,() => { set({ presets:prefs.presets.filter(p => p !== item) }); refresh() },'Delete')
    ],presets => { set({ presets }); refresh() })
    function save(i) {
      const dialog = page(i == null ? 'Save default size as preset' : 'Rename preset')
      const name = input('Preset name',prefs.presets[i]?.name || '')
      name.maxLength = 64
      name.oninput = () => name.setCustomValidity('')
      dialog.body.append(el('label','stack','Preset name',name))
      dialog.foot.append(button('Save',() => {
        const title = name.value.trim()
        if (!title || all.some(([n],j) => n === title && i !== j)) { name.setCustomValidity('Use a unique name.')
          name.reportValidity(); return }
        const presets = [...prefs.presets]
        presets[i ?? presets.length] = { ...(presets[i] || { w:prefs.w,h:prefs.h }),name:title }
        set({ presets })
        dialog.close()
        refresh()
      },'primary'))
    }
    controls.replaceChildren(size,dimension('Width (px)','w'),dimension('Height (px)','h'),
      link('Save as preset','Add',() => save()),list,flag('rememberSize','Remember last canvas size'),
      control('background','Background',undefined,refresh),
      ...(prefs.background === 'Custom' ? [ink('paper','Custom color')] : []),
      control('naming','Project name',undefined,refresh),
      ...(prefs.naming === 'Custom prefix' ? [field('prefix','Prefix',80)] : []))
  }
  refresh()
  m.body.append(controls)
}
function exportsPage() {
  const m = page('Export Preferences')
  const clear = () => writeLocal('export',null)
  m.body.append(control('format','Format',undefined,clear),
    control('resolution','Resolution',choices.resolution.map(n => [n+'%',n]),clear),
    range('JPEG quality',prefs.quality,1,100,v => { set({ quality:v }); clear() },1),
    ink('backing','JPEG backing',clear),field('pattern','Filename pattern',100),
    note('{project}, {date}, {width}, {height}'),flag('number','Number duplicate exports'),
    flag('rememberExport','Remember last export settings'),flag('estimate','Show file size before download'))
  m.body.querySelector('input[aria-label="Filename pattern"]').addEventListener('change',clear)
}
function library() {
  page('Projects & Collections').body.append(control('home','Start on'),flag('resume','Reopen last project'),
    control('sort','Sort by'),control('tiles','Thumbnail size'),flag('names','Show project names'),
    flag('dimensions','Show dimensions'),flag('dates','Show modification dates'),
    control('retention','Keep deleted projects',choices.retention.map(n => [n ? n+' days' : 'Delete immediately',n])),
    note('Applies to future deletions.'),flag('confirm','Confirm project deletion'))
}
