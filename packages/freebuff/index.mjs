import {digest,here,join} from '../../core/config.mjs'
import {patchFreebuff} from './patch.mjs'
import {installLauncher} from './launcher.mjs'

export const assets=['launcher/package/index.js','launcher/package/launcher.js','launcher/package/http.js',
  'launcher/node_modules/tar/package.json','tree-sitter.wasm','freebuff-metadata.json']
export const checks=[]
export function prepare({stage,file,lib,release}) {
  const upstream=digest(file)
  installLauncher(stage,release)
  patchFreebuff(file,lib)
  return {upstream,lib}
}
export function command(stage) {
  return [process.execPath,join(stage,'launcher/package/index.js')]
}
export function environment() {
  return {CODEBUFF_BINARY_TARGET:'linux-arm64',FREEBUFF_BINARY_TARGET:'linux-arm64',
    CODEBUFF_NO_TERMINAL_WATCHDOG:'1',TF_DNS:join(here,'shared/dns/lookup.mjs'),
    TFORGE_FB_HOOK:join(here,'packages/freebuff/hook.mjs')}
}
