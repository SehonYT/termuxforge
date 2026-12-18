import fs from 'node:fs'
import { run } from '../../core/config.mjs'

export function setLoader(file,lib) {
  fs.chmodSync(file,0o755)
  run('patchelf',['--page-size','65536','--set-interpreter',lib.loader,'--set-rpath',lib.dir,file])
}
