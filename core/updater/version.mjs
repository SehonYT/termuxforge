import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {here,join,registry} from '../config.mjs'

// Include the actual recipes so a forgotten revision bump cannot hide a fix.
export function patchId(name,base=here,catalog=registry) {
  const pkg=catalog[name]
  const hash=createHash('sha256')
  const inputs=['packages/'+(name==='agy'?'antigravity':name),'shared/dns',
    'runtime/musl','core/installer/index.mjs','tforge']
  const entries=[pkg]
  if (name==='codex') inputs.push('shared/timezone')
  else {
    inputs.push('runtime/glibc','shared/elf')
    entries.push(catalog.libc)
  }
  if (name==='freebuff') entries.push(catalog.launcher,catalog.freebuffRuntime)
  hash.update(JSON.stringify(entries))
  for (const input of inputs) {
    const path=join(base,input)
    const files=fs.statSync(path).isDirectory()
      ? fs.readdirSync(path,{recursive:true}).filter(f=>!f.includes('tests/') && !f.includes('tools/') && /(?:\.(?:mjs|cjs|js|sh|json)|\/(?:agy|opencode|bash))$/.test(f)).sort().map(f=>join(input,f))
      : [input]
    for (const file of files) hash.update(file+'\0').update(fs.readFileSync(join(base,file)))
  }
  return 'p'+pkg.patchVersion+'-'+hash.digest('hex').slice(0,12)
}
