import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const here = fileURLToPath(new URL('../', import.meta.url))
const registry = JSON.parse(fs.readFileSync(path.join(here, 'registry.json')))
const names = Object.keys(registry).filter(n => registry[n].binary)
const root = path.resolve(process.env.TFORGE_HOME || path.join(os.homedir(), '.local/share/termuxforge'))
const join = path.join
const cache = join(root, 'cache')
const run = (prog, args, options = {}) => execFileSync(prog, args, {stdio:'inherit', ...options})
const read = (prog, args) => execFileSync(prog, args, {encoding:'utf8'}).trim()
const digest = (file, length=64) => read(length === 128 ? 'sha512sum' : 'sha256sum', [file]).split(' ')[0]
const mkdir = dir => fs.mkdirSync(dir, {recursive:true, mode:0o700})
const remove = dir => fs.rmSync(dir, {recursive:true, force:true})


export {here,registry,names,root,join,cache,run,read,digest,mkdir,remove}
