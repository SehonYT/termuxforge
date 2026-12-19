import fs from 'node:fs'
import os from 'node:os'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {stripVTControlCharacters} from 'node:util'
import {root,join,here,names} from '../config.mjs'

const dir=join(root,'logs')
const files=()=>fs.existsSync(dir) ? fs.readdirSync(dir).filter(f=>/^\d{13}-[a-f0-9-]+\.log$/.test(f)).sort() : []
const debug=process.env.TFORGE_DEBUG==='1'

export function redact(text) {
  let s=stripVTControlCharacters(String(text)).replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'')
  for (const [value,label] of [[root,'$TFORGE_HOME'],[here,'<repo>/'],[os.homedir(),'$HOME']])
    if (value.length>1) s=s.replaceAll(value,label)
  return s.replace(/(https?:\/\/)[^\s/]+@/gi,'$1[hidden]@')
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S+/gi,'$1?[hidden]')
    .replace(/((?:authorization|cookie|password|secret|token|api[_-]?key)["']?\s*[:=]\s*)[^\n]+/gi,'$1[hidden]')
    .replace(/\b(?:Bearer\s+|gh[pousr]_|github_pat_|sk-)[\w.-]+/gi,'[hidden]')
    .replace(/[\w.+-]{1,64}@[\w.-]+\.[a-z]{2,}/gi,'[email]')
}

export function logs(action) {
  const list=files()
  if (action==='--clear') {
    for (const f of list) fs.unlinkSync(join(dir,f))
    return
  }
  if (action && !['--all','--report'].includes(action)) throw Error('Usage: tforge logs [--report | --all | --clear]')
  if (!list.length) console.log('No saved TermuxForge errors.')
  for (const f of action==='--all' ? list : list.slice(-1)) {
    const text=fs.readFileSync(join(dir,f),'utf8')
    if (action!=='--report') process.stdout.write(text)
    else {
      const [when,version,...rest]=text.split('\n')
      console.log(when,version)
      for (const line of rest) {
        const frame=line.match(/^\s+at .*<repo>\/([\w./-]+\.mjs:\d+:\d+)\)?$/)
        if (frame) console.log('  at '+frame[1])
        if (/^(?:status=\d+|signal=SIG[A-Z]+|code=E[A-Z_]+)$/.test(line)) console.log(line)
      }
    }
  }
}

export function report(err,phase,name) {
  const tool=names.includes(name)?name:'manager'
  const rev=spawnSync('git',['-C',here,'rev-parse','--short','HEAD'],{encoding:'utf8',timeout:2000}).stdout?.trim() || 'unknown'
  const lines=[new Date().toISOString()+'  '+phase+'  '+tool,
    'TermuxForge '+rev+'  Node '+process.version+'  '+process.platform+'/'+process.arch+'  kernel '+os.release()]
  for (let e=err,i=0;e && i<5;e=e.cause,i++) {
    lines.push(e.stack || String(e))
    for (const key of ['code','status','signal','stderr']) {
      if (e[key]!=null && String(e[key]).trim()) lines.push(key+'='+e[key])
    }
  }
  const body=redact(lines.join('\n'))
  const trace=(body.length>65536 ? body.slice(0,32768)+'\n… truncated …\n'+body.slice(-32768) : body)+'\n'
  let saved=false
  if (process.env.TFORGE_LOGS!=='0') {
    try {
      fs.mkdirSync(dir,{recursive:true,mode:0o700})
      fs.writeFileSync(join(dir,Date.now()+'-'+randomUUID()+'.log'),trace,{mode:0o600,flag:'wx'})
      saved=true
      for (const old of files().slice(0,-10)) fs.rmSync(join(dir,old),{force:true})
    } catch {}
  }
  if (debug || !saved) process.stderr.write(trace)
  else console.error('tforge: '+redact(err.message).slice(0,500)+'\n  View trace with tforge logs')
}
