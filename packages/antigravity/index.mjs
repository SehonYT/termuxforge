import fs from 'node:fs'
import {patchAccess,locateAccess} from './patch.mjs'
import {setLoader} from '../../shared/elf/index.mjs'

export const checks = [['changelog']]
export function prepare({file,lib}) {
  const fd=fs.openSync(file,'r+')
  try {
    const site=Buffer.alloc(28)
    // A vendor rebuild can move the call without changing the instructions.
    const offset=locateAccess(fs.readFileSync(file))
    fs.readSync(fd,site,0,site.length,offset-12)
    patchAccess(site,12)
    if (fs.writeSync(fd,site,12,8,offset)!==8) throw Error('Short write')
  } finally { fs.closeSync(fd) }
  setLoader(file,lib)
}
