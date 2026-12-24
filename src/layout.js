import { figures, frames, shapeImage, shapeSpec } from './art.js'
import { raw, source, oriented } from './geometry.js'
import { clamp, copy, encode, long, unit } from './pixels.js'
import { id, dimensions, geometry, insert, insertPhotos, layer, page, place } from './model.js'
import { button, busy, choices, color, el, input, modal, note, options, range, strip, toggle } from './ui.js'
import { pickImages, thumbnail } from './media.js'
import { add, all } from './storage.js'
import { sizes } from './library.js'
import { effects } from './effects.js'

export function background(e, initial = e.doc, done = doc => e.commit(doc)) {
  const doc = structuredClone(initial), bg = doc.background
  const kinds = ['White', 'Transparent', 'Color', 'Photo', 'Texture', 'Pattern']
  function square() {
    const before = page(doc), side = Math.max(doc.w, doc.h)
    const dx = (side-doc.w)/2, dy = (side-doc.h)/2
    doc.w = doc.h = side
    const after = page(doc)
    for (const item of doc.layers) {
      item.x = clamp((before.x + before.w*item.x + dx - after.x)/after.w)
      item.y = clamp((before.y + before.h*item.y + dy - after.y)/after.h)
      item.extent = clamp(item.extent*before.unit/after.unit, 0.001, 8192)
    }
    e.controls()
  }
  const set = key => value => { bg[key] = value; e.preview() }
  const edit = name => effects(e, name, null, { doc, done: stack => { bg.effects = stack; e.back() } })
  function controls() {
    const nodes = [
      strip(button(dimensions(doc.w, doc.h), () => sizes(doc, size => { Object.assign(doc, size); e.controls() })),
        button('Square Fit', square)),
      choices(kinds, bg.kind, kind => {
        if (kind !== bg.kind && kind === 'Texture') bg.tile = 'Paper'
        if (kind !== bg.kind && kind === 'Pattern') bg.tile = 'Dots'
        bg.kind = kind
        e.controls()
      })
    ]
    e.accept.disabled = bg.kind === 'Photo' && !bg.asset
    if (bg.kind === 'Color') nodes.push(color('Background', bg.color, set('color')))
    if (bg.kind === 'Texture' || bg.kind === 'Pattern') {
      const tiles = bg.kind === 'Texture' ? ['Paper','Linen'] : ['Dots','Grid','Stripes','Checks']
      nodes.push(choices(tiles, bg.tile, value => { bg.tile = value; e.controls() }),
        color('Base', bg.color, set('color')), color('Detail', bg.detail, set('detail')),
        range('Scale', bg.scale, 0.2, 3, set('scale')))
    }
    if (bg.kind === 'Photo') {
      nodes.push(button(bg.asset ? 'Replace background' : 'Add background', () => pickImages(false, ([image]) => {
        bg.asset = e.assets.put(image)
        bg.effects = []
        e.controls()
      }), 'wide', 'Add Photo'))
      if (bg.asset) nodes.push(strip(button('Blur', () => edit('Blur')),
        button('Remove / Replace color', () => edit('Remove Color'))))
    }
    return nodes
  }
  e.open({ title: 'Canvas', controls, preview: () => e.show(e.renderer.draw(doc, e.edge)), apply() {
    if (bg.kind !== 'Photo') { delete bg.asset; bg.effects = [] }
    doc.selection = null
    done(doc)
  } })
}

export function shape(e, existing) {
  const spec = structuredClone(existing?.shape || shapeSpec())
  function set(key) {
    return value => {
      spec[key] = value
      e.accept.disabled = !spec.width && (!spec.filled || spec.figure === 'Line')
      e.preview()
    }
  }
  function controls() {
    const nodes = [choices(figures, spec.figure, v => { set('figure')(v); e.controls() })]
    if (['Ellipse','Rectangle'].includes(spec.figure)) nodes.push(range('Aspect', spec.ratio, 0.3, 3, set('ratio')))
    if (spec.figure !== 'Line') {
      nodes.push(toggle('Fill', spec.filled, v => { set('filled')(v); e.controls() }))
      if (spec.filled) nodes.push(color('Fill color', spec.fill, set('fill')))
    }
    return [...nodes, color('Stroke color', spec.outline, set('outline')),
      range('Thickness', spec.width, 0, 16, set('width'))]
  }
  e.open({ title: 'Shape', controls, preview: () => e.show(shapeImage(spec, 640)), apply() {
    e.edit((doc, item) => {
      if (existing) Object.assign(item, { shape: spec, crop: null, geometry: geometry() })
      else insert(doc, { ...layer('Shape'), shape: spec })
    })
  } })
}

