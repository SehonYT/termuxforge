import fs from 'node:fs'
import { archive } from '../../core/installer/download.mjs'
import { probe } from '../../core/architecture/index.mjs'
import { root, registry, here, run, join, remove, mkdir, digest } from '../../core/config.mjs'
import { patchBuffer } from '../musl/patch-syscalls.mjs'

const members = {
  'ld-linux-aarch64.so.1':'ld', 'libc.so.6':'libc', 'libpthread.so.0':'libpthread',
  'libdl.so.2':'libdl', 'libm.so.6':'libm', 'libresolv.so.2':'libresolv', 'librt.so.1':'librt'
}

// Rebuild the private runtime directly from the pinned Debian package.
// A new directory leaves the runtime used by older installations alone.
export function runtime() {
  mkdir(root)
  const dir = join(root, 'glibc-v2-' + registry.libc.hash.slice(0,16))
  const loader = join(dir,'ld-linux-aarch64.so.1')
  const stage = fs.mkdtempSync(join(root,'runtime-stage-'))
  try {
    const deb = join(stage,'debian')
    run('dpkg-deb',['-x',archive('libc'),deb])
    for (const [name,stem] of Object.entries(members)) {
      const buf = fs.readFileSync(join(deb,'lib/aarch64-linux-gnu',stem+'-2.31.so'))
      // Return ENOSYS for unsupported set_robust_list. Syscall 0 is io_setup.
      patchBuffer(buf,{dynamic:false,numbers:new Set([99])})
      fs.writeFileSync(join(stage,name),buf,{mode:0o755})
    }
    run(process.execPath,[join(here,'runtime/glibc/patch-libc-syscall.mjs'),join(stage,'libc.so.6')],{stdio:'pipe'})
    if (!probe(join(stage,'ld-linux-aarch64.so.1')))
      throw Error('The AArch64 loader did not start. Check Android execution permissions and kernel support.')
    mkdir(dir)
    for (const name of Object.keys(members)) {
      const target = join(dir,name)
      if (!fs.existsSync(target) || digest(target)!==digest(join(stage,name)))
        fs.renameSync(join(stage,name),target)
    }
    fs.chmodSync(loader,0o755)
    return {dir,loader,members:Object.keys(members)}
  } finally { remove(stage) }
}
