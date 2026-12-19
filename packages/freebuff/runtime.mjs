import {report} from '../../core/diagnostics/trace.mjs'
import fs from 'node:fs'
import {archive} from '../../core/installer/download.mjs'
import {probe} from '../../core/architecture/index.mjs'
import {digest,here,join,mkdir,registry,remove,root,run,x64} from '../../core/config.mjs'
import {runtime} from '../../runtime/glibc/index.mjs'

export function freebuffRuntime() {
  if (x64) return runtime()
  mkdir(root)
  const stage=fs.mkdtempSync(join(root,'freebuff-runtime-'))
  try {
    // The standalone extractor reads paths relative to its own file.
    const bundle=archive('freebuffRuntime')
    mkdir(join(stage,'runtime'))
    fs.symlinkSync(bundle,join(stage,'runtime/linux-arm64-libs.tar.gz'))
    for (const script of ['extract-libs.mjs','untar.mjs'])
      fs.copyFileSync(join(here,'packages/freebuff/native',script),join(stage,script))
    run(process.execPath,[join(stage,'extract-libs.mjs')],{stdio:'pipe'})
    const lib=join(stage,'lib')
    const loader='ld-linux-aarch64.so.1'
    probe(join(lib,loader),true)
    const dir=join(root,'freebuff-glibc-'+registry.freebuffRuntime.hash.slice(0,16))
    const members=fs.readdirSync(lib)
    mkdir(dir)
    for (const item of members) {
      const src=join(lib,item), dest=join(dir,item)
      if (!fs.existsSync(dest) || digest(src)!==digest(dest) || !(fs.statSync(dest).mode&0o100))
        fs.renameSync(src,dest)
    }
    return {dir,loader:join(dir,loader),members}
  } catch (err) {
    report(err,'runtime fallback','freebuff')
    console.error('Freebuff runtime unavailable. Trying the verified Debian runtime.')
    return runtime()
  } finally { remove(stage) }
}
