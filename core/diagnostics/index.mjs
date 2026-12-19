import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,digest,registry} from '../config.mjs'
import {packages} from '../../packages/index.mjs'

export function metadata(stage) {
  return JSON.parse(fs.readFileSync(join(stage,'manifest.json')))
}

export function intact(stage,name) {
  try {
    const m=metadata(stage)
    if (m.binary!==registry[name].binary || !m.files) return false
    fs.accessSync(join(stage,m.binary),fs.constants.X_OK)
    if (digest(join(stage,m.binary))!==m.sha256) return false
    if (name!=='codex') {
      fs.accessSync(m.lib.loader,fs.constants.X_OK)
      for (const item of m.lib.members) {
        const stat=fs.statSync(join(m.lib.dir,item))
        const record=m.libraries[item]
        if (stat.size!==record.size || stat.mtimeMs!==record.mtimeMs) return false
      }
    }
    for (const item of [m.binary,...packages[name].assets||[],...m.zoneAssets||[]]) {
      const f=join(stage,item)
      if (name==='codex' && !m.zoneAssets?.includes(item)) fs.accessSync(f,fs.constants.X_OK)
      const stat=fs.statSync(f)
      if (stat.size!==m.files[item].size || stat.mtimeMs!==m.files[item].mtimeMs) return false
    }
    return true
  } catch { return false }
}

export function verify(stage,name) {
  const m=metadata(stage)
  if (m.binary!==registry[name].binary) throw Error('Unexpected binary in manifest')
  const file=join(stage,m.binary)
  if (digest(file)!==m.sha256) throw Error('Installed binary changed')
  for (const [asset,record] of Object.entries(m.files||{}))
    if (asset!==m.binary && digest(join(stage,asset))!==record.sha256) throw Error('Changed component: '+asset)
  for (const [item,record] of Object.entries(m.libraries||{}))
    if (digest(join(m.lib.dir,item))!==record.sha256) throw Error('Changed library: '+item)
  const pkg=packages[name]
  pkg.verifyHelpers?.(stage,m.version)
  const [exe,...prefix]=m.files && pkg.command ? pkg.command(stage) : [file]
  const env={...process.env,...pkg.environment?.()}
  for (const args of [['--version'],['--help'],...pkg.checks]) {
    const result=spawnSync(exe,[...prefix,...args],{env,timeout:60000,encoding:'utf8',maxBuffer:4*1024*1024})
    if (result.status!==0) {
      const failure=Error(name+' '+args.join(' ')+' failed: '+(result.signal||result.error||result.status),{cause:result.error})
      throw Object.assign(failure,{status:result.status,signal:result.signal,stderr:result.stderr})
    }
    if (args[0]==='--version') {
      const line=result.stdout.trim().split('\n')[0]
      if (line.match(/\b[v]?(\d+\.\d+\.\d+)\b/)?.[1]!==m.version)
        throw Error('Expected '+name+' '+m.version+', received '+line)
      console.log(line)
    }
  }
}
