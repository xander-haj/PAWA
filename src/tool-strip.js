import { toolbar } from './preferences.js'
import { button, el, icon, strip } from './ui.js'

// Preview tiles share the editor's layout and icon map without installing editor actions.
export function toolStrip(group, names, run, disabled) {
  const [pins, others] = group ? toolbar(group,names) : [[],names]
  const tools = strip()
  if (pins.length) {
    const section = el('span','favorites',icon('Favorite'))
    section.setAttribute('aria-label','Favorites')
    tools.append(section)
  }
  for (const name of [...pins,...others]) {
    const cls = ['Delete','Clear Canvas'].includes(name) ? 'danger' : name === 'Add Photo' ? 'accent' : ''
    const style = 'tool ' + cls
    const tile = run ? button(name,() => run(name),style,name) : el('span',style,icon(name),name)
    if (pins.includes(name)) tile.classList.add('pinned')
    if (disabled?.(name)) tile.disabled = true
    tile.dataset.tool = name
    tools.append(tile)
  }
  return tools
}
