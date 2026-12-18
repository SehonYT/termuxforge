import { patchAccess } from './antigravity.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
import { patchBuffer } from './patch-syscalls.mjs'
import { patchTimezone, writeZone } from './timezone.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const registry = JSON.parse(fs.readFileSync(path.join(here, 'registry.json')))
const names = Object.keys(registry).filter(n => registry[n].binary)
const root = path.resolve(process.env.TFORGE_HOME || path.join(os.homedir(), '.local/share/termuxforge'))
const join = path.join
const cache = join(root, 'cache')
const run = (prog, args, options = {}) => execFileSync(prog, args, {stdio:'inherit', ...options})
const read = (prog, args) => execFileSync(prog, args, {encoding:'utf8'}).trim()
const digest = (file, length=64) => read(length === 128 ? 'sha512sum' : 'sha256sum', [file]).split(' ')[0]
const mkdir = dir => fs.mkdirSync(dir, {recursive:true, mode:0o700})
const remove = dir => fs.rmSync(dir, {recursive:true, force:true})

export function archKind(arch) {
  if (['aarch64','arm64'].includes(arch)) return 'ARM64'
  if (/^arm(v[78]l?)?$/.test(arch)) return 'ARM32 shell'
  throw Error('Only ARM Android is supported by this catalog')
}

function archive(name) {
  const {hash,url} = registry[name]
  const file = join(cache, name + '-' + hash.slice(0,16) + '.tgz')
  mkdir(cache)
  if (fs.existsSync(file) && digest(file,hash.length) === hash) return file
  const tmp = file + '.part'
  try {
    run('curl',['-fL','--proto','=https','--proto-redir','=https','--retry','3',
      '--connect-timeout','20','--max-time','1800','-o',tmp,url])
    if (digest(tmp,hash.length) !== hash) throw Error(name + ' checksum mismatch')
    fs.renameSync(tmp,file)
  } finally { remove(tmp) }
  return file
}

