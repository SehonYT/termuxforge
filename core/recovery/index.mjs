import {report} from '../diagnostics/trace.mjs'
import {latest,selectRelease} from '../updater/releases.mjs'
import {join,registry,digest} from '../config.mjs'
import {promote} from './backup.mjs'
import {stateFor} from './state.mjs'
import {intact,verify,metadata} from '../diagnostics/index.mjs'

export function current(base,name) {
  const {current}=stateFor(base)
  if (!current) throw Error('Run tforge install '+name+' first')
  if (!/^build-[A-Za-z0-9]+$/.test(current)) throw Error('Invalid installation state')
  return join(base,current)
}

// Exit codes can also come from a user's subprocess. Only retry if the
// installation itself fails an independent check or was replaced mid-run.
export function recover(base,name,install,failedBinary) {
  const stage=current(base,name)
  if (intact(stage,name)) {
    if (!failedBinary) return
    let healthy=true
    try { verify(stage,name) } catch (err) { report(err,'verify startup',name); healthy=false }
    if (healthy) {
      if (failedBinary===join(stage,registry[name].binary)) {
        throw Error('Startup checks passed. Leaving the original exit status unchanged.')
      }
      return
    }
  }
  // A self-updater may swap the executable before launch or during it.
  // Never execute the replacement until it matches a verified vendor archive.
  try {
    const m=metadata(stage)
    if (m.upstream) {
      const hash=digest(join(stage,registry[name].binary))
      if (hash===m.upstream) {
        install(base,name,m.release,hash)
        return
      }
      if (hash!==m.sha256 && name!=='codex') {
        const release=selectRelease(name,m.release,latest(name))
        if (release.version!==m.version) {
          install(base,name,release,hash)
          return
        }
      }
    }
  } catch (err) { report(err,'repatch',name) }
  console.error('  ! '+name+' changed or is incomplete. Checking backup…')
  const {previous}=stateFor(base)
  if (previous && /^build-[A-Za-z0-9]+$/.test(previous)) {
    const backup=join(base,previous)
    if (intact(backup,name)) {
      try {
        verify(backup,name)
        promote(base,previous,name)
        console.log('  ✓ Restored the previous working build')
        return
      } catch (err) { report(err,'restore backup',name) }
    }
  }
  install(base,name)
}
