import { el, range } from './ui.js'
import { clamp, rgb } from './pixels.js'

// The hue starts at the right and increases clockwise. Distance from the center is saturation.
export function accentWheel(initial, change) {
  const marker = el('span')
  const disc = el('div','accent-wheel',marker)
  disc.setAttribute('aria-hidden','true')
  let hue = 0, saturation = 0, light = 1
  const slider = range('Brightness',100,0,100,n => { light = n/100; publish() },1)
  const view = el('details','accent-picker',el('summary','','Color wheel'),disc,slider)
  function draw() {
    const radians = hue * Math.PI / 180
    marker.style.left = (1+saturation*Math.cos(radians))*50+'%'
    marker.style.top = (1+saturation*Math.sin(radians))*50+'%'
    disc.style.setProperty('--shade',1-light)
    const percent = Math.round(light*100)
    slider.querySelector('input').value = percent
    slider.querySelector('output').value = percent
  }
  function publish() {
    draw()
    const hex = [5,3,1].map(offset => {
      const k = (offset+hue/60)%6
      const value = light * (1-saturation*clamp(Math.min(k,4-k)))
      return Math.round(value*255).toString(16).padStart(2,'0')
    }).join('')
    change('#'+hex)
  }
  function sync(value) {
    const [r,g,b] = rgb(value)
    const max = Math.max(r,g,b), delta = max-Math.min(r,g,b)
    if (delta) {
      const sector = max === r ? (g-b)/delta : max === g ? 2+(b-r)/delta : 4+(r-g)/delta
      hue = (sector*60+360)%360
    }
    saturation = max ? delta/max : 0
    light = max/255
    draw()
  }
  function pick(event) {
    const rect = disc.getBoundingClientRect()
    const x = event.clientX-rect.left-rect.width/2, y = event.clientY-rect.top-rect.height/2
    hue = (Math.atan2(y,x)*180/Math.PI+360)%360
    saturation = clamp(Math.hypot(x,y)*2/rect.width)
    publish()
  }
  disc.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    disc.setPointerCapture(event.pointerId)
    pick(event)
  }
  disc.onpointermove = event => { if (disc.hasPointerCapture(event.pointerId)) pick(event) }
  sync(initial)
  return { view, sync }
}
