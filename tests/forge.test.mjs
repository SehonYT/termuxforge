import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {activate, archKind, probe, supportedPatchelf} from '../forge.mjs'
import {patchAccess} from '../packages/antigravity/patch.mjs'
import {zoneRecord} from '../shared/timezone/android.mjs'

test('ARM32 userland is a candidate, never proof of 64-bit execution', () => {
  for (const cpu of ['armv7l','armv8l','arm']) assert.equal(archKind(cpu),'ARM32 shell')
  for (const cpu of ['aarch64','arm64']) assert.equal(archKind(cpu),'ARM64')
  assert.equal(archKind('i686'),'i686')
  assert.equal(probe('/missing/loader'),false)
})

test('activation retains exactly the previous generation and rollback is reversible', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'forge-'))
  t.after(()=>fs.rmSync(dir,{recursive:true}))
  const state=()=>JSON.parse(fs.readFileSync(path.join(dir,'state.json')))
  for (const id of ['build-a','build-b','build-c']) {
    fs.mkdirSync(path.join(dir,id))
    activate(dir,id)
  }
  assert.deepEqual(state(),{current:'build-c',previous:'build-b'})
  assert.equal(fs.existsSync(path.join(dir,'build-a')),false)
  activate(dir,state().previous)
  assert.deepEqual(state(),{current:'build-b',previous:'build-c'})
  assert.ok(fs.existsSync(path.join(dir,'build-c')))
})

test('Antigravity fallback only matches the pinned call site', () => {
  const buf=Buffer.from('e45f40f9e5031faae6031faae03680d270120094420300b45f0800f1','hex')
  const bad=Buffer.from(buf)
  bad[15]^=1
  const before=Buffer.from(bad)
  assert.throws(()=>patchAccess(bad,12))
  assert.deepEqual(before,bad)
  const moved=Buffer.concat([Buffer.alloc(40),buf])
  patchAccess(moved)
  assert.equal(moved.readUInt32LE(52),0xd28004c2)
  assert.throws(()=>patchAccess(Buffer.concat([buf,buf])))
  patchAccess(buf,12)
  assert.equal(buf.readUInt32LE(12),0xd28004c2)
  assert.equal(buf.readUInt32LE(16),0xd503201f)
  assert.equal(buf.readUInt32LE(20),0xb4000342)
})

test('Android timezone index rejects traversal and truncated records', () => {
  const buf=Buffer.alloc(80)
  buf.write('tzdata')
  buf.writeUInt32BE(24,12)
  buf.writeUInt32BE(76,16)
  buf.write('Etc/UTC',24)
  buf.writeUInt32BE(4,68)
  buf.write('TZif',76)
  assert.equal(zoneRecord(buf,'Etc/UTC').toString(),'TZif')
  assert.throws(()=>zoneRecord(buf,'../secret'))
  assert.throws(()=>zoneRecord(buf.subarray(0,78),'Etc/UTC'))
})

import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

test('invalid names and failed rollback leave selected build and user files intact', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forge-users-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const base=path.join(dir,'agy')
  fs.mkdirSync(path.join(base,'build-one'),{recursive:true})
  fs.mkdirSync(path.join(base,'build-two'))
  fs.writeFileSync(path.join(base,'keep'),'unmanaged')
  activate(base,'build-one')
  activate(base,'build-two')
  const invoke=(...args)=>spawnSync(process.execPath,[
    fileURLToPath(new URL('../forge.mjs',import.meta.url)),...args
  ],{env:{...process.env,TFORGE_HOME:dir},encoding:'utf8'})
  assert.notEqual(invoke('uninstall','../agy').status,0)
  assert.notEqual(invoke('rollback','agy').status,0)
  assert.equal(JSON.parse(fs.readFileSync(path.join(base,'state.json'))).current,'build-two')
  assert.equal(invoke('uninstall','agy').status,0)
  assert.ok(!fs.existsSync(path.join(base,'build-two')))
  assert.equal(fs.readFileSync(path.join(base,'keep'),'utf8'),'unmanaged')
})

test('reject older patchelf builds that break ARM64 startup', () => {
  assert.equal(supportedPatchelf('patchelf 0.18.0'),false)
  assert.equal(supportedPatchelf('patchelf 0.19.2'),false)
  assert.equal(supportedPatchelf('patchelf 0.19.3'),true)
  assert.equal(supportedPatchelf('patchelf 0.20.0'),true)
})

import {original,replacement,patchDns} from '../packages/freebuff/patch.mjs'
import {recover} from '../core/recovery/index.mjs'

test('local Codex sessions avoid the daemon and keep all arguments',()=>{
  const launcher=fileURLToPath(new URL('../packages/codex/launch.sh',import.meta.url))
  function launch(args,flag='0') {
    const r=spawnSync('bash',['-c',
      'bin=/missing/bin/codex; source "$launcher"; printf "%s\\n" "$@"',
      'test',...args],{encoding:'utf8',env:{...process.env,launcher,CODEX_USE_DAEMON:flag}})
    assert.equal(r.status,0,r.stderr)
    return r.stdout.trimEnd().split('\n')
  }
  for (const args of [[],['resume','--last'],['fork','one two'],['--','--remote']])
    assert.deepEqual(launch(args),['--no-daemon',...args])
  for (const args of [['app-server'],['--remote=ws://localhost'],['--no-daemon','resume'],['--version']])
    assert.deepEqual(launch(args),args)
  assert.deepEqual(launch(['resume'],'1'),['resume'])
})

