import {createHash} from 'node:crypto'
import {codexTarget} from '../../core/config.mjs'
import {resolveRelease,parseSha256Sums,curlText,normalizeVersion} from './native/install-release.mjs'

export const codexFile='codex-package-'+codexTarget+'.tar.gz'
export const alternate=version=>'https://github.com/openai/codex/releases/download/rust-v'+version+'/'+codexFile

export function resolveCodex(value) {
  const v=normalizeVersion(value)
  if (v!=='latest' && !/^\d+\.\d+\.\d+$/.test(v)) throw Error('Invalid Codex release')
  const {version,assets}=resolveRelease(v)
  if (!/^\d+\.\d+\.\d+$/.test(version) || (v!=='latest' && version!==v)) throw Error('Unexpected Codex release')
  const pkg=assets.get(codexFile)
  const sums=assets.get('codex-package_SHA256SUMS')
  if (!pkg || !sums || ![pkg.url,sums.url].every(url=>/^https:\/\/(releases\.openai\.com\/codex\/|github\.com\/openai\/codex\/)/.test(url)))
    throw Error('Missing or unexpected Codex assets')
  const text=curlText(sums.url,30)
  if (createHash('sha256').update(text).digest('hex')!==sums.digest || parseSha256Sums(text,codexFile)!==pkg.digest)
    throw Error('Codex checksum mismatch')
  return {version,url:pkg.url,hash:pkg.digest}
}
