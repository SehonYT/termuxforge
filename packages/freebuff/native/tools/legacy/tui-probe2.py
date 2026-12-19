import os, pty, select, sys, time
os.environ["TERM"] = "xterm-256color"
os.environ["HTTP_PROXY"] = "http://127.0.0.1:8976"
os.environ["HTTPS_PROXY"] = "http://127.0.0.1:8976"
os.environ["http_proxy"] = "http://127.0.0.1:8976"
os.environ["https_proxy"] = "http://127.0.0.1:8976"
os.environ["NO_PROXY"] = "localhost,127.0.0.1"
os.environ["CODEBUFF_BINARY_TARGET"] = "linux-arm64"
os.environ["CODEBUFF_NO_TERMINAL_WATCHDOG"] = "1"
pid, fd = pty.fork()
if pid == 0:
    os.execv("/data/data/com.termux/files/usr/bin/bash", ["bash", "-c", "exec \"$HOME/.local/bin/freebuff\""])
buf = b""
replied = set()
start = time.time()
deadline = start + 45
def readfile(p):
    try:
        with open(p) as fh: return fh.read().strip()
    except Exception as e: return "ERR " + str(e)
def procinfo():
    out = "main[%d] " % pid
    out += "syscall=" + readfile("/proc/%d/syscall" % pid) + " wchan=" + readfile("/proc/%d/wchan" % pid) + "  "
    sc = readfile("/proc/%d/syscall" % pid).split()
    kids = ""
    if sc and sc[0] == "260":
        kids = str(int(sc[1], 16)) if sc[1] != "0xffffffff" else ""
    out += "children=[" + kids + "] "
    for k in ([kids] if kids else []):
        out += "\n  child[%s] cmd=" % k + readfile("/proc/%s/cmdline" % k).replace("\x00", " ")[:120]
        out += " state=" + readfile("/proc/%s/status" % k).split("\n")[0].replace("\n", " ")
        out += " syscall=" + readfile("/proc/%s/syscall" % k) + " wchan=" + readfile("/proc/%s/wchan" % k)
        try:
            fds = os.listdir("/proc/%s/fd" % k)
            out += " fds=" + ",".join(fds[:12])
        except Exception: pass
    return out
sample_at = start + 12
sampled = False
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 1.0)
    if fd in r:
        try:
            data = os.read(fd, 65536)
        except OSError:
            break
        if not data: break
        buf += data
        if b"\x1b]11;?" in buf and "osc" not in replied and not os.environ.get("PROBE_NO_REPLY"):
            replied.add("osc")
            os.write(fd, b"\x1b]11;rgb:2828/2828/2828\x1b\\")
            print("[responder] replied OSC11 (ST)", file=sys.stderr)
        if b"\x1b[c" in buf and "da" not in replied:
            replied.add("da"); os.write(fd, b"\x1b[?62;22c")
        if b"\x1b[?u" in buf and "kk" not in replied:
            replied.add("kk"); os.write(fd, b"\x1b[?0u")
    if not sampled and time.time() >= sample_at:
        sampled = True
        print("[sample @12s] " + procinfo(), file=sys.stderr)
        print("[bytes so far: %d]" % len(buf), file=sys.stderr)
    if len(buf) > 8000:
        time.sleep(2); break
print("[final] " + procinfo(), file=sys.stderr)
print("[total: %d bytes, answered: %s, elapsed: %.1fs]" % (len(buf), ",".join(sorted(replied)), time.time() - start), file=sys.stderr)
sys.stdout.buffer.write(buf[-4000:])
