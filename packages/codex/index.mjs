import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join,read } from '../../core/config.mjs'
import { patchBuffer } from '../../runtime/musl/patch-syscalls.mjs'
import { patchTimezone,writeZone } from '../../shared/timezone/android.mjs'

export const checks = [['features','list']]
export const assets = ['bin/codex-code-mode-host','bin/codex-exec-server','codex-path/rg']

export function prepare({stage}) {
  const rg=join(stage,'codex-path/rg')
  fs.rmSync(rg,{force:true})
  fs.copyFileSync(read('sh',['-c','command -v rg']),rg)
  fs.chmodSync(rg,0o755)
  const zone=spawnSync('getprop',['persist.sys.timezone'],{encoding:'utf8'}).stdout?.trim()
  const ready=zone && writeZone(stage,zone)
  for (const name of ['codex','codex-code-mode-host','codex-exec-server']) {
    const file=join(stage,'bin',name)
    const buf=fs.readFileSync(file)
    const sites=patchBuffer(buf)
    if (name==='codex' && ready) patchTimezone(buf)
    console.log(name,sites.length,'compatibility changes')
    fs.writeFileSync(file,buf)
    fs.chmodSync(file,0o755)
  }
  return {zoneAssets:ready ? ['zone','zoneinfo/'+zone] : []}
}
