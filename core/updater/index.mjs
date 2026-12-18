import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,root,here,registry,names} from '../config.mjs'

import {latest} from './releases.mjs'
export function check(name) {
  if (name && !names.includes(name)) throw Error('Unknown package')
  for (const id of name?[name]:names) {
    let version
    try { version=latest(id).version }
    catch (err) { version='unavailable ('+err.message+')'; process.exitCode=1 }
    console.log('  '+id.padEnd(11)+'catalog '+registry[id].version+'   upstream '+version)
  }
}

export function due(name) {
  const stamp=name ? join(root,name,'.last-check') : join(root,'.last-check')
  const interval=Number(process.env.TFORGE_UPDATE_INTERVAL??21600)*1000
  return process.env.TFORGE_AUTO_UPDATE!=='0' && Number.isFinite(interval) && interval>=0 &&
    (!fs.existsSync(stamp) || Date.now()-fs.statSync(stamp).mtimeMs>=interval)
}

export function update(target='--all',mode='manual') {
  if (target!=='--all' && !names.includes(target)) throw Error('Choose '+names.join(', ')+' or --all')
  const automatic=mode==='background' || mode==='launch'
  if (automatic && !due(mode==='launch'?target:undefined)) return
  const notice=join(root,'.notice')
  const stamp=mode==='launch'?join(root,target,'.last-check'):join(root,'.last-check')
  if (automatic) fs.writeFileSync(stamp,'')
  const refresh=spawnSync('bash',[join(here,'core/updater/refresh.sh'),here,mode],{stdio:'inherit'})
  if (automatic && refresh.status===3) return
  const ok=refresh.status===0 && spawnSync(process.execPath,
    [join(here,'core/updater/apply.mjs'),target,mode],{stdio:'inherit'}).status===0
  if (!ok) {
    if (mode==='background') fs.writeFileSync(notice,'Automatic update failed. Run tforge update for details.\n')
    throw Error('Update incomplete. Fix the error above and retry tforge update.')
  }
  if (!automatic && target==='--all') {
    fs.writeFileSync(stamp,'')
    fs.rmSync(notice,{force:true})
  }
}
