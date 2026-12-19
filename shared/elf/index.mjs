import fs from 'node:fs'
import { run } from '../../core/config.mjs'

export function setLoader(file,lib) {
  fs.chmodSync(file,0o755)
  run('patchelf',['--page-size','65536','--set-interpreter',lib.loader,'--set-rpath',lib.dir,file])
}

import {here,join} from '../../core/config.mjs'
export function nativeRepatch(pkg,wrapper,file,lib) {
  const native=join(here,'packages',pkg,'native')
  run('bash',[join(here,'shared/elf/native.sh'),native,lib.dir,file,join(native,wrapper)])
}
