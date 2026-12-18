import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {activate, archKind, probe, supportedPatchelf} from '../forge.mjs'
import {patchAccess} from '../antigravity.mjs'
import {zoneRecord} from '../timezone.mjs'

test('ARM32 userland is a candidate, never proof of 64-bit execution', () => {
  for (const cpu of ['armv7l','armv8l','arm']) assert.equal(archKind(cpu),'ARM32 shell')
  for (const cpu of ['aarch64','arm64']) assert.equal(archKind(cpu),'ARM64')
  assert.throws(()=>archKind('i686'))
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
