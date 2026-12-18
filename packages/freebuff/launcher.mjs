import fs from 'node:fs'
import {join,run,here,mkdir} from '../../core/config.mjs'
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
  run('npm',['ci','--silent','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],{cwd:dir})
  const pkg=join(dir,'package')
  const info=JSON.parse(fs.readFileSync(join(pkg,'package.json')))
  if (info.version!==release.version || info.binaryChecksums['linux-arm64']!==release.hash)
    throw Error('Freebuff launcher and binary do not match')
  const index=join(pkg,'index.js')
  const config="  configDir: path.resolve(__dirname, '../..'),\n  packageName: 'freebuff',"
  fs.writeFileSync(index,replaceOnce(fs.readFileSync(index,'utf8'),"  packageName: 'freebuff',",config))
  const src=join(pkg,'launcher.js')
  let code=fs.readFileSync(src,'utf8')
  // Direct execution preserves process.execPath for the command broker.
  // Keep the standalone launcher's explicit loader override for older devices.
  code=replaceOnce(code,'child = spawn(CONFIG.binaryPath, process.argv.slice(2), {',[
    'const loader = process.env.FREEBUFF_LOADER_PATH',
    '      const libs = process.env.FREEBUFF_LIB_DIR',
    '      for (const key of Object.keys(process.env)) if (key.startsWith("LD_")) delete process.env[key]',
    '      const prefix = loader ? [...(libs ? ["--library-path", libs] : []), CONFIG.binaryPath] : []',
    '      child = spawn(loader || CONFIG.binaryPath, [...prefix, ...process.argv.slice(2)], {',
  ].join('\n'))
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
