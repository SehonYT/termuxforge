import {releaseCpu} from './architecture/index.mjs'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const here = fileURLToPath(new URL('../', import.meta.url))
const registry = JSON.parse(fs.readFileSync(path.join(here, 'registry.json')))
export const x64=releaseCpu(process.arch)==='x64'
export const codexTarget=(x64?'x86_64':'aarch64')+'-unknown-linux-musl'
export const fbTarget=x64?'linux-x64':'linux-arm64'
if (x64) for (const [id,entry] of Object.entries(registry.x64)) Object.assign(registry[id],entry)
const names = Object.keys(registry).filter(n => registry[n].binary)
const root = path.resolve(process.env.TFORGE_HOME || path.join(os.homedir(), '.local/share/termuxforge'))
const join = path.join
const cache = join(root, 'cache')
const run = (prog, args, options = {}) => execFileSync(prog, args, {stdio:['inherit','inherit','pipe'],maxBuffer:4*1024*1024,...options})
const read = (prog, args) => execFileSync(prog, args, {encoding:'utf8'}).trim()
function digest(file,length=64) {
  const hash=createHash(length===128?'sha512':'sha256')
  const buf=Buffer.allocUnsafe(1024*1024)
  const fd=fs.openSync(file,'r')
  try {
    let count
    while ((count=fs.readSync(fd,buf,0,buf.length,null))) hash.update(buf.subarray(0,count))
    return hash.digest('hex')
  } finally { fs.closeSync(fd) }
}
const mkdir = dir => fs.mkdirSync(dir, {recursive:true, mode:0o700})
const remove = dir => fs.rmSync(dir, {recursive:true, force:true})


export {here,registry,names,root,join,cache,run,read,digest,mkdir,remove}
