import {report} from '../diagnostics/trace.mjs'
// Start in a fresh process after fast-forwarding so all imports use the new code.
// The parent owns the manager lock for the entire refresh and rebuild.
import fs from 'node:fs'
import {root,join,names} from '../config.mjs'
import {stateFor} from '../recovery/state.mjs'
import {metadata,intact} from '../diagnostics/index.mjs'
import {install} from '../installer/index.mjs'
import {latest,selectRelease} from './releases.mjs'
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
    const stage=current && /^build-[a-zA-Z0-9]+$/.test(current) ? join(base,current) : null
    let prior,candidate
    if (stage) {
      try { prior=metadata(stage) } catch {}
    }
    try { if (mode!=='repair') candidate=latest(name) }
    catch (err) {
      report(err,'release lookup',name)
      console.error('  • '+name+' upstream check failed. Using known releases.')
      if (mode!=='launch' && mode!=='background') process.exitCode=1
    }
    const specific=name==='codex' && process.env.CODEX_RELEASE && process.env.CODEX_RELEASE!=='latest'
    if (specific && !candidate) throw Error('Requested release could not be verified')
    const release=specific ? candidate : selectRelease(name,prior?.release,candidate)
    const automatic=mode==='background' || mode==='launch'
    if (automatic && (hold===revision || hold===revision+'@'+release.version)) continue
    const software=prior && prior.version!==release.version
    if (!process.env.TFORGE_FORCE_REPAIR && stage && intact(stage,name) && prior?.patchId===revision && !software) {
      if (mode!=='launch') console.log('  ✓ '+name+' '+release.version+' '+revision+' is current')
      continue
    }
    if (software) console.log('  ↑ '+name+' software update '+prior.version+' → '+release.version)
    console.log('  ↻ '+name+(current && prior?.patchId!==revision?' patch update available':' applying patch')+' → '+revision)
    if (mode==='launch') console.log('    Applying and testing before launch…')
    let replacement
    if (target==='agy' && software && !automatic && prior.sha256 && intact(stage,name)) {
      const {nativeUpdate}=await import('../../packages/antigravity/update.mjs')
      console.log('  Checking the native updater in a private copy…')
      try {
        replacement=await nativeUpdate(base,join(stage,prior.binary),prior.sha256)
      } catch (error) {
        report(error,'native update',name)
        console.error('  • Falling back to the verified archive.')
      }
    }
    install(base,name,release,replacement)
    changed.push(name)
  } catch (err) {
    report(err,'apply update',name)
    process.exitCode=1
  }
}
if (!found) {
  console.log('  No managed CLIs to update. Standalone installs are separate.')
  console.log('  Run tforge setup to choose a CLI.')
}
if (mode==='background' && changed.length)
  fs.writeFileSync(target==='--all'?join(root,'.notice'):join(root,target,'.notice'),'TermuxForge updated '+changed.join(', ')+'.\n')
