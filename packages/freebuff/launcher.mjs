import fs from 'node:fs'
import {fbTarget,join,run,here,mkdir} from '../../core/config.mjs'
import {extract} from '../../core/installer/download.mjs'

function replaceOnce(text, from, to) {
  if (text.split(from).length!==2) throw Error('Freebuff launcher format changed')
  return text.replace(from,()=>to)
}

export function installLauncher(stage,release) {
  const dir=join(stage,'launcher')
  mkdir(dir)
  extract('launcher',dir,release.launcher)
  for (const f of ['package.json','package-lock.json'])
    fs.copyFileSync(join(here,'packages/freebuff',f),join(dir,f))
  run('npm',['ci','--loglevel=error','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],{cwd:dir})
  const pkg=join(dir,'package')
  const info=JSON.parse(fs.readFileSync(join(pkg,'package.json')))
  if (info.version!==release.version || info.binaryChecksums[fbTarget]!==release.hash)
    throw Error('Freebuff launcher and binary do not match')
  const index=join(pkg,'index.js')
  const config="  configDir: path.resolve(__dirname, '../..'),\n  packageName: 'freebuff',"
  fs.writeFileSync(index,replaceOnce(fs.readFileSync(index,'utf8'),"  packageName: 'freebuff',",config))
  const src=join(pkg,'launcher.js')
  // Give the native installer its expected npm layout inside this build.
  const prefix=join(dir,'prefix')
  const modules=join(prefix,'lib/node_modules')
  mkdir(modules)
  fs.symlinkSync('../../../package',join(modules,'freebuff'))
  run(process.execPath,[join(here,'packages/freebuff/native/fix-launcher.mjs')],
    {env:{...process.env,FREEBUFF_PREFIX:prefix}})
  let code=fs.readFileSync(src,'utf8')
  code=replaceOnce(code,'!require(nativeHookPath).applyNativePatch(CONFIG.binaryPath)',
    '!require(nativeHookPath).applyNativePatch(CONFIG.binaryPath, version, targetKey)')
  // The manager owns release selection. Avoid staging untested builds.
  code=replaceOnce(code,'      checkForUpdates(child, exitListener)','      // TermuxForge checks the catalog outside this process.')
  fs.writeFileSync(src,code)
  fs.writeFileSync(join(stage,'freebuff-metadata.json'),JSON.stringify({version:info.version,target:fbTarget}))
}
