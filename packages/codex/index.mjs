import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { codexTarget,join,read,digest } from '../../core/config.mjs'
import {patchReleaseDir,verifyReleaseDir} from './native/install-release.mjs'
import { writeZone } from '../../shared/timezone/android.mjs'

export const checks = [['features','list']]
export const assets = ['bin/codex-code-mode-host','bin/codex-exec-server','codex-path/rg']

export function prepare({stage}) {
  const rg=join(stage,'codex-path/rg')
  fs.rmSync(rg,{force:true})
  fs.copyFileSync(read('sh',['-c','command -v rg']),rg)
  fs.chmodSync(rg,0o755)
  const zone=spawnSync('getprop',['persist.sys.timezone'],{encoding:'utf8'}).stdout?.trim()
  const ready=zone && writeZone(stage,zone)
  patchReleaseDir(stage,codexTarget)
  return {zoneAssets:ready ? ['zone','zoneinfo/'+zone] : []}
}

export function refreshRg(stage,manifest) {
  const src=read('sh',['-c','command -v rg'])
  const item='codex-path/rg'
  const dest=join(stage,item)
  const hash=digest(src)
  if (manifest.files?.[item]?.sha256===hash && !fs.lstatSync(dest,{throwIfNoEntry:false})?.isSymbolicLink()
      && fs.existsSync(dest) && digest(dest)===hash && (fs.statSync(dest).mode&0o111)) return
  if (!manifest.files) return
  const tmp=dest+'.new-'+process.pid
  fs.mkdirSync(join(stage,'codex-path'),{recursive:true})
  fs.copyFileSync(src,tmp,fs.constants.COPYFILE_EXCL)
  fs.chmodSync(tmp,0o755)
  fs.renameSync(tmp,dest)
  const {size,mtimeMs}=fs.statSync(dest)
  manifest.files[item]={size,mtimeMs,sha256:hash}
  const file=join(stage,'manifest.json')
  fs.writeFileSync(file+'.new',JSON.stringify(manifest))
  fs.renameSync(file+'.new',file)
}

export function verifyHelpers(stage,version) {
  verifyReleaseDir(stage,version)
}
