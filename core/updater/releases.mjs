import {execFileSync} from 'node:child_process'
import {resolveCodex,codexFile} from '../../packages/codex/releases.mjs'
import {fbTarget,registry} from '../config.mjs'

const sources={
  codex:'https://releases.openai.com/codex/channels/latest',
  freebuff:'https://registry.npmjs.org/freebuff/latest',
  opencode:'https://registry.npmjs.org/@opencode%2fcli-linux-arm64/latest',
  agy:'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/linux_arm64.json'
}
const stable=/^\d{1,8}\.\d{1,8}\.\d{1,8}$/
export function compare(a,b) {
  if (!stable.test(a) || !stable.test(b)) throw Error('Invalid stable version')
  const x=a.split('.'),y=b.split('.')
  return x[0]-y[0] || x[1]-y[1] || x[2]-y[2]
}
function artifact(version,url,hash,size) {
  if (!stable.test(version) || typeof hash!=='string' || hash.length!==size || !/^[a-f0-9]+$/.test(hash))
    throw Error('Missing or invalid upstream checksum')
  return {version,url,hash}
}
function npm(data,name,version) {
  const url='https://registry.npmjs.org/'+name+'/-/'+name.split('/').pop()+'-'+version+'.tgz'
  const sri=data.dist?.integrity
  if (data.name!==name || data.dist.tarball!==url || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(sri))
    throw Error('Unexpected npm release')
  return artifact(version,url,Buffer.from(sri.slice(7),'base64').toString('hex'),128)
}

export function parseRelease(name,data) {
  const version=name==='codex'?data.tag_name?.replace(/^rust-v/,''):data.version
  if (!stable.test(version)) throw Error('Invalid upstream version')
  if (name==='codex') {
    const file=codexFile
    const asset=data.assets.find(a=>a.name===file)
    const url='https://releases.openai.com/codex/releases/'+version+'/'+file
    if (asset?.browser_download_url!==url || !asset.digest?.startsWith('sha256:')) throw Error('Missing Codex release')
    return artifact(version,url,asset.digest.slice(7),64)
  }
  if (name==='opencode') return npm(data,'@opencode/cli-linux-arm64',version)
  if (name==='freebuff') {
    const url='https://codebuff.com/api/releases/download/'+version+'/freebuff-'+fbTarget+'.tar.gz'
    return {...artifact(version,url,data.binaryChecksums?.[fbTarget],64),launcher:npm(data,name,version)}
  }
  if (name!=='agy' || !/^https:\/\/storage\.googleapis\.com\/antigravity-public\/antigravity-cli\/[0-9.]+-\d+\/linux-arm\/cli_linux_arm64\.tar\.gz$/.test(data.url) ||
      !data.url.includes('/'+version+'-')) throw Error('Unexpected Antigravity release')
  return artifact(version,data.url,data.sha512,128)
}

export function latest(name) {
  if (name==='codex') return resolveCodex(process.env.CODEX_RELEASE)
  const data=JSON.parse(execFileSync('curl',['-fsSL','--max-time','15','--proto','=https','--proto-redir','=https',sources[name]],
    {encoding:'utf8',maxBuffer:6000000,stdio:['ignore','pipe','pipe']}))
  return parseRelease(name,data)
}

// A failed lookup or a lagging mirror must never downgrade an active build.
export function selectRelease(name,installed,candidate) {
  const pin=registry[name]
  let chosen={version:pin.version,url:pin.url,hash:pin.hash}
  if (name==='freebuff') chosen.launcher=registry.launcher
  for (const release of [installed,candidate]) {
    if (!release) continue
    const order=compare(release.version,chosen.version)
    if (order===0 && (release.hash!==chosen.hash || release.launcher?.hash!==chosen.launcher?.hash))
      throw Error('Release checksum changed for '+release.version+'. Keeping the installed build.')
    if (order>0) chosen=release
  }
  return chosen
}