test('Freebuff changes exactly one known resolver and rejects malformed answers',async()=>{
  const buf=Buffer.from('a'+original+'z')
  patchDns(buf)
  assert.equal(buf.toString().slice(1,-1).trimEnd(),replacement)
  assert.throws(()=>patchDns(buf))
  assert.throws(()=>patchDns(Buffer.from(original+original)))
  const resolve=Function('Bun','let o$A; return '+replacement)({
    spawnSync:([,,host])=>({stdout:Buffer.from(host==='localhost'?'["127.0.0.1","::1"]':'')})
  })
  assert.deepEqual(await resolve('localhost'),['127.0.0.1','::1'])
  await assert.rejects(resolve('missing.invalid'))
})

test('a failed repair keeps the selection and can be retried',t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'repair-'))
  t.after(()=>fs.rmSync(base,{recursive:true}))
  activate(base,'build-broken')
  const state=()=>JSON.parse(fs.readFileSync(path.join(base,'state.json')))
  assert.throws(()=>recover(base,'codex',()=>{throw Error('offline')}),/offline/)
  assert.equal(state().current,'build-broken')
  recover(base,'codex',()=>activate(base,'build-rebuilt'))
  assert.equal(state().current,'build-rebuilt')
})

import {patchGoCalls} from '../packages/antigravity/patch.mjs'
import {nativeUpdate} from '../packages/antigravity/update.mjs'
import {createHash} from 'node:crypto'

test('Antigravity matches syscall wrappers and errno checks, ignoring lookalikes',()=>{
  for (const nr of [283,291,424,434,435,436,437,438,439,440,441]) {
    const b=Buffer.alloc(240)
    Buffer.from('fe0f1af8fd831ff8fd2300d1e08706a9e28f07a9','hex').copy(b)
    b.writeUInt32LE(0x94000000,44)
    b.writeUInt32LE(0xa90483e1,48)
    b.writeUInt32LE(0xf90023e2,52)
    for (const pos of [100,120,140,160,180]) {
      b.writeUInt32LE(0xd2800000+nr*32+(pos===120?1:0),pos)
      b.writeUInt32LE(0x98000000-(pos+4)/4+(pos===140?1:0),pos+4)
      b.writeUInt32LE(pos===160?0xb4000141:0xb4000142,pos+8)
    }
    const before=Buffer.from(b)
    assert.deepEqual(patchGoCalls(b,[[0,180]]),[{nr,pos:100}])
    assert.equal(b.readUInt32LE(104),0xd28004c2)
    assert.deepEqual(b.subarray(108),before.subarray(108))
    assert.deepEqual(patchGoCalls(b,[[0,180]]),[])
  }
})

test('isolated vendor updater handles a retry, replacement and SIGTERM without touching the active file',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vendor-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const file=path.join(dir,'active')
  const digest=s=>createHash('sha256').update(s).digest('hex')
  const script='#!'+process.execPath+'\n'+`
    const fs=require('node:fs')
    if (process.argv[2]!=='update') process.exit(2)
    if (!fs.existsSync('retry')) { fs.writeFileSync('retry',''); process.exit(1) }
    fs.writeFileSync('new','verified candidate')
    fs.renameSync('new',process.argv[1])
    process.kill(-process.pid,'SIGTERM')
  `
  fs.writeFileSync(file,script,{mode:0o700})
  const old=process.env.TFORGE_PROXY
  process.env.TFORGE_PROXY='0'
  try {
    assert.equal(await nativeUpdate(dir,file,digest(script),1),digest('verified candidate'))
    await assert.rejects(nativeUpdate(dir,file,'wrong',1),/changed/)
  } finally {
    if (old===undefined) delete process.env.TFORGE_PROXY
    else process.env.TFORGE_PROXY=old
  }
  assert.equal(fs.readFileSync(file,'utf8'),script)
  assert.deepEqual(fs.readdirSync(dir),['active'])
})

test('Codex proxy default respects settings without writing config',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'codex-settings-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  const launcher=fileURLToPath(new URL('../packages/codex/launch.sh',import.meta.url))
  const options=()=>spawnSync('bash',['-c',
    'bin=/missing/bin/codex; command_line=("$bin"); source "$launcher"; printf "%s\\n" "${command_line[@]}"'],
    {encoding:'utf8',env:{...process.env,launcher,CODEX_HOME:home,TFORGE_PROXY:'1'}}).stdout
  assert.match(options(),/features.respect_system_proxy=true/)
  const cfg=path.join(home,'config.toml')
  assert.equal(fs.existsSync(cfg),false)
  const original='[features]\nrespect_system_proxy = false\n'
  fs.writeFileSync(cfg,original)
  assert.doesNotMatch(options(),/respect_system_proxy/)
  assert.equal(fs.readFileSync(cfg,'utf8'),original)
})

import {releaseCpu} from '../core/architecture/index.mjs'
test('native ARM64 and mixed ARM Termux select the same release family', () => {
  for (const arch of ['arm64','aarch64','arm','armv8l']) assert.equal(releaseCpu(arch),'arm64')
  for (const arch of ['x86_64','x64']) assert.equal(releaseCpu(arch),'x64')
  assert.throws(()=>releaseCpu('riscv64'),/No native/)
})

test('a vendor replacement is checked against its archive even after a failed launch',t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'swap-'))
  t.after(()=>fs.rmSync(base,{recursive:true}))
  const stage=path.join(base,'build-test')
  fs.mkdirSync(stage)
  activate(base,'build-test')
  const file=path.join(stage,'antigravity')
  fs.writeFileSync(file,'vendor bytes')
  const upstream=createHash('sha256').update('vendor bytes').digest('hex')
  const release={version:'1.6.0'}
  fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify({upstream,release}))
  const calls=[]
  for (const failed of [undefined,file]) recover(base,'agy',(...args)=>calls.push(args),failed)
  assert.deepEqual(calls,[[base,'agy',release,upstream],[base,'agy',release,upstream]])
})
