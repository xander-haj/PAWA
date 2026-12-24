import { canvas, clamp, context, morphology, read, rgb, unit } from './pixels.js'
import { oil, soften, spatial } from './blur.js'
import { overlay, overlays } from './overlays.js'

export const groups = {
  Recolor: ['Tint', 'Replace Color', 'HSL', 'Selective Color'],
  Adjust: ['Brightness', 'Contrast', 'Saturation', 'Hue', 'Highlights', 'Shadows', 'Temperature',
    'Clarity', 'Sharpness', 'Curves', 'HSL', 'Selective Color', 'Replace Color', 'Color Grading', 'Tint'],
  Effects: ['Black & White', 'Sepia', 'Vintage', 'Film Grain', 'Natural', 'Dramatic', 'Duotone', 'Pop Art',
    'Glitch', 'Mirror', 'Rainbow', 'Color Splash', 'Replace Color', 'Sketch', 'Pencil', 'Watercolor', 'Oil Paint',
    'Cartoon', 'Paper', 'Glow', 'Line Art', 'Crystal', 'Comic'],
  Blur: ['Standard', 'Gaussian', 'Smart', 'Motion', 'Focal Zoom', 'Pixelate', 'Tilt Shift'],
  Overlays: overlays,
  'Remove Color': ['Remove White', 'Remove Black', 'Green Screen', 'Remove Color', 'Replace Color']
}
export const removesColor = name => name === 'Green Screen' || name.startsWith('Remove ')
export function effect(name, amount = 0.35) {
  return {
    name, strength: 1, amount, x: 0.5, y: 0.5, hue: 0, saturation: 0, lightness: 0,
    first: '#ff3b30', second: '#30b0c7', tolerance: 0.22,
    curves: Array.from({ length: 4 }, () => [0, 0.25, 0.5, 0.75, 1])
  }
}
const mix = (a, b, t) => a + (b - a)*t
function curve(n, values) {
  const p = clamp(n)*4, i = Math.min(3, Math.floor(p))
  return mix(values[i], values[i+1], p-i)
}

