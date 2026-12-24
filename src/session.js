import { path } from './db-engine.js'
import { UserError } from './ui.js'

// A shared lock lives as long as this window. A protection change needs exclusive ownership,
// including while its inactive stores are being populated. The browser frees locks on teardown.
const name='freestyle-session:'+path
let release
export function enter() {
  if (!navigator.locks) return Promise.resolve()
  return new Promise((resolve,reject) => {
    const held=navigator.locks.request(name,{mode:'shared'},() => new Promise(done => {
      release=() => { done(); return held }
      resolve()
    })).catch(reject)
  })
}
export async function exclusive(change) {
  if (!navigator.locks || !release) throw new UserError('Library protection needs Web Locks.')
  await release()
  release=null
  try {
    await navigator.locks.request(name,{ifAvailable:true},async lock => {
      if (!lock) throw new UserError('Close all other Freestyle tabs and app windows, then try again.')
      await change()
    })
  } finally { await enter() }
}
