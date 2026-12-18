import fs from 'node:fs'
import {join,remove} from '../config.mjs'

export function activate(base, candidate, hold) {
  const file = join(base,'state.json')
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
  const next = {current:candidate, previous:state.current,hold}
  fs.writeFileSync(file+'.new', JSON.stringify(next))
  fs.renameSync(file+'.new',file)
  if (state.previous && state.previous!==candidate && state.previous!==state.current && /^build-[a-zA-Z0-9]+$/.test(state.previous))
    remove(join(base,state.previous))
}

export function stateFor(base) {
  const file = join(base,'state.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
}
