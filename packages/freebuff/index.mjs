import {fbTarget,digest,here,join} from '../../core/config.mjs'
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
  return {CODEBUFF_BINARY_TARGET:fbTarget,FREEBUFF_BINARY_TARGET:fbTarget,
    CODEBUFF_NO_TERMINAL_WATCHDOG:'1',TF_DNS:join(here,'shared/dns/lookup.mjs'),
    FREEBUFF_NATIVE_HOOK:join(here,'packages/freebuff/bridge.cjs')}
}
