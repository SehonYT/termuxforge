import fs from 'node:fs'
import {patchAccess} from './patch.mjs'
import {setLoader} from '../../shared/elf/index.mjs'

export const checks = [['changelog']]
export function prepare({file,lib}) {
  const fd=fs.openSync(file,'r+')
  try {
    const site=Buffer.alloc(28)
    const offset=0x9d2c94c
    fs.readSync(fd,site,0,site.length,offset-12)
    patchAccess(site,12)
    if (fs.writeSync(fd,site,12,8,offset)!==8) throw Error('Short write')
  } finally { fs.closeSync(fd) }
  setLoader(file,lib)
}
