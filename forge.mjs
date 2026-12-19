import {logs,report} from './core/diagnostics/trace.mjs'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseArgs} from './packages/codex/native/install-release.mjs'
import {latest} from './core/updater/releases.mjs'
import {codexTarget,x64,root,registry,names,mkdir,join,remove,read} from './core/config.mjs'
import {linkCommand,unlinkCommand} from './core/installer/commands.mjs'
import {install} from './core/installer/index.mjs'
import {heading,row} from './core/installer/ui.mjs'
import {archKind,probe,supportedPatchelf} from './core/architecture/index.mjs'
import {metadata,verify,intact} from './core/diagnostics/index.mjs'
import {activate,stateFor} from './core/recovery/state.mjs'
import {refreshRg} from './packages/codex/index.mjs'
import {current,recover} from './core/recovery/index.mjs'
import {patchId} from './core/updater/version.mjs'
import {check,due,update} from './core/updater/index.mjs'
import {runtime} from './runtime/glibc/index.mjs'

export {activate,archKind,probe,supportedPatchelf}

function manage(cmd,name,option) {
  if (!names.includes(name)) throw Error('Choose ' + names.join(', '))
  const base = join(root,name)
  const state = stateFor(base)
  if (cmd==='link') {
    current(base,name)
    if (!linkCommand(name,option==='--replace')) throw Error('Check the tforge installation and PATH')
    console.log('  ✓ Ready   '+name)
    return
  }
  if (cmd==='uninstall') {
    if (!state.current) throw Error(name + ': no managed installation')
    unlinkCommand(name)
    remove(join(base,'.last-check'))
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
    verify(stage,name)
    if (cmd==='rollback') {
      let hold=patchId(name)
      try {
        const old=metadata(current(base,name))
        if (old.version) hold=(old.patchId||hold)+'@'+old.version
      } catch {}
      activate(base,build,hold)
    }
    return
  }
  if (cmd==='recover-start') return recover(base,name,install,option)
  if (cmd==='ensure') {
    const stage=current(base,name)
    if (!intact(stage,name)) return recover(base,name,install)
    const m=metadata(stage)
    if (needsRepatch(base,name,m)) {
      console.error('  ↻ '+name+' patch update available. Rebuilding installed release…')
      try { install(base,name,m.release) }
      catch (err) { report(err,'rebuild',name); console.error('Keeping working installation.') }
    }
    return
  }
  install(base,name,name==='codex' && process.env.CODEX_RELEASE && process.env.CODEX_RELEASE!=='latest'?latest(name):undefined)
}

function needsRepatch(base,name,m) {
  if (!m.patchId || !m.release || process.env.TFORGE_AUTO_UPDATE==='0' ||
      process.env[name.toUpperCase()+'_AUTO_UPDATE']==='0' || stateFor(base).hold) return false
  return m.patchId!==patchId(name)
}

