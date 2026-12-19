import {alternate} from '../../packages/codex/releases.mjs'
import fs from 'node:fs'
import {join,cache,mkdir,remove,registry,run,digest} from '../config.mjs'

export function archive(name,release=registry[name]) {
  const {hash,url} = release
  const file = join(cache, name + '-' + hash.slice(0,16) + '.tgz')
  mkdir(cache)
  if (fs.existsSync(file) && digest(file,hash.length) === hash) return file
  const tmp = file + '.part'
  try {
    const download=source=>run('curl',['-fL',process.stderr.isTTY?'--progress-bar':'-sS','--proto','=https','--proto-redir','=https','--retry','3',
      '--connect-timeout','20','--max-time','1800','-o',tmp,source])
    try { download(url) } catch (err) {
      if (name!=='codex' || !url.startsWith('https://releases.openai.com/')) throw err
      download(alternate(release.version))
    }
    if (digest(tmp,hash.length) !== hash) throw Error(name + ' checksum mismatch')
    fs.renameSync(tmp,file)
  } finally { remove(tmp) }
  return file
}

export function extract(name, dir, release) {
  run('tar',['--no-same-owner','-xzf',archive(name,release),'-C',dir])
}