function extract(name, dir) {
  run('tar',['--no-same-owner','-xzf',archive(name),'-C',dir])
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

function runtime() {
  const dir = join(root,'runtime-' + registry.runtime.hash.slice(0,16))
  const loader = join(dir,'ld-linux-aarch64.so.1')
  const stage = fs.mkdtempSync(join(root,'runtime-stage-'))
  try {
    extract('runtime',stage)
    if (!probe(join(stage,'ld-linux-aarch64.so.1')))
      throw Error('Cannot run ARM64. Check kernel support and Android execution permissions.')
    const deb = join(stage,'debian')
    run('dpkg-deb',['-x',archive('libc'),deb])
    fs.copyFileSync(join(deb,'lib/aarch64-linux-gnu/librt-2.31.so'),join(stage,'librt.so.1'))
    remove(deb)
    mkdir(dir)
    for (const entry of fs.readdirSync(stage)) {
      const target = join(dir,entry)
      if (!fs.existsSync(target) || digest(target)!==digest(join(stage,entry)))
        fs.renameSync(join(stage,entry),target)
    }
  } finally { remove(stage) }
  if (!probe(loader)) throw Error('ARM64 execution failed. Check app permissions and kernel support. ARM32-only kernels cannot run these packages.')
  return {dir,loader}
}

function patch(file, codex=false, zoneReady=false) {
  const buf = fs.readFileSync(file)
  const sites = patchBuffer(buf,{dynamic:codex})
  if (zoneReady && path.basename(file)==='codex') patchTimezone(buf)
  console.log(path.basename(file), sites.length, 'compatibility changes')
  fs.writeFileSync(file,buf)
  fs.chmodSync(file,0o755)
}

function prepare(name, stage, lib) {
  extract(name,stage)
  const file = join(stage,registry[name].binary)
  if (name==='codex') {
    fs.copyFileSync(read('sh',['-c','command -v rg']),join(stage,'codex-path/rg'))
    fs.chmodSync(join(stage,'codex-path/rg'),0o755)
    const zone = spawnSync('getprop',['persist.sys.timezone'],{encoding:'utf8'}).stdout?.trim()
    const zoneReady = writeZone(stage,zone || 'Etc/UTC')
    if (!zoneReady) console.warn('No local timezone data available')
    for (const bin of ['codex','codex-code-mode-host','codex-exec-server']) patch(join(stage,'bin',bin),true,zoneReady)
  } else {
    if (name==='freebuff') patch(file)
    if (name==='agy') {
      const fd = fs.openSync(file,'r+')
      try {
        const site = Buffer.alloc(28)
        const offset = 0x9d2c94c
        fs.readSync(fd,site,0,site.length,offset-12)
        patchAccess(site,12)
        if (fs.writeSync(fd,site,12,8,offset)!==8) throw Error('Short write')
      } finally { fs.closeSync(fd) }
    }
    fs.chmodSync(file,0o755)
    run('patchelf',['--page-size','65536','--set-interpreter',lib.loader,'--set-rpath',lib.dir,file])
  }
  fs.writeFileSync(join(stage,'manifest.json'), JSON.stringify({
    version:registry[name].version, binary:registry[name].binary, sha256:digest(file)
  }))
}

function verify(stage) {
  const meta = JSON.parse(fs.readFileSync(join(stage,'manifest.json')))
  const file = join(stage,meta.binary)
  if (digest(file)!==meta.sha256) throw Error('Installed binary changed. Run repair.')
  for (const arg of ['--version','--help']) {
    const result = spawnSync(file,[arg],{timeout:60000,encoding:'utf8',maxBuffer:4*1024*1024})
    if (result.status!==0 && process.env.TFORGE_DEBUG === '1') {
      spawnSync('readelf',['-lW',file],{stdio:'inherit'})
      const trace = spawnSync(file,[arg],{timeout:30000,encoding:'utf8',env:{...process.env,LD_DEBUG:'libs'}})
      console.error(trace.stderr?.slice(-2400))
    }
    if (result.status!==0) throw Error(arg + ' failed: ' + (result.signal || result.error || result.status) + ' ' + (result.stderr || '').slice(0,240))
    if (arg==='--version') console.log(result.stdout.trim().split('\n')[0])
  }
}

export function activate(base, candidate) {
  const file = join(base,'state.json')
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
  const next = {current:candidate, previous:state.current}
  fs.writeFileSync(file+'.new', JSON.stringify(next))
  fs.renameSync(file+'.new',file)
  if (state.previous && state.previous!==candidate && state.previous!==state.current && /^build-[a-zA-Z0-9]+$/.test(state.previous))
    remove(join(base,state.previous))
}

function stateFor(base) {
  const file = join(base,'state.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}
}

function manage(cmd,name) {
  if (!names.includes(name)) throw Error('Choose ' + names.join(', '))
  const base = join(root,name)
  const state = stateFor(base)
  if (cmd==='uninstall') {
    if (!state.current) throw Error(name + ': no managed installation')
    for (const id of [state.current,state.previous]) {
      if (id && /^build-[a-zA-Z0-9]+$/.test(id)) remove(join(base,id))
    }
    remove(join(base,'state.json'))
    console.log(name + ' removed. Configuration and verified downloads retained.')
    return
  }
  if (cmd==='rollback' || cmd==='doctor' || cmd==='locate') {
    const build = cmd==='rollback' ? state.previous : state.current
    if (!build) throw Error(name + ': no ' + (cmd==='rollback'?'previous':'active') + ' build')
    const stage = join(base,build)
    if (cmd==='locate') {
      const meta = JSON.parse(fs.readFileSync(join(stage,'manifest.json')))
      console.log(join(stage,meta.binary))
      return
    }
    verify(stage)
    if (cmd==='rollback') activate(base,build)
    return
  }
  archKind(read('uname',['-m']))
  if (name!=='codex') {
    const tool = read('patchelf',['--version'])
    if (!supportedPatchelf(tool)) throw Error('Update patchelf to 0.19.3 or newer with pkg upgrade patchelf')
  }
  console.log('[1/4] Checking ARM64 runtime')
  const lib = runtime()
  mkdir(base)
  const stage = fs.mkdtempSync(join(base,'build-'))
  try {
    console.log('[2/4] Verifying and patching ' + name + ' ' + registry[name].version)
    prepare(name,stage,lib)
    console.log('[3/4] Testing startup')
    verify(stage)
  } catch (error) {
    remove(stage)
    throw error
  }
  activate(base,path.basename(stage))
  console.log('[4/4] Ready. Run tforge ' + name)
}

function main([cmd='list',name]) {
  if (cmd==='list') {
    console.log('Package      Catalog      Installed')
    for (const id of names) {
      const base=join(root,id), active=stateFor(base).current
      const version = active ? JSON.parse(fs.readFileSync(join(base,active,'manifest.json'))).version : 'not installed'
      console.log(id.padEnd(12), registry[id].version.padEnd(12), version)
    }
    return
  }
  if (['--help','help','-h'].includes(cmd)) {
    console.log('tforge setup | list | doctor [package | --report]')
    console.log('tforge [run] package [args...]')
    console.log('tforge install|update|repair|rollback|uninstall package')
    console.log('tforge update --all')
    return
  }
  if (!['install','repair','update','doctor','rollback','uninstall','locate'].includes(cmd))
    throw Error('Commands: list, install, run, doctor, repair, update, rollback, uninstall')
  if (cmd==='locate') return manage(cmd,name)
  mkdir(root)
  const lock=join(root,'lock')
  try { fs.mkdirSync(lock) } catch { throw Error('Manager busy. Check for a running install before clearing the lock.') }
  try {
    if (cmd==='doctor' && !name) {
      console.log(archKind(read('uname',['-m'])), process.arch, 'Node')
      runtime()
      console.log('ARM64 execution OK')
    } else if (cmd==='update' && name==='--all') {
      for (const id of names) if (stateFor(join(root,id)).current) manage(cmd,id)
    } else manage(cmd,name)
  } finally { remove(lock) }
}

if (process.argv[1] && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)) }
  catch (e) { console.error('tforge:',e.message); process.exitCode=1 }
}
