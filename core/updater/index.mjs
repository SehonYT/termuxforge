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
  const prefix=name?.toUpperCase()
  const interval=Number(process.env[prefix+'_UPDATE_INTERVAL']??process.env.TFORGE_UPDATE_INTERVAL??21600)*1000
  return process.env.TFORGE_AUTO_UPDATE!=='0' && Number.isFinite(interval) && interval>=0 &&
    (!fs.existsSync(stamp) || Date.now()-fs.statSync(stamp).mtimeMs>=interval)
}

export function update(target='--all',mode='manual') {
  if (target!=='--all' && !names.includes(target)) throw Error('Choose '+names.join(', ')+' or --all')
  const automatic=mode==='background' || mode==='launch'
  if (automatic && !due(target==='--all'?undefined:target)) return
  const notice=target==='--all'?join(root,'.notice'):join(root,target,'.notice')
  const stamp=automatic && target!=='--all'?join(root,target,'.last-check'):join(root,'.last-check')
  if (automatic) fs.writeFileSync(stamp,'')
  const io=process.env.TFORGE_QUIET==='1'?['ignore','ignore','inherit']:'inherit'
  const refresh=spawnSync('bash',[join(here,'core/updater/refresh.sh'),here,mode],{stdio:io})
  if (automatic && refresh.status===3) return
  if (refresh.status!==0 && target==='freebuff' && process.env.TFORGE_FORCE_REPAIR==='1') {
    console.error('Patch refresh unavailable. Repairing Freebuff from the local checkout.')
    const repair=spawnSync(process.execPath,[join(here,'core/updater/apply.mjs'),target,'repair'],{stdio:io})
    if (repair.status!==0) throw Error('Freebuff repair failed')
    return
  }
  const ok=refresh.status===0 && spawnSync(process.execPath,
    [join(here,'core/updater/apply.mjs'),target,mode],{stdio:io}).status===0
  if (!ok) {
    if (mode==='background') fs.writeFileSync(notice,'Automatic update failed. Run tforge update for details.\n')
    throw Error('Update incomplete. Fix the error above and retry tforge update.')
  }
  if (!automatic && target==='--all') {
    fs.writeFileSync(stamp,'')
    fs.rmSync(notice,{force:true})
  }
}
