import { setting, remember, saveSettings } from './library-db.js'
import { validSize } from './model.js'
import { report, UserError } from './ui.js'

export const colors = {
  Magenta: '#ff70d2', Cherry: '#ff5968', Sunset: '#ff914d', Lemon: '#ffda45', Lime: '#99df50',
  Aqua: '#35dacc', Ocean: '#549aff', Violet: '#b38aff', Silver: '#bfc5ce'
}
export const toolGroups = {
  Canvas: ['Tools','Add Photo','Effects','Text','Shape','Sticker','Draw','Background','Collage','Layers'],
  Photo: ['Add','Draw','Shape','Recolor','Blend','Crop','Cutout','Effects','Adjust','Style','Transform',
    'Perspective','Enlarge','Opacity','Blur','Overlay','Retouch','Eraser','Save Sticker','Layer','Layers'],
  Text: ['Add','Edit Text','Font','Color','Stroke','Shadow','Size','Spacing','Highlight','Curve','Styles',
    'Opacity','Blend','Eraser','Mask','Save Sticker','Layer','Layers']
}
export const choices = {
  theme: ['Dark','Light','OLED Black','System'], icon: ['Original','Monochrome','Outlined','Minimalist'],
  size: ['Default','Compact','Large'], grid: ['Dark','Light'], cell: [10,6,16],
  background: ['White','Transparent','Black','Custom'], naming: ['Untitled','Date','Custom prefix'],
  format: ['Ask every time','PNG','JPEG'], resolution: [100,75,50,25],
  home: ['Projects','Collections','Last opened'], sort: ['Recently edited','Recently created','Name'],
  tiles: ['Default','Small','Large'], retention: [30,7,90,0], alignment: ['Center','Left','Right']
}
const defaults = {
  ...Object.fromEntries(Object.entries(choices).map(([key, values]) => [key, values[0]])),
  accent: colors.Magenta, match: true, workspace: '#222126', reduced: false, left: false,
  font: 'System Bold', fill: '#000000', stroke: '#ffffff', width: 0, shadow: '#000000',
  opacity: 0, blur: 5, x: 4, y: 6, rememberStyle: false, capitalize: false, correct: true, spell: true,
  w: 2048, h: 2048, paper: '#ffffff', rememberSize: false, prefix: 'Project', presets: [],
  quality: 96, backing: '#ffffff', pattern: '{project}', number: true, rememberExport: false, estimate: true,
  resume: false, names: true, dimensions: true, dates: true, confirm: true,
  order: structuredClone(toolGroups), favorites: { Canvas: [], Photo: [], Text: [] }, styles: [], lastStyle: null
}
export const prefs = structuredClone(defaults)
export const hexColor = s => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)
const label = s => typeof s === 'string' && s.trim() && s.length <= 256
const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
export function validStyle(c) {
  return c && label(c.font) && (c.deviceFont==null || label(c.deviceFont)) && [c.fill,c.stroke,c.shadow,c.marker].every(hexColor) &&
    choices.alignment.includes(c.alignment) && typeof c.highlight === 'boolean' &&
    within(c.width,0,12) && within(c.opacity,0,1) && within(c.blur,0,20) && within(c.x,-30,30) &&
    within(c.y,-30,30) && within(c.tracking,-15,50) && within(c.spacing,0,100) &&
    within(c.curve,-1,1) && within(c.bend,-1,1)
}
export function validate(values) {
  const invalid = () => { throw new UserError('Invalid Freestyle preferences.') }
  if (!values || typeof values !== 'object') invalid()
  const next = {}
  if (values.styles?.length>4096 || values.presets?.length>4096) invalid()
  for (const [k, base] of Object.entries(defaults)) {
    const v = values[k]
    if (typeof v !== typeof base || (choices[k] && !choices[k].includes(v))) invalid()
    if (typeof base === 'string' && (base.startsWith('#') ? !hexColor(v) :
        k==='pattern' ? typeof v!=='string' || !v.trim() || v.length>400 : !label(v))) invalid()
    if (typeof base === 'boolean' || typeof base === 'string' || typeof base === 'number') next[k] = v
  }
  if (!validSize(next.w) || !validSize(next.h) || !within(next.quality,1,100) || next.prefix.length > 80 ||
      !within(next.width,0,12) || !within(next.opacity,0,1) || !within(next.blur,0,20) ||
      !within(next.x,-30,30) || !within(next.y,-30,30)) invalid()
  for (const type of ['order','favorites']) {
    next[type] = {}
    for (const [group, tools] of Object.entries(toolGroups)) {
      const list = values[type]?.[group]
      if (!Array.isArray(list) || !list.every(t => tools.includes(t)) || new Set(list).size !== list.length ||
          (type === 'order' && list.length !== tools.length)) invalid()
      next[type][group] = list
    }
  }
  for (const k of ['styles','presets']) {
    if (!Array.isArray(values[k]) || !values[k].every(item => label(item?.name) &&
      (k === 'styles' ? validStyle(item.style) : validSize(item.w) && validSize(item.h)))) invalid()
    next[k] = values[k]
  }
  for (const key of ['marker','highlight','curve','bend','tracking','spacing','deviceFont']) {
    if (Object.hasOwn(values,key)) next[key] = values[key]
  }
  if (!validStyle({marker:'#ffff00',highlight:false,curve:0,bend:0,tracking:0,spacing:0,...next})) invalid()
  if (next.deviceFont!=null && !label(next.deviceFont)) invalid()
  if (values.lastStyle !== null && !validStyle(values.lastStyle)) invalid()
  next.lastStyle = values.lastStyle
  return next
}
export const readLocal = setting
export const writeLocal = remember

