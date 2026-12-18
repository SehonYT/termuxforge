import fs from 'node:fs'
import {join,run,here,registry,mkdir} from '../../core/config.mjs'
import {extract} from '../../core/installer/download.mjs'

function replaceOnce(text, from, to) {
  if (text.split(from).length!==2) throw Error('Freebuff launcher format changed')
  return text.replace(from,()=>to)
}

export function installLauncher(stage) {
  const dir=join(stage,'launcher')
  mkdir(dir)
  extract('launcher',dir)
  for (const f of ['package.json','package-lock.json'])
    fs.copyFileSync(join(here,'packages/freebuff',f),join(dir,f))
  run('npm',['ci','--silent','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],{cwd:dir})
  const pkg=join(dir,'package')
  const info=JSON.parse(fs.readFileSync(join(pkg,'package.json')))
  if (info.version!==registry.freebuff.version || info.binaryChecksums['linux-arm64']!==registry.freebuff.hash)
    throw Error('Freebuff launcher and binary do not match')
  const index=join(pkg,'index.js')
  const config="  configDir: path.resolve(__dirname, '../..'),\n  packageName: 'freebuff',"
  fs.writeFileSync(index,replaceOnce(fs.readFileSync(index,'utf8'),"  packageName: 'freebuff',",config))
  const src=join(pkg,'launcher.js')
  let code=fs.readFileSync(src,'utf8')
  // Keep the upstream replacement transaction. A hook failure throws before
  // commit so the launcher's own rollback restores all replaced files.
  const commit='      commitReplacements(replacements)\n      installed = true'
  code=replaceOnce(code,commit,[
    "      execFileSync(process.execPath, [process.env.TFORGE_FB_HOOK, CONFIG.binaryPath, version, targetKey],",
    "        {stdio:'inherit', timeout:180000})",commit
  ].join('\n'))
  // The manager owns release selection. Avoid staging untested builds.
  code=replaceOnce(code,'      checkForUpdates(child, exitListener)','      // TermuxForge checks the catalog outside this process.')
  fs.writeFileSync(src,code)
  fs.writeFileSync(join(stage,'freebuff-metadata.json'),JSON.stringify({version:info.version,target:'linux-arm64'}))
}
