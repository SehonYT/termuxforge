import {join} from '../config.mjs'
import {activate,stateFor} from './state.mjs'
import {intact,verify} from '../diagnostics/index.mjs'

export function current(base,name) {
  const {current}=stateFor(base)
  if (!current) throw Error('Run tforge install '+name+' first')
  if (!/^build-[A-Za-z0-9]+$/.test(current)) throw Error('Invalid installation state')
  return join(base,current)
}

// Do not repeat a user's command after a crash. Recover before invoking it.
export function recover(base,name,install) {
  const stage=current(base,name)
  if (intact(stage,name)) return
  console.error('  ! '+name+' changed or is incomplete. Checking backup…')
  const {previous}=stateFor(base)
  if (previous && /^build-[A-Za-z0-9]+$/.test(previous)) {
    const backup=join(base,previous)
    if (intact(backup,name)) {
      try {
        verify(backup,name)
        activate(base,previous)
        console.log('  ✓ Restored the previous working build')
        return
      } catch {}
    }
  }
  install(base,name)
}
