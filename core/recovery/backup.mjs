import fs from 'node:fs'
import {join,remove,digest} from '../config.mjs'
import {activate,stateFor} from './state.mjs'
import {verify,metadata} from '../diagnostics/index.mjs'

// Validate the backup before changing the active pointer. A failed installation
// cannot become the only rollback target, even on the first repair.
export function promote(base,candidate,name,check=verify) {
  const state=stateFor(base)
  let backup
  for (const id of [state.current,state.previous]) {
    if (!id || !/^build-[a-zA-Z0-9]+$/.test(id) || id===candidate) continue
    try { check(join(base,id),name); backup=id; break } catch {}
  }
  if (!backup) {
    const copy=fs.mkdtempSync(join(base,'build-'))
    try {
      fs.cpSync(join(base,candidate),copy,{recursive:true,verbatimSymlinks:true})
      const m=metadata(copy)
      for (const [item,record] of Object.entries(m.files)) {
        const file=join(copy,item)
        if (digest(file)!==record.sha256) throw Error('Backup checksum mismatch')
        record.mtimeMs=fs.statSync(file).mtimeMs
      }
      fs.writeFileSync(join(copy,'manifest.json'),JSON.stringify(m))
      backup=copy.slice(base.length+1)
    } catch(err) { remove(copy); throw err }
  }
  activate(base,candidate,undefined,backup)
}
