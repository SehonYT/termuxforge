import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {digest,here,join,remove} from '../../core/config.mjs'

// Agy replaces its own executable and can terminate its process group.
// Run only a verified copy in an independent session. Never retry a changed
// file before it has passed the release checksum and compatibility checks.
export async function nativeUpdate(base,source,expected,delay=20000) {
  const dir=fs.mkdtempSync(join(base,'native-'))
  const file=join(dir,'antigravity')
  const env={...process.env}
  let proxy
  try {
    fs.copyFileSync(source,file)
    if (digest(file)!==expected) throw Error('Installed Antigravity changed')
    if (env.TFORGE_PROXY!=='0') {
      proxy=spawn(process.execPath,[join(here,'shared/dns/proxy.mjs')],{stdio:['ignore','pipe','inherit']})
      const port=await Promise.race([
        once(proxy.stdout,'data').then(([s])=>String(s).trim()),
        once(proxy,'exit').then(()=>null),
        sleep(10000,null,{ref:false})
      ])
      if (!port || !/^\d+$/.test(port)) throw Error('Updater DNS proxy failed')
      env.http_proxy=env.https_proxy=env.HTTP_PROXY=env.HTTPS_PROXY='http://127.0.0.1:'+port
    }
    const cert=join(env.PREFIX||'/data/data/com.termux/files/usr','etc/tls/cert.pem')
    if (fs.existsSync(cert)) env.SSL_CERT_FILE=cert
    for (let attempt=1;attempt<=3;attempt++) {
      const child=spawn(file,['update'],{env,cwd:dir,detached:true,
        timeout:300000,killSignal:'SIGKILL',stdio:['ignore','inherit','inherit']})
      const [code]=await once(child,'close')
      const stat=fs.lstatSync(file)
      if (!stat.isFile()) throw Error('Unexpected Antigravity update output')
      const result=digest(file)
      if (result!==expected) return result
      if (code===0) return null
      if (attempt<3) {
        console.error('  ↻ Retrying Antigravity update ('+(attempt+1)+'/3)')
        await sleep(delay)
      }
    }
    throw Error('Antigravity update failed after three attempts')
  } finally {
    proxy?.kill()
    remove(dir)
  }
}
