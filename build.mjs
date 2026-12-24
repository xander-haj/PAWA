import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { icons } from './src/ui.js'
import { symbols, svg } from './tool-icons.mjs'

// Each deployment has a distinct module graph, even under a Pages repository prefix.
const build = 'assets-' + randomUUID()
const output = 'dist/' + build
const lucide = 'node_modules/lucide-static/'
await mkdir(output + '/icons', { recursive: true })
for (const name of await readdir('src')) {
  if (/\.(js|css|svg)$/.test(name)) await copyFile('src/' + name, output + '/' + name)
}
for (const name of new Set(Object.values(icons))) {
  const path = 'icons/' + name + '.svg'
  if (Object.hasOwn(symbols, name)) await writeFile(output + '/' + path, svg(symbols[name]))
  else await copyFile(lucide + path, output + '/' + path)
}
const license = (await readdir(lucide)).find(name => /^licen[sc]e(\.\w+)?$/i.test(name))
if (!license) throw new Error('Missing Lucide license')
await copyFile(lucide + license, output + '/lucide-license.txt')
const html = await readFile('index.html', 'utf8')
await writeFile('dist/index.html', html.replaceAll('./src/', './' + build + '/'))
