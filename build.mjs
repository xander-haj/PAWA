import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { icons } from './src/ui.js'
import { symbols, svg } from './tool-icons.mjs'
import { iconPNG } from './install-icon.mjs'

// Publish only the entry graph, explicit workers, styles and icons. Never copy a source tree wholesale.
const build = 'assets-' + randomUUID()
const lucide = 'node_modules/lucide-static/'
const files = new Map()
function emit(path,bytes) {
  if (!/^[a-zA-Z0-9./-]+$/.test(path) || path.includes('..') || path.startsWith('/')) throw Error('Invalid asset')
  if (!path.endsWith('.png')) {
    const text=bytes.toString()
    const secrets=[
      /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
      /\b(?:gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_\w{30,}|npm_[a-zA-Z0-9]{30,}|AKIA[A-Z0-9]{16})\b/,
      /(?:api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*['"][^'"]{12,}/i
    ]
    if (secrets.some(pattern => pattern.test(text))) throw Error('Possible credentials in '+path)
    if (path.endsWith('.svg') && /<\s*(?:script|foreignObject|image|use)\b|\s(?:on\w+|(?:xlink:)?href)\s*=|url\(/i.test(text)) {
      throw Error('Active or linked icon content in '+path)
    }
  }
  files.set(path,bytes)
}
async function moduleFile(name) {
  if (!/^[a-z0-9-]+\.js$/.test(name)) throw Error('Unexpected module path')
  const path = build+'/'+name
  if (files.has(path)) return
  const text = await readFile('src/'+name,'utf8')
  emit(path,text)
  for (const [,child] of text.matchAll(/(?:from\s+|import\s*)['"]\.\/([^'"]+)['"]/g)) await moduleFile(child)
}
for (const name of ['entry.js','main.js','zip-writer.js']) await moduleFile(name)
for (const name of ['app.css','settings.css','editor.css','app-icon.svg']) {
  emit(build+'/'+name,await readFile('src/'+name))
}
for (const name of new Set(Object.values(icons))) {
  const path = 'icons/'+name+'.svg'
  emit(build+'/'+path,Object.hasOwn(symbols,name) ? svg(symbols[name]) : await readFile(lucide+path))
}
const license = (await readdir(lucide)).find(name => /^licen[sc]e(\.\w+)?$/i.test(name))
if (!license) throw Error('Missing Lucide license')
emit(build+'/lucide-license.txt',await readFile(lucide+license))
emit('manifest.webmanifest',await readFile('manifest.webmanifest'))
for (const n of [192,512]) emit('icon-'+n+'.png',iconPNG(n))
const html = await readFile('index.html','utf8')
emit('index.html',html.replaceAll('./src/','./'+build+'/'))
const hashes = Object.fromEntries([...files].map(([path,data]) =>
  [path,createHash('sha256').update(data).digest('hex')]))
const worker = await readFile('offline-worker.js','utf8')
emit('sw.js','const release = '+JSON.stringify({build,hashes})+'\n'+worker)
// In Actions a pre-existing output path could include committed files outside the release list.
if (process.env.GITHUB_ACTIONS==='true') await mkdir('dist')
await mkdir('dist/'+build+'/icons',{recursive:true})
for (const [path,data] of files) await writeFile('dist/'+path,data)
