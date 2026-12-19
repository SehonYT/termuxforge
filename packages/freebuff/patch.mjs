import {x64} from '../../core/config.mjs'
import fs from 'node:fs'
import {patchBuffer} from './native/patch-syscalls.mjs'
import {setLoader} from '../../shared/elf/index.mjs'

// Change only the resolver in the verified 0.2.39 bundle. Leave the
// caller's empty-answer, private-address and redirect checks intact.
export const original = 'o$A=async(J)=>{return(await v$A(J,{all:!0,verbatim:!0})).map((T)=>T.address)}'
export const replacement = 'o$A=async J=>JSON.parse(Bun.spawnSync(["node",process.env.TF_DNS,J]).stdout)'
export function patchDns(buf) {
  const at=buf.indexOf(original)
  if (at<0 || buf.indexOf(original,at+1)!==-1 || replacement.length>original.length)
    throw Error('Unexpected Freebuff DNS implementation')
  buf.write(replacement.padEnd(original.length),at,'ascii')
}
export function patchFreebuff(file,lib) {
  if (x64) return setLoader(file,lib)
  const buf=fs.readFileSync(file)
  const changes=patchBuffer(buf)
  if (changes.some(s=>s.includes('SSRF'))) throw Error('Legacy DNS override is incompatible with the managed resolver')
  patchDns(buf)
  fs.writeFileSync(file,buf)
  console.log('Freebuff: Android DNS and',changes.length,'syscall changes')
  setLoader(file,lib)
}
