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
    try { verify(stage,name) } catch { healthy=false }
    if (healthy) {
      if (failedBinary===join(stage,registry[name].binary)) {
        throw Error('Startup checks passed. Leaving the original exit status unchanged.')
      }
      return
    }
  }
  if (!failedBinary) {
    try {
      const m=metadata(stage)
      if (m.upstream && digest(join(stage,registry[name].binary))===m.upstream) {
        install(base,name,m.release,m.upstream)
        return
      }
    } catch (err) { console.error('Repatch failed:',err.message) }
  }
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
      } catch {}
    }
  }
  install(base,name)
}
