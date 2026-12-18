import {spawnSync} from 'node:child_process'
export function archKind(arch) {
  if (['aarch64','arm64'].includes(arch)) return 'ARM64'
  if (/^arm(v[78]l?)?$/.test(arch)) return 'ARM32 shell'
  throw Error('Only ARM Android is supported by this catalog')
}

export function supportedPatchelf(version) {
  const match = version.match(/(\d+)\.(\d+)\.(\d+)/)
  if (!match) return false
  const [,major,minor,patch] = match.map(Number)
  return major>0 || minor>19 || (minor===19 && patch>=3)
}

export function probe(loader) {
  // glibc 2.31 prints its usage with status 127 when given no executable.
  const p = spawnSync(loader,['--list'],{encoding:'utf8',timeout:10000})
  return [0,127].includes(p.status) && (p.stdout + p.stderr).includes('Usage: ld.so')
}
