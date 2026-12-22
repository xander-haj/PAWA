import { canvas, context, copy, seed, unit } from './pixels.js'
import { rounded, tile } from './art.js'

export const overlays = ['Light Leak', 'Lens Flare', 'Bokeh', 'Dust', 'Snow', 'Light Mask', 'Border Mask',
  'Paper', 'Rainbow']
export function overlay(image, fx) {
  const { width: w, height: h } = image, u = unit(image)/100
  const x = w*fx.x, y = h*fx.y, random = seed()
  const art = canvas(w, h), ctx = context(art)
  function halo(px, py, radius, color, opacity = 1) {
    const ramp = ctx.createRadialGradient(px, py, 0, px, py, radius)
    ramp.addColorStop(0, color)
    ramp.addColorStop(1, color + '00')
    ctx.fillStyle = ramp
    ctx.globalAlpha = opacity
    ctx.fillRect(px-radius, py-radius, radius*2, radius*2)
  }
  if (fx.name === 'Paper') {
    ctx.fillStyle = ctx.createPattern(tile({ tile: 'Paper', color: '#fff', detail: '#000' }), 'repeat')
    ctx.fillRect(0, 0, w, h)
  } else if (fx.name === 'Rainbow') {
    const ramp = ctx.createLinearGradient(0, 0, w, h)
    for (let i = 0; i <= 6; i++) ramp.addColorStop(i/6, 'hsl(' + i*60 + ' 100% 50%)')
    ctx.fillStyle = ramp
    ctx.globalAlpha = 0.6
    ctx.fillRect(0, 0, w, h)
  } else if (fx.name === 'Border Mask') {
    ctx.strokeStyle = fx.first
    ctx.lineWidth = 14*u
    ctx.stroke(rounded(0, 0, w, h, u*10))
    ctx.lineWidth = 0.6*u
    ctx.stroke(rounded(9*u, 9*u, w-18*u, h-18*u, 3*u))
  } else if (fx.name === 'Light Leak' || fx.name === 'Light Mask') {
    halo(x, y, Math.max(w,h)*0.75, fx.first)
    if (fx.name === 'Light Mask') {
      for (let i = 0; i < 12; i++) halo(random()*w, random()*h, (5 + random()*20)*u, fx.second, 0.55)
    }
  } else if (fx.name === 'Lens Flare') {
    halo(x, y, 32*u, '#ff9900', 0.8)
    halo(x, y, 12*u, '#ffffff')
    ctx.strokeStyle = '#ffffff99'
    for (let i = 0; i < 12; i++) {
      const a = Math.PI*i/6
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(a)*19*u, y + Math.sin(a)*19*u)
    }
    ctx.stroke()
    for (let i = 1; i <= 9; i++) {
      halo(x+(w-2*x)*i*0.14, y+(h-2*y)*i*0.14, u*(2+8*random()), '#00ffff', 0.55)
    }
  } else {
    const grain = fx.name === 'Film Grain', bokeh = fx.name === 'Bokeh'
    const count = grain ? 65000 : bokeh ? 48 : 650
    for (let i = 0; i < count; i++) {
      const px = random()*w, py = random()*h
      let d = Math.max(1, u*random()*(fx.name === 'Snow' ? 1.2 : 0.4))
      if (grain) {
        ctx.fillStyle = 'hsl(0 0% ' + random()*100 + '% / 0.3)'
        ctx.fillRect(px, py, Math.max(1,u*0.21), Math.max(1,u*0.21))
      } else {
        if (bokeh) d = (3 + random()*16)*u
        ctx.fillStyle = bokeh ? 'hsl(' + random()*360 + ' 100% 80%)' : '#fff'
        ctx.globalAlpha = bokeh ? 0.32 : 0.3 + random()*0.7
        ctx.beginPath()
        ctx.arc(px+d/2, py+d/2, d/2, 0, 2*Math.PI)
        ctx.fill()
      }
    }
  }
  const result = copy(image), out = context(result)
  out.globalCompositeOperation = fx.name === 'Paper' ? 'multiply' : 'source-atop'
  out.drawImage(art, 0, 0)
  out.globalCompositeOperation = 'source-over'
  return result
}
