import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,root,mkdir,registry,names} from '../config.mjs'

const sources={
  codex:['https://releases.openai.com/codex/channels/latest',d=>d.tag_name?.replace(/^rust-v/,'')],
  freebuff:['https://registry.npmjs.org/freebuff/latest',d=>d.version],
  opencode:['https://registry.npmjs.org/@opencode%2fcli-linux-arm64/latest',d=>d.version],
  agy:['https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/linux_arm64.json',d=>d.version]
}
function fetchJson(url) {
  return JSON.parse(execFileSync('curl',['-fsSL','--max-time','15','--proto','=https',url],
    {encoding:'utf8',maxBuffer:6000000,stdio:['ignore','pipe','pipe']}))
}
export function check(name) {
  if (name && !names.includes(name)) throw Error('Unknown package')
  for (const id of name?[name]:names) {
    const [url,version]=sources[id]
    let latest
    try { latest=version(fetchJson(url)) } catch {}
    const valid=/^\d+\.\d+\.\d+$/.test(latest)
    console.log('  '+id.padEnd(11)+'catalog '+registry[id].version+'   upstream '+(valid?latest:'unavailable'))
    if (!valid) process.exitCode=1
  }
}

// Only compare catalog versions in the background. Never execute a remote script
// or switch to an upstream version without a reviewed compatibility recipe.
export function background() {
  mkdir(root)
  const stamp=join(root,'.last-check')
  const interval=Number(process.env.TFORGE_UPDATE_INTERVAL??21600)*1000
  if (!Number.isFinite(interval) || interval<0) return
  if (fs.existsSync(stamp) && Date.now()-fs.statSync(stamp).mtimeMs<interval) return
  fs.writeFileSync(stamp,'')
  const latest=fetchJson('https://raw.githubusercontent.com/SehonYT/termuxforge/main/registry.json')
  const changes=names.filter(id=>latest[id]?.hash && latest[id].hash!==registry[id].hash && fs.existsSync(join(root,id,'state.json')))
  if (changes.length) fs.writeFileSync(join(root,'.notice'),'Catalog update available for '+changes.join(', ')+'. Run tforge update --all.\n')
}
