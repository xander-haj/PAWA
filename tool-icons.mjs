// Original 24-unit drawings for the symbols used by the native toolbar.
// The browser uses these as masks, so filled regions and cutouts must use alpha.
const line = d => '<path d="' + d + '"/>'
const solid = d => '<path stroke="none" fill="black" fill-rule="evenodd" d="' + d + '"/>'
const circle = (x,y,r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`
const rect = (x,y,w,h,r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`
const mirror = drawing => '<g transform="translate(24 0) scale(-1 1)">' + drawing + '</g>'
const undo = line('M9 4 2 10l7 6M3 10h11c5 0 7 3 7 8v2')
const photo = line('M2 17l5-6 5 5 3-3 7 6') + circle(15,9,1.4)
const stack = rect(4,8,16,14,2.5) + line('M6 5h12M8 2h8')
const squares = rect(2,7,15,15,2.5) + line('M7 4q0-2 2-2h10q3 0 3 3v10q0 2-2 2')
const folder = line('M2 9V6q0-2 2-2h5l2.5 3H20q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9h20')
const type = line('M1.5 19 7 4l5.5 15M3.5 14h7M15 11c1-3 7-3 7 1v7M22 13.5c-4 0-7.5.4-7 3.6s6 2.7 7-1')
const clock = line('M20 8a9 9 0 1 0 1 7M20 2v6h-6')
const plusPhoto = line('M12 19H4q-2 0-2-2V6q0-2 2-2h15q2 0 2 2v5M2 16l5-6 5 5') +
  circle(14,8,1.3) + circle(18,17,5) + line('M16 17h4m-2-2v4')

export const symbols = {
  home: line('M1 11 11 2.5q1-.8 2 0L23 11M4 9v11q0 1 1 1h5v-7h4v7h5q1 0 1-1V9'),
  undo, redo: mirror(undo),
  export: line('M7 9H5q-2 0-2 2v8q0 2 2 2h14q2 0 2-2v-8q0-2-2-2h-2M12 2v14M8 12l4 4 4-4'),
  'photo-plus': plusPhoto,
  'photo-frame': rect(2,4,20,16) + photo,
  'photo-stack': rect(2,6,16,14) + line('M6 3h14q2 0 2 2v11M2 17l5-6 5 5 2-2 4 4') + circle(13,10,1),
  'square-circle': rect(10,10,12,12) + line('M7 16a7.1 7.1 0 1 1 9-9'),
  'circle-square': circle(16,16,6) + line('M7 14H4q-2 0-2-2V4q0-2 2-2h8q2 0 2 2v3'),
  smile: circle(12,12,10) + line('M8.5 9v1m7-1v1M7 14q5 7 10 0'),
  brush: line('M2 3h19v8q0 3-3 3h-4v6a2 2 0 0 1-4 0v-6H5q-3 0-3-3ZM2 9h19M7 3v3m4-3v2'),
  checker: rect(2,4.5,20,15) + solid('M2 4.5h5v5H2ZM12 4.5h5v5h-5ZM7 9.5h5v5H7ZM17 9.5h5v5h-5Z' +
    'M2 14.5h5v5H2ZM12 14.5h5v5h-5Z'),
  'text-format': type,
  'text-styles': '<g transform="translate(3 0) skewX(-10) scale(.94 1)">' + type + '</g>',
  character: line('M4.5 21 11 3h2l6.5 18M7 15h10'),
  'text-size': line('M1 20 5 9l4 11M2.5 16h5M10 20l6-17 6 17M12 15h8'),
  'center-lines': line('M2 4h20M6 9h12M2 14h20M6 19h12'),
  waveform: line('M1 12h4l2-6 3 14 4-17 3 13 2-4h4'),
  stack,
  squares,
  duplicate: squares + line('M5.5 14.5h8m-4-4v8'),
  'save-sticker': rect(2,2,20,20,4) + line('M7 12h10m-5-5v10'),
  'half-circle': circle(12,12,10) + solid('M12 2a10 10 0 0 0 0 20Z'),
  concentric: circle(12,12,10) + circle(12,12,5),
  diagonal: line('M3 3l18 18M3 11V3h8M13 21h8v-8'),
  skew: line('M7 5h15l-5 14H2Z'),
  'rotate-object': rect(4,10,13,12) + line('M6 6Q16-2 22 9M22 3v6h-6'),
  clockwise: clock,
  chart: line('M3 2v19h19M6 16l5-7 4 3 6-9'),
  drop: line('M12 2C10 6 4.5 11 4.5 15a7.5 7.5 0 0 0 15 0C19.5 11 14 6 12 2Z'),
  filters: circle(12,8,6) + circle(7.5,16,6) + circle(16.5,16,6),
  inset: rect(2,2,20,20,4) + solid('M8 6h8q2 0 2 2v8q0 2-2 2H8q-2 0-2-2V8q0-2 2-2Z'),
  rectangle: rect(2,4.5,20,15,3),
  collections: rect(2,9,20,13) + line('M4 6h16M6 3h12'),
  more: circle(12,12,10) + line('M7 12h.1m4.9 0h.1m4.9 0h.1'),
  locked: line('M7 10V7a5 5 0 0 1 10 0v3') + solid('M6 9h12q2 0 2 2v9q0 2-2 2H6q-2 0-2-2v-9q0-2 2-2Z'),
  folder,
  'font-import': line('M12 20H4q-2 0-2-2V6q0-2 2-2h5l3 3h8q2 0 2 2v2M2 10h14') +
    circle(18,17,5) + line('M16 17h4m-2-2v4')
}

export function svg(drawing) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
    'fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    drawing + '</svg>'
}
