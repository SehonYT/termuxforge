import fs from 'node:fs'
import os from 'node:os'
import {here,join} from '../config.mjs'

const launcher=join(here,'tforge')
function owned(file) {
  try { return fs.lstatSync(file).isSymbolicLink() && fs.readlinkSync(file)===launcher }
  catch { return false }
}
function exists(file) {
  return Boolean(fs.lstatSync(file,{throwIfNoEntry:false}))
}
function destination(name) {
  const dirs=(process.env.PATH||'').split(':').filter(Boolean)
  const allowed=[join(os.homedir(),'.local/bin')]
  if (process.env.PREFIX) allowed.push(join(process.env.PREFIX,'bin'))
  const dir=dirs.find(d=>allowed.includes(d) && owned(join(d,'tforge')))
  if (!dir) return {}
  const file=join(dir,name)
  const conflict=dirs.map(d=>join(d,name)).find(f=>{
    try { fs.accessSync(f,fs.constants.X_OK); return fs.statSync(f).isFile() }
    catch { return false }
  })
  return {file,conflict,backup:join(dir,'.tforge-backup-'+name)}
}

export function linkCommand(name,replace=false) {
  const {file,conflict,backup}=destination(name)
  if (!file) return false
  if (owned(file)) return !conflict || conflict===file
  if ((conflict && conflict!==file) || (exists(file) && !replace)) {
    console.error('  • Existing '+name+' command preserved.'+
      (conflict && conflict!==file?' Check PATH precedence.':' To switch, run tforge link '+name+' --replace'))
    return false
  }
  if (exists(backup)) throw Error('Previous command backup exists. Check '+backup)
  const save=exists(file)
  if (save) {
    const stat=fs.lstatSync(file)
    if (!stat.isFile() && !stat.isSymbolicLink()) throw Error('Unexpected command type')
    fs.renameSync(file,backup)
  }
  try { fs.symlinkSync(launcher,file) }
  catch (err) {
    if (save && !exists(file)) fs.renameSync(backup,file)
    throw err
  }
  return true
}

export function unlinkCommand(name) {
  const {file,backup}=destination(name)
  if (!file || !owned(file)) return
  if (exists(backup)) fs.renameSync(backup,file)
  else fs.unlinkSync(file)
}
