// Start in a fresh process after fast-forwarding so all imports use the new code.
// The parent owns the manager lock for the entire refresh and rebuild.
import fs from 'node:fs'
import {root,join,registry,names} from '../config.mjs'
import {stateFor} from '../recovery/state.mjs'
import {metadata,intact} from '../diagnostics/index.mjs'
import {install} from '../installer/index.mjs'
import {patchId} from './version.mjs'

const [target,mode]=process.argv.slice(2)
if (fs.readFileSync(join(root,'lock','pid'),'utf8')!==String(process.ppid))
  throw Error('Use tforge update')
const selected=target==='--all'?names:[target]
let found=0
const changed=[]
for (const name of selected) {
  try {
    const base=join(root,name)
    const {current,hold}=stateFor(base)
    if (!current && target==='--all') continue
    found++
    const revision=patchId(name)
    if (mode==='background' && hold===revision) continue
    if (current && /^build-[a-zA-Z0-9]+$/.test(current)) {
      const stage=join(base,current)
      if (intact(stage,name) && metadata(stage).patchId===revision) {
        console.log('  ✓ '+name+' '+registry[name].version+' '+revision+' is current')
        continue
      }
    }
    console.log('  ↻ '+name+' → '+revision)
    install(base,name)
    changed.push(name)
  } catch (err) {
    console.error('  ✗ '+name+' — '+err.message)
    process.exitCode=1
  }
}
if (!found) {
  console.log('  No managed CLIs to update. Standalone installs are separate.')
  console.log('  Run tforge setup to choose a CLI.')
}
if (mode==='background' && changed.length)
  fs.writeFileSync(join(root,'.notice'),'TermuxForge updated '+changed.join(', ')+'.\n')
