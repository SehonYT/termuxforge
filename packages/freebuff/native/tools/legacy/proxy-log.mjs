// Proxy with per-CONNECT logging for debugging; same as agy proxy + logs.
import net from "node:net"
import dns from "node:dns"
import fs from "node:fs"
const PORT = Number(process.env.AGY_PROXY_PORT || 8975)
const LOG = process.env.PROXY_LOG || (process.env.HOME + "/freebuff-native/proxy.log")
const log = (msg) => { try { fs.appendFileSync(LOG, new Date().toISOString() + " " + msg + "\n", {mode:0o600}) } catch {} }
dns.setDefaultResultOrder("ipv4first")
net.createServer((client) => {
  client.once("error", () => client.destroy())
  let buf = ""
  client.on("data", function onData(chunk) {
    buf += chunk.toString("latin1")
    const end = buf.indexOf("\r\n\r\n")
    if (end === -1) { if (buf.length > 16384) client.destroy(); return }
    client.removeListener("data", onData)
    const head = buf.slice(0, end)
    const m = /^CONNECT ([^:\s]+):(\d+) HTTP\/1\.[01]/.exec(head)
    if (!m) { log("NON-CONNECT"); client.end("HTTP/1.1 405 CONNECT only\r\n\r\n"); return }
    log("CONNECT " + m[1] + ":" + m[2])
    dns.lookup(m[1], { family: 4 }, (err, addr) => {
      if (err) { log("DNS-FAIL " + m[1] + " " + err.code); try { client.end("HTTP/1.1 502 DNS " + err.code + "\r\n\r\n") } catch {} return }
      const up = net.connect({ host: addr, port: Number(m[2]) }, () => {
        log("OPEN " + m[1] + ":" + m[2])
        client.write("HTTP/1.1 200 Connected\r\n\r\n")
        const rest = Buffer.from(buf.slice(end + 4), "latin1")
        if (rest.length) up.write(rest)
        up.pipe(client); client.pipe(up)
      })
      up.on("error", (e) => { log("UPSTREAM-FAIL " + m[1] + ":" + m[2] + " " + e.code); try { client.end("HTTP/1.1 502 upstream\r\n\r\n") } catch {} })
      client.on("error", () => up.destroy())
    })
  })
}).listen(PORT, "127.0.0.1", () => log("listening on " + PORT))
