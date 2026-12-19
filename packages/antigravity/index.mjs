import fs from 'node:fs'
import {patchAccess,locateAccess,patchGoCalls} from './patch.mjs'
import {execRanges,patchBuffer} from '../../runtime/musl/patch-syscalls.mjs'
import {nativeRepatch,setLoader} from '../../shared/elf/index.mjs'

export const checks = [['changelog']]
export function prepare({file,lib}) {
  if (process.env.TFORGE_AGY_PATCH!=='guarded')
    return nativeRepatch('antigravity','agy',file,lib)
  const buf=fs.readFileSync(file)
  const ranges=execRanges(buf)
  const access=locateAccess(buf)
  if (!ranges.some(([start,end])=>access-12>=start && access+16<=end))
    throw Error('Antigravity access check outside executable code')
  patchAccess(buf,access)
  const calls=patchGoCalls(buf,ranges)
  const direct=patchBuffer(buf,{dynamic:false,numbers:new Set([99,283,291,424,434,435,436,437,438,439,440,441])})
  console.log('Antigravity: access fallback, '+calls.length+' Go calls, '+direct.length+' inline calls')
  fs.writeFileSync(file,buf)
  setLoader(file,lib)
}
