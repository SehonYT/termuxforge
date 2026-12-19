import test from 'node:test'
import assert from 'node:assert/strict'
import {compare,parseRelease,selectRelease} from '../core/updater/releases.mjs'
import {codexTarget,fbTarget,registry} from '../core/config.mjs'

test('Selected release feeds reproduce the catalog checksums',()=>{
  const {codex,agy,freebuff,opencode,launcher}=registry
  const npm=(name,entry)=>({name,version:entry.version,dist:{
    tarball:entry.url,integrity:'sha512-'+Buffer.from(entry.hash,'hex').toString('base64')}})
  const feeds={
    codex:{tag_name:'rust-v'+codex.version,assets:[{name:codex.url.split('/').pop(),
      digest:'sha256:'+codex.hash,browser_download_url:codex.url}]},
    agy:{...agy,sha512:agy.hash},
    opencode:npm('@opencode/cli-linux-arm64',opencode),
    freebuff:{...npm('freebuff',launcher),binaryChecksums:{[fbTarget]:freebuff.hash}}
  }
  for (const [name,data] of Object.entries(feeds))
    assert.deepEqual(parseRelease(name,data),selectRelease(name))
  assert.throws(()=>parseRelease('agy',{...feeds.agy,url:'https://example.invalid/other'}))
  assert.throws(()=>parseRelease('codex',{...feeds.codex,assets:[]}))
  assert.throws(()=>parseRelease('freebuff',{...feeds.freebuff,binaryChecksums:{}}))
  feeds.opencode.dist.integrity='bogus'
  assert.throws(()=>parseRelease('opencode',feeds.opencode))
})

test('software selection never downgrades and rejects changed release hashes',()=>{
  assert.ok(compare('1.10.0','1.9.99')>0)
  const pin=selectRelease('agy')
  const newer={...pin,version:'99.0.0'}
  assert.equal(selectRelease('agy',newer,pin),newer)
  assert.equal(selectRelease('agy',pin,newer),newer)
  assert.throws(()=>selectRelease('agy',pin,{...pin,hash:'0'.repeat(128)}))
})