function main([cmd='list',name,...args]) {
  if (cmd==='logs') return logs(name)
  const [option]=args
  if (cmd==='revision') {
    if (!names.includes(name)) throw Error('Unknown package')
    if (metadata(current(join(root,name),name)).patchId!==patchId(name)) process.exitCode=1
    return
  }
  if (['install','repair','update'].includes(cmd) && names.includes(name)) {
    const opts=parseArgs(['node','tforge',...args])
    for (let i=0;i<args.length;i++) {
      if (['--quiet','--check','--repair'].includes(args[i])) continue
      if (name==='codex' && ['--release','--target'].includes(args[i]) && args[i+1] && !args[i+1].startsWith('-')) { i++; continue }
      throw Error('Unsupported or incomplete option '+args[i])
    }
    if (name==='codex') {
      if (opts.target!==codexTarget) throw Error('This environment requires '+codexTarget)
      process.env.CODEX_RELEASE=opts.release
    }
    if (opts.check) {
      const release=latest(name)
      let installed,patchOk=false
      try {
        const stage=current(join(root,name),name)
        const m=metadata(stage)
        installed=m.version
        patchOk=m.patchId===patchId(name) && intact(stage,name)
      } catch {}
      console.log(JSON.stringify({installed:installed||null,latest:release.version,source:new URL(release.url).hostname,
        upToDate:installed===release.version && patchOk,patchOk}))
      return
    }
    if (opts.quiet) { process.env.TFORGE_QUIET='1'; console.log=()=>{} }
    if (opts.repair && cmd==='update') process.env.TFORGE_FORCE_REPAIR='1'
    else if (opts.repair) cmd='repair'
    if (cmd==='repair' && name==='freebuff') {
      process.env.FREEBUFF_REPATCH='1'
      process.env.FREEBUFF_REPAIR='1'
    }
  }
  if (cmd==='launch-check') {
    if (!names.includes(name)) throw Error('Unknown package')
    if (!stateFor(join(root,name)).current || !due(name)) return
  }
  if (cmd==='background' && (!due(name) || (name && (!names.includes(name) || !stateFor(join(root,name)).current)))) return
  if (cmd==='check') return check(name)
  if (cmd==='ensure') {
    if (!names.includes(name)) throw Error('Unknown package')
    const stage=current(join(root,name),name)
    if (name==='codex') {
      try { refreshRg(stage,metadata(stage)) } catch {}
    }
    if (intact(stage,name)) {
      if (!needsRepatch(join(root,name),name,metadata(stage))) return
      // An in-progress background updater owns the rebuild.
      if (fs.existsSync(join(root,'lock'))) return
    }
  }
  if (cmd==='list') {
    heading('Packages')
    console.log('  Package    Catalog   Status')
    for (const id of names) {
      const base=join(root,id), active=stateFor(base).current
      let version
      if (active) {
        try {
          const m=JSON.parse(fs.readFileSync(join(base,active,'manifest.json')))
          version=m.version+' '+(m.patchId===patchId(id)?'p'+registry[id].patchVersion:'update available')
        }
        catch { version='repair needed' }
      }
      row(id,registry[id].version,version)
    }
    return
  }
  if (['--help','help','-h'].includes(cmd)) {
    console.log('tforge link package [--replace]')
    console.log('tforge logs [--report | --all | --clear]')
    console.log('tforge setup | list | doctor [package | --report]')
    console.log('tforge [run] package [args...]')
    console.log('tforge install|update|repair|rollback|uninstall package')
    console.log('tforge check [package] | update [package | --all]')
    return
  }
  if (!['recover-start','launch-check','link','background','ensure','install','repair','update','doctor','rollback','uninstall','locate'].includes(cmd))
    throw Error('Commands: list, install, run, doctor, repair, update, rollback, uninstall')
  if (cmd==='locate') return manage(cmd,name)
  mkdir(root)
  const lock=join(root,'lock')
  try { fs.mkdirSync(lock) } catch {
    let stale=false
    try { process.kill(Number(fs.readFileSync(join(lock,'pid'),'utf8')),0) }
    catch (err) { stale=err.code==='ESRCH' }
    if (!stale) throw Error('Manager busy. Check for a running install before clearing the lock.')
    remove(lock)
    fs.mkdirSync(lock)
  }
  fs.writeFileSync(join(lock,'pid'),String(process.pid))
  try {
    if (cmd==='doctor' && !name) {
      console.log('Termux environment · '+archKind(process.arch)+' · uname '+read('uname',['-m']))
      runtime()
      console.log('Execution test passed · '+(x64?'x86-64':'AArch64')+' binaries can run')
    } else if (cmd==='launch-check') {
      update(name,'launch')
    } else if (cmd==='update' || cmd==='background') {
      update(name || '--all',cmd)
    } else manage(cmd,name,option)
  } finally { remove(lock) }
}

if (process.argv[1] && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)) }
  catch (e) {
    const [cmd,name]=process.argv.slice(2)
    const phase=['install','update','repair','rollback','doctor','ensure','link','launch-check','background','recover-start','uninstall'].includes(cmd)?cmd:'command'
    if (e.reported || cmd==='logs') console.error('tforge:',e.message)
    else report(e,phase,name)
    process.exitCode=1
  }
}
