import { colors, prefs, hexColor } from './preferences.js'
import { rgb } from './pixels.js'

const system = matchMedia('(prefers-color-scheme: light)')
let lastIcon
function mark() {
  const color = prefs.match && hexColor(prefs.accent) ? prefs.accent : colors.Magenta
  const mono = prefs.icon === 'Monochrome'
  const outline = prefs.icon === 'Outlined'
  const minimal = prefs.icon === 'Minimalist'
  const ink = mono ? '#a6a6ac' : color
  const sheet = outline ? '#151419' : '#ffffff'
  const edge = outline ? ' stroke="' + ink + '" stroke-width="44"' : ''
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">' +
    '<rect width="1024" height="1024" fill="#151419"/>' +
    (minimal ? '' : '<rect x="191" y="198" width="568" height="555" rx="82" fill="' +
      (outline ? 'none' : ink) + '"' + edge + ' transform="rotate(-14 475 476)"/>') +
    '<g transform="' + (minimal ? 'translate(-46 -44)' : 'rotate(7 558 566)') + '">' +
    '<rect x="262" y="281" width="592" height="550" rx="83" fill="' + sheet + '"' + edge + '/>' +
    '<circle cx="675" cy="445" r="72" fill="' + ink + '" stroke="#151419" stroke-width="8"/>' +
    '<path fill="' + (minimal ? ink : outline ? '#fff' : '#19171e') +
    '" d="M322 669 469 485 616 660 688 573 794 696V730Q794 771 753 771H363Q322 771 322 730Z"/></g></svg>'
}
export function appIcon(image) {
  image.classList.add('app-mark')
  image.src = lastIcon
  return image
}
const luminance = values => values.reduce((sum,n,i) => {
  const v = n / 255
  return sum + [0.2126,0.7152,0.0722][i] * (v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
}, 0)

export function applyAppearance() {
  const root = document.documentElement
  const light = prefs.theme === 'Light' || (prefs.theme === 'System' && system.matches)
  root.dataset.theme = light ? 'light' : prefs.theme === 'OLED Black' ? 'oled' : 'dark'
  root.dataset.left = prefs.left
  root.dataset.reduced = prefs.reduced
  root.dataset.tiles = prefs.tiles
  root.style.fontSize = { Default:16, Compact:14, Large:18 }[prefs.size] + 'px'
  const variable = (name, value) => root.style.setProperty('--' + name, value)
  if (!hexColor(prefs.accent) || !hexColor(prefs.workspace)) throw new Error('Invalid appearance')
  variable('brand', prefs.accent)
  variable('accent', prefs.accent)
  variable('on-brand', luminance(rgb(prefs.accent)) > 0.179 ? '#000' : '#fff')
  variable('workspace', prefs.workspace)
  variable('cell', prefs.cell * 2 + 'px')
  variable('check1', prefs.grid === 'Dark' ? '#424242' : '#ddd')
  variable('check2', prefs.grid === 'Dark' ? '#656565' : '#fff')
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--surface').trim()
  const previous = lastIcon
  lastIcon = URL.createObjectURL(new Blob([mark()], { type: 'image/svg+xml' }))
  document.querySelector('link[rel=icon]').href = lastIcon
  document.querySelectorAll('.app-mark').forEach(appIcon)
  if (previous) URL.revokeObjectURL(previous)
}
system.addEventListener('change', applyAppearance)
