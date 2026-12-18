import {linkCommand} from './commands.mjs'
import {patchId} from '../updater/version.mjs'
import {packageTitle,step,ready} from './ui.mjs'
import fs from 'node:fs'
import {packages} from '../../packages/index.mjs'
import {join,registry,read,digest,mkdir,remove} from '../config.mjs'
import {archKind,supportedPatchelf} from '../architecture/index.mjs'
import {runtime} from '../../runtime/glibc/index.mjs'
import {extract} from './download.mjs'
import {verify} from '../diagnostics/index.mjs'
import {activate} from '../recovery/state.mjs'

export function install(base,name) {
  const revision=patchId(name)
  archKind(read('uname',['-m']))
  if (name!=='codex' && !supportedPatchelf(read('patchelf',['--version'])))
    throw Error('Update patchelf to 0.19.3 or newer with pkg upgrade patchelf')
  packageTitle(name,registry[name].version)
  step(1,'Check ARM64 runtime')
  const lib=name==='codex' ? undefined : runtime()
  mkdir(base)
  const stage=fs.mkdtempSync(join(base,'build-'))
  const {version,binary}=registry[name]
  const pkg=packages[name]
  try {
    step(2,'Verify and patch files')
    extract(name,stage)
    const extra=pkg.prepare({stage,file:join(stage,binary),lib})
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
    const manifest={version,patchId:revision,binary,files,lib,libraries,sha256:files[binary].sha256,...extra}
    fs.writeFileSync(join(stage,'manifest.json'),JSON.stringify(manifest))
    step(3,'Test launcher and tools')
    verify(stage,name)
  } catch (error) {
    remove(stage)
    throw error
  }
  step(4,'Activate verified build')
  activate(base,stage.slice(base.length+1))
  let linked=false
  try { linked=linkCommand(name) }
  catch (err) { console.error('  • Could not link '+name+' — '+err.message) }
  ready(linked ? name : 'tforge '+name)
}
