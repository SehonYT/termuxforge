import path from 'node:path'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {digest,registry} from '../../core/config.mjs'
import {patchFreebuff} from './patch.mjs'

const [file,version,target]=process.argv.slice(2)
const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(file),'manifest.json')))
if (target!=='linux-arm64' || version!==registry.freebuff.version || digest(file)!==manifest.upstream)
  throw Error('Unapproved Freebuff replacement. Run tforge update freebuff.')
patchFreebuff(file,manifest.lib)
for (const arg of ['--version','--help'])
  execFileSync(file,[arg],{stdio:'ignore',timeout:60000})
if (digest(file)!==manifest.sha256) throw Error('Freebuff replacement did not match verified build')
