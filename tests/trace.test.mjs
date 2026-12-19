import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {redact} from '../core/diagnostics/trace.mjs'

test('trace filters common secrets and terminal escapes',()=>{
  const filtered=redact([
    'https://user:PRIVATE@host/path?key=PRIVATE',
    'Authorization: Bearer PRIVATE',
    'API_KEY=PRIVATE',
    'person-PRIVATE@example.com',
    '\x1b[31merror\x1b[0m '+os.homedir()+'/file'
  ].join('\n'))
  assert.doesNotMatch(filtered,/PRIVATE|\x1b/)
  assert.ok(filtered.includes('error $HOME/file'))
})

test('failures save private stack traces and debug mode prints them',t=>{
  const dir=fs.mkdtempSync(join(os.tmpdir(),'trace-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  function invoke(args,opts={}) {
    return spawnSync(process.execPath,['forge.mjs',...args],{encoding:'utf8',
      env:{...process.env,TFORGE_HOME:dir,TFORGE_DEBUG:'0',TFORGE_LOGS:'1',...opts}})
  }
  const failure=invoke(['doctor','codex'])
  assert.equal(failure.status,1)
  assert.match(failure.stderr,/tforge logs/)
  const file=join(dir,'logs',fs.readdirSync(join(dir,'logs'))[0])
  assert.equal(fs.statSync(file).mode&0o777,0o600)
  const log=invoke(['logs']).stdout
  assert.match(log,/doctor  codex/)
  assert.match(log,/forge\.mjs:\d+:\d+/)
  assert.ok(!log.includes(dir))
  const summary=invoke(['logs','--report']).stdout
  assert.match(summary,/at forge\.mjs:\d+:\d+/)
  assert.doesNotMatch(summary,/Error:|<repo>|stderr=/)
  assert.equal(invoke(['logs','--clear']).status,0)
  assert.match(invoke(['doctor','agy'],{TFORGE_DEBUG:'1',TFORGE_LOGS:'0'}).stderr,/forge\.mjs:\d+/)
  assert.deepEqual(fs.readdirSync(join(dir,'logs')),[])
})

import {probe} from '../core/architecture/index.mjs'

test('loader failures preserve exit status and full diagnostic output',t=>{
  const dir=fs.mkdtempSync(join(os.tmpdir(),'probe-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const loader=join(dir,'loader')
  const shell=spawnSync('sh',['-c','command -v sh'],{encoding:'utf8'}).stdout.trim()
  fs.writeFileSync(loader,'#!'+shell+'\necho "'+'x'.repeat(500)+' Could not find a PHDR" >&2\nexit 134\n',{mode:0o700})
  assert.throws(()=>probe(loader,true),e=>e.status===134 && e.stderr.endsWith('Could not find a PHDR\n'))
})
