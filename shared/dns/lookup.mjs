// Use Termux Node's Android resolver, including IPv6. No synthetic addresses.
import {lookup} from 'node:dns/promises'
const host = process.argv[2]
if (!host) process.exit(1)
try {
  const addresses = await lookup(host, {all:true,verbatim:true})
  console.log(JSON.stringify(addresses.map(entry=>entry.address)))
} catch { process.exitCode=1 }