export function enlarge(e) {
  const image = raw(e.item, e.assets)
  const initial = long(image)
  let edge = Math.min(4096, initial*2)
  e.open({ title: 'Enlarge', preview: () => e.show(copy(image, Math.min(800, initial))), controls() {
    e.accept.disabled = edge <= initial
    if (initial >= 4096) return [note('This layer is already at the 4096 px limit.')]
    const label = note('')
    const sync = v => {
      edge = v
      e.accept.disabled = edge <= initial
      label.textContent = dimensions(Math.round(image.width*v/initial), Math.round(image.height*v/initial))
    }
    sync(edge)
    return [range('Longest side', edge, initial, 4096, sync, 1), label]
  }, apply() {
    e.edit((doc, item) => {
      item.asset = e.assets.put(copy(image, edge))
      item.extent = clamp(item.extent*edge/initial, 0.001, 8192)
      item.crop = null
      item.geometry = geometry()
      delete item.shape
    })
  } })
}

export function saveSticker(image, done) {
  const m = modal('Save Sticker')
  const name = input('Sticker name', '')
  name.maxLength = 60
  const save = button('Save', () => busy('Saving sticker…', async () => {
    const blob = await encode(copy(image, Math.min(2048, long(image))))
    const thumb = await encode(copy(image, 180))
    await add('stickers', { id: id(), name: name.value.trim(), category: 'Mine', blob, thumb })
    m.close()
    await done?.()
  }), 'primary')
  save.disabled = true
  name.oninput = () => { save.disabled = !name.value.trim() }
  m.body.append(copy(image, 300), el('label', 'stack', 'Sticker name', name))
  m.foot.append(button('Cancel', m.close), save)
  name.focus()
}

const builtIn = [
  ['Heart','#ff2d55','Love','Candy heart'], ['Heart','#ff3b30','Love','Cherry heart'],
  ['Heart','#af52de','Love','Violet heart'], ['Flower','#ffcc00','Flowers','Sunflower'],
  ['Flower','#007aff','Flowers','Bluebell'], ['Flower','#ff2d55','Flowers','Blossom'],
  ['Star','#ff9500','Stars','Golden star'], ['Star','#30b0c7','Stars','Mint star'],
  ['Burst','#ff3b30','Stars','Fireburst'], ['Burst','#ffff00','Stars','Sunburst'],
  ['Diamond','#00ffff','Gems','Ice diamond'], ['Hexagon','#af52de','Gems','Amethyst']
].map(([figure,fill,category,name]) => ({ category, name, spec: { ...shapeSpec(), figure, fill, width: 5 } }))

export async function stickers(e) {
  const m = modal('Stickers'), search = input('Find a sticker', '', 'search')
  search.placeholder = 'Find a sticker'
  let category = 'All', items = []
  const grid = el('div', 'grid stickers')
  function display() {
    grid.replaceChildren()
    const query = search.value.toLocaleLowerCase()
    for (const item of items) {
      if (category !== 'All' && category !== item.category) continue
      if (!(item.name + ' ' + item.category).toLocaleLowerCase().includes(query)) continue
      const b = button(item.name, () => busy('Adding sticker…', async () => {
        const image = item.spec ? shapeImage(item.spec, 1024) : await createImageBitmap(item.blob)
        e.edit(doc => {
          // Keep the original PNG for autosave because ImageBitmap has no toBlob().
          const asset = e.assets.put(image, id(), item.blob)
          insert(doc, layer('Sticker', asset))
        })
        m.close()
      }), 'sticker')
      b.prepend(item.spec ? shapeImage(item.spec, 180) : thumbnail(item.thumb))
      grid.append(b)
    }
    if (!grid.children.length) grid.append(note('No matching stickers'))
  }
  function tabs() {
    m.body.replaceChildren(search, button('Create from Photo', () => pickImages(false, ([image]) =>
      saveSticker(image, async () => { category = 'Mine'; search.value = ''; await load() })), 'wide', 'Add Photo'),
      choices(['All','Mine','Love','Stars','Flowers','Gems'], category, v => { category = v; tabs() }), grid)
    display()
  }
  async function load() {
    items = [...builtIn, ...await all('stickers')].sort((a,b) => a.name.localeCompare(b.name))
    tabs()
  }
  search.oninput = display
  await load()
}

