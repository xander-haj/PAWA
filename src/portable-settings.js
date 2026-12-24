import { validate, toolGroups, prefs, hexColor } from './preferences.js'
import { standardFonts } from './media.js'
import { validateSets } from './text-palette.js'
import { caption } from './text.js'
import { id, validSize } from './model.js'
import { rgb } from './pixels.js'
import { policyValid } from './library-db.js'
import { check } from './portable-zip.js'

export function uuid(value) {
  check(typeof value==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
  return value.toUpperCase()
}

const builtins = new Map([
  ['System Bold',null],['Sans Serif','Helvetica'],['Serif','Georgia'],['Monospace','Courier'],
  ['Poster','AvenirNext-Heavy'],['Light','HelveticaNeue-Thin'],['Headline','HelveticaNeue-CondensedBlack'],
  ['Editorial','Georgia-BoldItalic'],['Typewriter','Courier-Bold'],['Script','SnellRoundhand-Bold']
])
export const ink = (hex,a=1) => {
  check(hexColor(hex))
  const [r,g,b] = rgb(hex).map(n => n/255)
  return {r,g,b,a}
}
export function hex(c) {
  return '#' + [c.r??c.red,c.g??c.green,c.b??c.blue].map(n => {
    check(Number.isFinite(n) && n>=0 && n<=1)
    return Math.round(Math.min(1,Math.max(0,n))*255).toString(16).padStart(2,'0')
  }).join('')
}
const alignment = ['Left','Center','Right']
export function letter(c) {
  const {tracking,spacing,curve,bend,highlight,width,opacity,blur,x,y} = c
  const font = c.deviceFont && c.font==='System Bold' ? c.deviceFont :
    builtins.has(c.font) ? builtins.get(c.font) : c.font
  return {font,fill:ink(c.fill),stroke:ink(c.stroke),shadow:ink(c.shadow),width,opacity,blur,x,y,
    type:{tracking,spacing,curve,bend,highlight,marker:ink(c.marker),alignment:alignment.indexOf(c.alignment),
      wrapWidth:c.wrap}}
}
export function textStyle(c,fonts) {
  const {width,opacity,blur,x,y} = c
  check(!c.type || (Number.isInteger(c.type.alignment) && alignment[c.type.alignment]))
  const name = c.fontName ?? c.font
  check(name==null || (typeof name==='string' && name.length>0 && name.length<=256))
  const builtin = [...builtins].find(([,v]) => v===name)?.[0]
  const font = fonts.get(name) ?? builtin ?? 'System Bold'
  const style = {font,width,opacity,blur,x,y,fill:hex(c.fill),stroke:hex(c.stroke),shadow:hex(c.shadow)}
  if (name && !fonts.has(name) && !builtin) style.deviceFont = name
  const t = c.type
  return t ? { ...style,tracking:t.tracking,spacing:t.spacing,bend:t.bend,curve:t.curve,highlight:t.highlight,
    marker:hex(t.marker),alignment:alignment[t.alignment] } : {...caption(),...style}
}
const shared = ['match','icon','theme','cell','reduced','left','rememberStyle','capitalize','correct','spell',
  'rememberSize','background','naming','prefix','rememberExport','number','estimate','home','resume','sort',
  'tiles','names','dimensions','dates','retention','confirm']
function common(p) {
  return Object.fromEntries(shared.map(k => [k,p[k]]))
}
const size = s => ({width:s.w,height:s.h})
const dimensions = s => ({w:s.width,h:s.height})
function output({quality,format,resolution,pattern,backing}) {
  return {quality,format,resolution,pattern,backing:ink(backing)}
}
export function settingsFile(snapshot,numbers,fontNames) {
  const s = snapshot.settings
  const p = validate(s[''] ?? prefs)
  check(new Set(p.styles.map(s => s.name)).size===p.styles.length)
  check(new Set((s.sets??[]).map(s => s.name)).size===(s.sets??[]).length)
  const preferences = {
    ...common(p), accent:ink(p.accent),workspace:ink(p.workspace),paper:ink(p.paper),
    lightChecks:p.grid==='Light',scale:p.size,lettering:letter({...caption(),...p}),
    lastStyle:p.lastStyle && letter(p.lastStyle),
    styles:Object.fromEntries(p.styles.map(item => [item.name,letter(item.style)])),
    size:size(p),lastSize:s.size && size(s.size),
    presets:p.presets.map(item => ({id:uuid(item.id??id()),name:item.name,size:size(item)})),
    output:output(p),lastExport:s.export && output(s.export),order:p.order,favorites:p.favorites
  }
  const palettes = Object.fromEntries((s.sets??[]).map(item => [item.name,item.colors.map(v => v.toUpperCase())]))
  return {preferences,policy:snapshot.policy,alignment:s.alignment??true,tab:s.tab??'',
    last:s.last ? uuid(s.last) : '',recent:(s.recent??[]).map(v => v.toUpperCase()),palettes,
    numbers:Object.fromEntries(numbers.map(item => [item.id,item.count])),fontNames,
    styleOrder:p.styles.map(s => s.name)}
}

export function readSettings(file,fonts) {
  const {preferences:p,policy,alignment,tab,last,recent,palettes,numbers} = file
  check(policyValid(policy) && typeof alignment==='boolean' && ['','Projects','Collections'].includes(tab))
  const outputs = o => {
    check(typeof o.pattern==='string' && o.pattern.length<=400)
    return {quality:o.quality,resolution:o.resolution,format:o.format,pattern:o.pattern || '{project}',backing:hex(o.backing)}
  }
  const group = (a,fallback) => Object.fromEntries(Object.entries(toolGroups).map(([k,v]) => [k,a[k]??fallback??v]))
  const names = file.styleOrder ?? Object.keys(p.styles)
  check(Array.isArray(names) && new Set(names).size===names.length && names.length===Object.keys(p.styles).length &&
    names.every(name => Object.hasOwn(p.styles,name)))
  check(typeof p.lightChecks==='boolean' && Array.isArray(p.presets) &&
    new Set(p.presets.map(item => uuid(item.id))).size===p.presets.length &&
    new Set(p.presets.map(item => item.name)).size===p.presets.length)
  const v = { ...common(p),accent:hex(p.accent),workspace:hex(p.workspace),paper:hex(p.paper),
    grid:p.lightChecks?'Light':'Dark',size:p.scale,...dimensions(p.size),...outputs(p.output),
    ...textStyle(p.lettering,fonts),lastStyle:p.lastStyle ? textStyle(p.lastStyle,fonts) : null,
    styles:names.map(name => ({name,style:textStyle(p.styles[name],fonts)})),
    presets:p.presets.map(item => ({name:item.name,id:uuid(item.id),...dimensions(item.size)})),
    order:group(p.order),favorites:group(p.favorites,[]) }
  if (!v.prefix) v.prefix = 'Project'
  const next = validate(v)
  const size = p.lastSize && dimensions(p.lastSize)
  const output = p.lastExport && outputs(p.lastExport)
  if (output) validate({...next,...output})
  check(!size || (validSize(size.w) && validSize(size.h)))
  check(Array.isArray(recent) && recent.length<=24 && recent.every(hexColor))
  check(palettes && !Array.isArray(palettes) && typeof palettes==='object')
  const sets = validateSets(Object.entries(palettes).map(([name,colors]) =>
    ({name,colors:colors.map(c => c.toLowerCase())})))
  check(numbers && typeof numbers==='object' && !Array.isArray(numbers))
  for (const [name,n] of Object.entries(numbers)) {
    check(name.length>0 && name.length<=500 && Number.isSafeInteger(n) && n>0 && n<Number.MAX_SAFE_INTEGER)
  }
  check(new Set(recent.map(c => c.toLowerCase())).size===recent.length &&
    sets.every(s => new Set(s.colors).size===s.colors.length))
  return { '':next,sets,recent:recent.map(c => c.toLowerCase()),alignment,tab:tab||null,
    last:last ? uuid(last).toLowerCase() : null,size:size??null,export:output??null }
}

export function fontTitle(name,fonts) {
  check(typeof name==='string' && name.trim() && name.length<=256 && !fonts.has(name))
  return standardFonts.has(name) ? name+' (imported)' : name
}
