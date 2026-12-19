import {freebuffRuntime} from '../../packages/freebuff/runtime.mjs'
import {linkCommand} from './commands.mjs'
import {selectRelease} from '../updater/releases.mjs'
import {patchId} from '../updater/version.mjs'
import {packageTitle,step,ready} from './ui.mjs'
import fs from 'node:fs'
import {packages} from '../../packages/index.mjs'
import {x64,join,registry,read,digest,mkdir,remove} from '../config.mjs'
import {archKind,supportedPatchelf} from '../architecture/index.mjs'
import {runtime} from '../../runtime/glibc/index.mjs'
import {extract} from './download.mjs'
import {metadata,verify} from '../diagnostics/index.mjs'
import {promote} from '../recovery/backup.mjs'
import {stateFor} from '../recovery/state.mjs'

export function install(base,name,release,replacement) {
  if (x64 && !['codex','freebuff'].includes(name)) throw Error(name+' has no x86-64 recipe')
  if (!release) {
    let prior
    const {current}=stateFor(base)
    if (current && /^build-[a-zA-Z0-9]+$/.test(current)) {
      try { prior=metadata(join(base,current)).release } catch {}
    }
    release=prior || selectRelease(name)
  }
  const revision=patchId(name)
  if (name!=='codex' && !supportedPatchelf(read('patchelf',['--version'])))
    throw Error('Update patchelf to 0.19.3 or newer with pkg upgrade patchelf')
  packageTitle(name,release.version)
  step(1,'Check runtime · '+archKind(process.arch))
  // Check the actual loader before downloading large packages. A running
  // arm64 Node already proves the target for the static Codex build.
  const needsLib=name!=='codex'
  const tested=name==='freebuff' ? freebuffRuntime() : needsLib || !['arm64','x64'].includes(process.arch) ? runtime() : undefined
  const lib=needsLib ? tested : undefined
  mkdir(base)
  const stage=fs.mkdtempSync(join(base,'build-'))
  const {binary}=registry[name]
  const {version}=release
  const pkg=packages[name]
  try {
    step(2,'Verify and patch files')
    extract(name,stage,release)
    if (replacement && digest(join(stage,binary))!==replacement)
      throw Error('Native update differs from the verified release. Keeping the current build.')
    const upstream=digest(join(stage,binary))
    const extra=pkg.prepare({stage,release,file:join(stage,binary),lib})
    const files={}
    for (const item of [binary,...pkg.assets||[],...extra?.zoneAssets||[]]) {
      const file=join(stage,item)
      const {size,mtimeMs}=fs.statSync(file)
      files[item]={size,mtimeMs,sha256:digest(file)}
    }
    const libraries={}
    for (const item of lib?.members||[]) {
      const file=join(lib.dir,item)
      const {size,mtimeMs}=fs.statSync(file)
      libraries[item]={size,mtimeMs,sha256:digest(file)}
    }
    const manifest={version,release,upstream,patchId:revision,binary,files,lib,libraries,sha256:files[binary].sha256,...extra}
    fs.writeFileSync(join(stage,'manifest.json'),JSON.stringify(manifest))
    step(3,'Test launcher and tools')
    verify(stage,name)
  } catch (error) {
    remove(stage)
    throw error
  }
  step(4,'Activate verified build')
  try { promote(base,stage.slice(base.length+1),name) } catch(err) { remove(stage); throw err }
  let linked=false
  try { linked=linkCommand(name) }
  catch (err) { console.error('  • Could not link '+name+' — '+err.message) }
  ready(linked ? name : 'tforge '+name)
}