function adjust(image, fx, radius) {
  const { width: w, height: h } = image
  const { name, amount, tolerance } = fx
  const target = { 'Remove White': '#ffffff', 'Remove Black': '#000000', 'Green Screen': '#00ff00' }[name]
  const first = rgb(target || fx.first).map(n => n/255), second = rgb(fx.second).map(n => n/255)
  const pixels = read(image), data = pixels.data
  const removing = removesColor(name)
  const shifting = removing && fx.shiftEdge
  const lines = ['Sketch', 'Pencil', 'Cartoon', 'Line Art', 'Comic'].includes(name)
  const src = lines || name === 'Glitch' ? data.slice() : null
  const radii = { Clarity: unit(image)*0.02, Sharpness: 1, Smart: 2, Glow: radius,
    'Tilt Shift': radius, Watercolor: Math.max(1, unit(image)*0.006) }
  const blur = radii[name] ? read(soften(image, radii[name])).data : null
  const controls = {
    Natural: [1.06, 1.12, 0.02], Dramatic: [1.45, 0.78, -0.04], 'Pop Art': [1.4, 2, 0],
    Cartoon: [1.15, 1.35, 0], Comic: [1.35, 1.45, 0], Brightness: [1, 1, amount],
    Contrast: [1 + amount, 1, 0], Saturation: [1, 1 + amount, 0]
  }[name]
  const key = ['Remove White', 'Remove Black', 'Green Screen', 'Remove Color', 'Replace Color',
    'Selective Color', 'Color Splash'].includes(name)
  const hsl = ['HSL', 'Hue', 'Selective Color'].includes(name)
  const luma = i => (src[i]*0.2126 + src[i+1]*0.7152 + src[i+2]*0.0722)/255
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]/255, g = data[i+1]/255, b = data[i+2]/255
    const l = r*0.2126 + g*0.7152 + b*0.0722
    const x = i/4 % w, y = Math.floor(i/4/w)
    const dist = key ? Math.sqrt((r-first[0])**2 + (g-first[1])**2 + (b-first[2])**2) : 0
    const t = clamp((tolerance-dist)/Math.max(0.02, tolerance*0.25) + 0.5)
    if (removing) {
      const excess = name === 'Green Screen' ? clamp((g-Math.max(r,b)-(1-tolerance)*0.36)*10) : 0
      data[i+3] = (shifting ? 255 : data[i+3]) * (1 - Math.max(t, excess))
      continue
    }
    if (name === 'Glitch') {
      const offset = Math.max(1, Math.round(unit(image)*0.016))
      data[i] = x < offset ? 0 : src[i-4*offset]
      continue
    }
    let hue = 0, level = 0, chroma = 0, gradient = 0
    if (hsl) {
      const high = Math.max(r,g,b), low = Math.min(r,g,b), delta = high-low
      level = (high+low)/2
      const saturation = delta ? delta/(1-Math.abs(2*level-1)) : 0
      if (delta) hue = (high === r ? (g-b)/delta : high === g ? (b-r)/delta+2 : (r-g)/delta+4)/6
      hue += (name === 'Hue' ? amount : fx.hue)/2
      level = clamp(level + fx.lightness)
      chroma = clamp(saturation + fx.saturation)*Math.min(level, 1-level)
    }
    if (lines) {
      const dx = luma(x < w-1 ? i+4 : i) - luma(x ? i-4 : i)
      const dy = luma(y < h-1 ? i+4*w : i) - luma(y ? i-4*w : i)
      gradient = Math.sqrt(dx*dx+dy*dy)
    }
    for (let c = 0; c < 3; c++) {
      const v = data[i+c]/255, soft = blur ? blur[i+c]/255 : v
      let n = v
      if (controls) n = (mix(l, v, controls[1])-0.5)*controls[0]+0.5+controls[2]
      if (hsl) {
        const k = ((c === 0 ? 0 : c === 1 ? 8 : 4) + (hue+2)*12)%12
        const shifted = level - chroma*clamp(Math.min(k-3, 9-k), -1, 1)
        n = mix(v, shifted, name === 'Selective Color' ? t : 1)
      }
      switch (name) {
        case 'Highlights': n += amount*l*l*0.55; break
        case 'Shadows': n += amount*(1-l)**2*0.55; break
        case 'Temperature': n *= 1 + (1-c)*amount*0.43; break
        case 'Clarity': n += (v-soft)*amount*2; break
        case 'Sharpness': n += (v-soft)*amount*3; break
        case 'Curves': n = curve(curve(v, fx.curves[0]), fx.curves[c+1]); break
        case 'Replace Color': n = mix(v, second[c], t); break
        case 'Tint': n = first[c]; break
        case 'Color Grading': n = mix(v, mix(first[c], second[c], l), amount); break
        case 'Duotone': n = mix(first[c], second[c], l); break
        case 'Color Splash': n = mix(l, v, t); break
        case 'Black & White': n = (l-0.5)*1.28+0.5; break
        case 'Sepia':
          n = c === 0 ? 0.393*r+0.769*g+0.189*b : c === 1 ? 0.349*r+0.686*g+0.168*b : 0.272*r+0.534*g+0.131*b
          break
        case 'Vintage': n = mix(v, l, 0.33)*0.85 + 0.12-c*0.032; break
        case 'Dramatic': n *= 1 - 1.8*Math.max(0, (x/w-0.5)**2+(y/h-0.5)**2-0.14); break
        case 'Pop Art': n = Math.round(n*3)/3; break
        case 'Sketch': n = 1-gradient*5; break
        case 'Pencil': n = 1-clamp(gradient*4 + (1-l)*0.19); break
        case 'Line Art': n = 1-clamp((gradient-0.075)*14); break
        case 'Cartoon': n = Math.round(n*6)/6*(1-clamp((gradient-0.09)*10)); break
        case 'Comic':
          n = Math.round(n*4)/4*(1-clamp(gradient*5))
          if (Math.cos(x*1.6)*Math.cos(y*1.6) > l) n *= 0.6
          break
        case 'Watercolor': n = Math.round((soft + soft*(1-soft)*0.38)*13)/13; break
        case 'Glow': n = v + soft*(1-v); break
        case 'Smart': n = mix(v, soft, clamp(1-Math.abs(v-soft)/(0.01+amount*0.23))); break
        case 'Tilt Shift': n = mix(v, soft, clamp((Math.abs(y/h-fx.y)-0.08)/0.28)); break
      }
      data[i+c] = n*255
    }
  }
  const result = canvas(w,h)
  context(result).putImageData(pixels, 0, 0)
  if (shifting) {
    // Morph key coverage separately so restored edges use original RGB and never exceed source alpha.
    const radius = Math.max(1, Math.round(Math.abs(fx.shiftEdge)*unit(image)/100))
    const matte = morphology(result, Math.sign(fx.shiftEdge)*radius)
    const ctx = context(result)
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(image, 0, 0)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(matte, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
  }
  return result
}

function apply(image, fx) {
  const radius = fx.amount*unit(image)*0.06
  if (overlays.includes(fx.name) || fx.name === 'Film Grain') return overlay(image, fx)
  if (fx.name === 'Oil Paint') return oil(image, fx.amount)
  if (fx.name === 'Gaussian' || fx.name === 'Standard') return soften(image, radius, fx.name === 'Standard' ? 1 : 3)
  if (['Motion', 'Focal Zoom', 'Mirror', 'Pixelate', 'Crystal'].includes(fx.name)) return spatial(image, fx, radius)
  return adjust(image, fx, radius)
}

export function filter(image, effects, assets) {
  for (const fx of effects) {
    if (!fx.strength) continue
    const next = apply(image, fx)
    if (fx.mask || fx.strength < 1) {
      const previous = read(image).data, result = read(next), data = result.data
      let mask
      if (fx.mask) {
        const temp = canvas(image.width, image.height)
        context(temp).drawImage(assets.image(fx.mask), 0, 0, temp.width, temp.height)
        mask = read(temp).data
      }
      for (let i = 0; i < data.length; i += 4) {
        const t = fx.strength*(mask ? mask[i]/255 : 1)
        const a = previous[i+3]*(1-t), b = data[i+3]*t
        for (let c = i; c < i+3; c++) data[c] = (previous[c]*a + data[c]*b)/(a+b || 1)
        data[i+3] = a+b
      }
      context(next).putImageData(result, 0, 0)
    }
    image = next
  }
  return image
}