export function set(values) {
  const saved = readLocal('',null)
  const next = { ...prefs,...values }
  if (Object.hasOwn(values,'font') && !Object.hasOwn(values,'deviceFont')) {
    delete next.deviceFont
    delete prefs.deviceFont
  }
  if (!Object.hasOwn(values,'accent') && hexColor(saved?.accent)) next.accent = saved.accent
  Object.assign(prefs,values)
  saveSettings({ '':next }).catch(error => {
    Object.assign(prefs,readLocal('',defaults))
    window.dispatchEvent(new Event('preferencesreverted'))
    report(error)
  })
}
export async function importSettings(values, palettes) {
  const next = validate(values)
  await saveSettings({ '':next,sets:palettes,export:null,size:null })
  for (const key of Object.keys(prefs)) if (!Object.hasOwn(next,key)) delete prefs[key]
  Object.assign(prefs,next)
}
export function reset() {
  for (const key of Object.keys(prefs)) if (!Object.hasOwn(defaults,key)) delete prefs[key]
  set(structuredClone(defaults))
  writeLocal('size', null)
  writeLocal('last', null)
  writeLocal('tab', null)
  writeLocal('export', null)
}
export function initialize() {
  const saved = readLocal('', null)
  if (saved) {
    try { Object.assign(prefs, validate(saved)) } catch (error) {
      if (hexColor(saved.accent)) prefs.accent = saved.accent
      report(error)
    }
  }
}
export function toolbar(group, names) {
  const order = prefs.order[group]
  const pins = prefs.favorites[group]
  const first = order.filter(t => names.includes(t) && pins.includes(t))
  return [first, [...order.filter(t => names.includes(t) && !pins.includes(t)), ...names.filter(t => !order.includes(t))]]
}
export function sorted(items) {
  return items.sort((a,b) => {
    if (prefs.sort === 'Name') return a.title.localeCompare(b.title)
    if (prefs.sort === 'Recently created') return (b.created ?? b.modified) - (a.created ?? a.modified)
    return b.modified - a.modified
  })
}
export function projectTitle() {
  if (prefs.naming === 'Date') return new Date().toLocaleDateString()
  if (prefs.naming === 'Custom prefix') return prefs.prefix + ' ' + new Date().toLocaleDateString()
  return 'Untitled'
}