function cell(i, count, w, h, layout) {
  if (layout === 'Spotlight' && count > 1) {
    if (!i) return { x: 0, y: 0, w, h: h*0.6 }
    return { x: (i-1)*w/(count-1), y: h*0.6, w: w/(count-1), h: h*0.4 }
  }
  const cols = layout === 'Rows' ? 1 : layout === 'Columns' ? count : Math.ceil(Math.sqrt(count))
  const row = Math.floor(i/cols)
  const width = w/Math.min(cols, count-row*cols), height = h/Math.ceil(count/cols)
  return { x: (i%cols)*width, y: row*height, w: width, h: height }
}

export function collage(e) {
  let draft = structuredClone(e.doc)
  const settings = { layout: 'Grid', spacing: 2, outer: 4, corners: 1, border: 0, opacity: 1,
    decoration: 'Plain', ink: '#ffffff' }
  const photos = doc => doc.layers.filter(l => l.kind === 'Photo' && !l.hidden && !l.locked)
  function compose() {
    const doc = structuredClone(draft)
    const { w, h } = doc, u = Math.min(w,h), inset = u*settings.outer/100
    const list = photos(doc), layout = settings.layout
    list.forEach((item, i) => {
      const box = cell(i, list.length, w-2*inset, h-2*inset, layout)
      const gap = Math.min(Math.min(box.w,box.h)*0.4, u*settings.spacing/200)
      let width = box.w-2*gap, height = box.h-2*gap
      if (layout === 'Circles') width = height = Math.min(width, height)
      const size = oriented(source(item,e.assets), item.geometry)
      const factor = Math.min(size.w/width, size.h/height)
      const x = Math.max(0, Math.floor((size.w-width*factor)/2))
      const y = Math.max(0, Math.floor((size.h-height*factor)/2))
      item.crop = { x, y, w: size.w-2*x, h: size.h-2*y }
      Object.assign(item, { rounding: settings.corners, border: settings.border, frame: settings.decoration,
        borderInk: settings.ink, borderAlpha: settings.opacity })
      if (layout === 'Frames' || layout === 'Mood Board') {
        Object.assign(item, { shadow: 0.42, outline: 1, outlineInk: settings.ink })
      }
      item.angle = layout === 'Mood Board' ? (i%2 ? 0.13 : -0.11) : 0
      place(doc, item, (inset+box.x+box.w/2)/w, (inset+box.y+box.h/2)/h, Math.max(0.06, width/u, height/u))
    })
    doc.selection = null
    return doc
  }
  const set = key => value => { settings[key] = value; e.preview() }
  const knob = (label, key, max) => range(label, settings[key], 0, max, set(key))
  function controls() {
    const layouts = ['Grid','Columns','Rows','Spotlight','Frames','Circles','Mood Board']
    e.accept.disabled = !photos(draft).length
    const nodes = [strip(button('Add Photo', () => pickImages(true, images => {
      insertPhotos(draft, images.map(img => e.assets.put(img)))
      e.controls()
    })), button(dimensions(draft.w, draft.h), () => sizes(draft, size => { Object.assign(draft,size); e.controls() })),
    button('Background', () => background(e,draft,doc => { draft = doc; e.back() })))]
    if (e.accept.disabled) nodes.push(note('Layouts use visible, unlocked photos.'))
    nodes.push(choices(layouts, settings.layout, name => {
      settings.layout = name
      settings.decoration = name === 'Frames' ? 'Double' : 'Plain'
      settings.border = name === 'Frames' ? 7 : name === 'Mood Board' ? 4 : 0
      settings.corners = name === 'Circles' ? 50 : name === 'Frames' ? 8 : 1
      e.controls()
    }), knob('Spacing','spacing',12), knob('Outer margin','outer',20), knob('Corners','corners',50),
    options('Frame style', frames, settings.decoration, set('decoration')), color('Frame',settings.ink,set('ink')),
    knob('Thickness','border',20), knob('Opacity','opacity',1))
    return nodes
  }
  e.open({ title: 'Collage', controls, preview: () => e.show(e.renderer.draw(compose(),e.edge)),
    apply: () => e.commit(compose()) })
}
