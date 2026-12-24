import { groups, effect, filter, removesColor } from './filters.js'
import { baseImage } from './render.js'
import { selectedLayer } from './model.js'
import { copy } from './pixels.js'
import { mask } from './paint.js'
import { action, button, choices, color, range, row, selected, strip } from './ui.js'

const adjustments = {
  Light: ['Highlights','Brightness','Contrast','Shadows'],
  Colors: ['Saturation','Hue','Temperature'],
  Clarity: ['Clarity','Sharpness'],
  Advanced: []
}

export function effects(e, group, shortcut, backdrop) {
  const doc = structuredClone(backdrop?.doc || e.doc)
  const target = backdrop ? doc.background : selectedLayer(doc) ?? doc
  const tools = groups[group]
  const stack = () => target.effects
  const latest = () => stack().findLastIndex(item => tools.includes(item.name))
  const adjust = group === 'Adjust'
  let index = shortcut ? stack().findLastIndex(fx => fx.name === shortcut) : latest()
  let tab = adjust && shortcut !== 'Curves' ? 'Light' : 'Advanced', channel = 0
  const past = [], future = []
  let baseline
  if (index === -1 && (!adjust || shortcut)) index = stack().push(effect(shortcut || tools[0])) - 1

  function base() {
    if (backdrop) return copy(e.assets.image(target.asset))
    if (target === doc) return e.renderer.draw({ ...doc, effects: [] }, 1024)
    return baseImage(target, e.assets, 1024).image
  }
  const sample = copy(base(), 110)
  const thumbnails = new Map()
  function checkpoint(before) {
    if (!adjust) return
    past.push(before)
    if (past.length > 50) past.shift()
    future.length = 0
  }
  function change(task) {
    checkpoint(structuredClone(stack()))
    task()
    e.controls()
  }
  function history(from, to) {
    if (!from.length) return
    to.push(target.effects)
    target.effects = from.pop()
    index = latest()
    e.controls()
  }
  function slider(label, value, min, max, update) {
    const node = range(label, value, min, max, v => {
      if (adjust && !baseline) baseline = structuredClone(stack())
      update(v)
      e.preview()
    })
    node.onchange = () => {
      if (baseline) checkpoint(baseline)
      baseline = null
      if (adjust) e.controls()
    }
    return node
  }
  function fields(fx) {
    const name = fx.name
    const knob = (title,key,min = 0) => slider(title, fx[key], min, 1, v => { fx[key] = v })
    const ink = (label, key) => color(label, fx[key], value => {
      if (adjust && !baseline) baseline = structuredClone(stack())
      fx[key] = value
      e.preview()
    })
    const nodes = [knob('Strength','strength')]
    if (groups.Adjust.slice(0,7).includes(name)) nodes.push(knob('Amount','amount',-1))
    if (groups.Blur.includes(name) || ['Clarity','Sharpness','Oil Paint','Glow','Crystal'].includes(name)) {
      nodes.push(knob('Amount','amount'))
    }
    if (name === 'Motion') nodes.push(knob('Angle','hue',-1))
    if (name === 'Curves') {
      const channels = ['RGB','Red','Green','Blue']
      nodes.push(choices(channels, channels[channel], v => { channel = channels.indexOf(v); e.controls() }))
      for (const [i, value] of fx.curves[channel].entries()) {
        nodes.push(slider(i*25+'%', value, 0, 1, v => { fx.curves[channel][i] = v }))
      }
    }
    if (name === 'HSL' || name === 'Selective Color') {
      if (name === 'Selective Color') nodes.push(ink('Target','first'))
      nodes.push(knob('Hue','hue',-1), knob('Saturation','saturation',-1), knob('Lightness','lightness',-1))
    }
    if (['Color Grading','Duotone','Replace Color','Light Mask'].includes(name)) {
      const replace = name === 'Replace Color'
      nodes.push(ink(replace ? 'Original' : 'First color','first'),
        ink(replace ? 'Replacement' : 'Second color','second'))
      if (name === 'Color Grading') nodes.push(knob('Mix','amount'))
    }
    if (['Color Splash','Remove Color','Light Leak','Border Mask','Tint'].includes(name)) {
      nodes.push(ink('Color','first'))
    }
    if (groups['Remove Color'].includes(name) || ['Selective Color','Color Splash'].includes(name)) {
      nodes.push(knob('Tolerance','tolerance',0.01))
    }
    if (removesColor(name)) {
      const edge = slider('Shift Edge', fx.shiftEdge ?? 0, -3, 3, v => { fx.shiftEdge = v })
      edge.title = 'Negative values trim the fringe. Positive values restore the edge.'
      nodes.push(edge)
    }
    if (['Lens Flare','Light Mask','Light Leak','Focal Zoom','Pixelate','Tilt Shift'].includes(name)) {
      if (name !== 'Tilt Shift') nodes.push(knob('Center X','x'))
      nodes.push(knob('Center Y','y'))
    }
    return nodes
  }
  function advanced() {
    const list = strip(...stack().map((fx,i) => selected(button(fx.name, () => {
      index = i
      e.controls()
    }), index === i)))
    list.append(button('Add', () => change(() => {
      index = stack().push(effect(tools[0], adjust ? 0 : 0.35))-1
    }), 'accent', 'Add'))
    const fx = stack()[index]
    const samples = strip(...tools.map(name => {
      const b = selected(button(name, () => change(() => {
        if (index < 0) index = stack().length
        stack()[index] = effect(name)
      }), 'sample'), fx?.name === name)
      if (!thumbnails.has(name)) thumbnails.set(name, filter(sample,[effect(name)],e.assets))
      b.prepend(thumbnails.get(name))
      return b
    }))
    const nodes = [list, samples]
    if (fx) {
      nodes.push(...fields(fx), row(button('Mask / Erase', () => {
        const image = filter(base(), stack().slice(0,index), e.assets)
        mask(e, 'Erase', { image, initial: fx.mask, done(key) {
          checkpoint(structuredClone(stack()))
          fx.mask = key
          e.back()
        } })
      }), button('Remove', () => change(() => { stack().splice(index,1); index = latest() }), 'danger')))
    }
    return nodes
  }
  function controls() {
    const nodes = []
    if (adjust) {
      const undo = action('Undo adjustment', () => history(past,future), 'Undo')
      const redo = action('Redo adjustment', () => history(future,past), 'Redo')
      undo.disabled = !past.length
      redo.disabled = !future.length
      const tabs = choices(Object.keys(adjustments), tab, name => { tab = name; index = latest(); e.controls() })
      nodes.push(tabs, row(undo,redo))
      if (tab !== 'Advanced') {
        const names = adjustments[tab]
        nodes.at(-1).append(button('Reset', () => change(() => {
          target.effects = stack().filter(fx => !names.includes(fx.name))
          index = latest()
        })))
        for (const name of names) {
          let fx = stack().findLast(value => value.name === name)
          nodes.push(slider(name, fx?.amount ?? 0, tab === 'Clarity' ? 0 : -1, 1, value => {
            if (!fx) { fx = effect(name, 0); stack().push(fx) }
            fx.amount = value
          }))
        }
        return nodes
      }
    }
    return [...nodes, ...advanced()]
  }
  e.open({
    title: group, controls,
    mount() {
      e.panel.onchange = () => {
        if (!baseline) return
        checkpoint(baseline)
        baseline = null
        e.controls()
      }
      return () => { e.panel.onchange = null }
    },
    preview: () => e.show(e.renderer.draw(doc,e.edge)),
    apply: () => backdrop ? backdrop.done(stack()) : e.commit(doc)
  })
}
