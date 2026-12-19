import fs from 'node:fs'
import {join,remove} from '../config.mjs'

export function activate(base, candidate, hold, backup) {
  const file = join(base,'state.json')
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
  const next = {current:candidate, previous:backup ?? state.current,hold}
  fs.writeFileSync(file+'.new', JSON.stringify(next))
  fs.renameSync(file+'.new',file)
  for (const id of new Set([state.current,state.previous])) {
    if (id && id!==candidate && id!==next.previous && /^build-[a-zA-Z0-9]+$/.test(id)) {
      try { remove(join(base,id)) } catch { console.error('Could not prune old build '+id) }
    }
  }
}

export function stateFor(base) {
  const file = join(base,'state.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
}
