import os, pty, select, sys, time
pid, fd = pty.fork()
if pid == 0:
    os.execv("/data/data/com.termux/files/usr/bin/bash", ["bash", "-lc", "exec \"$HOME/.local/bin/freebuff\""])
buf = b""
replied = set()
deadline = time.time() + 40
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 1.0)
    if fd in r:
        try:
            data = os.read(fd, 65536)
        except OSError:
            break
        if not data:
            break
        buf += data
        if b"\x1b]11;?" in buf and "osc" not in replied:
            replied.add("osc"); os.write(fd, b"\x1b]11;rgb:2828/2828/2828\x07")
        if b"\x1b[c" in buf and "da" not in replied:
            replied.add("da"); os.write(fd, b"\x1b[?62;22c")
        if b"\x1b[?u" in buf and "kk" not in replied:
            replied.add("kk"); os.write(fd, b"\x1b[?0u")
        if b"\x1b[6n" in buf and "dsr" not in replied:
            replied.add("dsr"); os.write(fd, b"\x1b[1;1R")
    if len(buf) > 4000:
        time.sleep(3)
        break
sys.stdout.buffer.write(buf[-5000:])
print(file=sys.stderr)
print("[total: %d bytes, queries answered: %s]" % (len(buf), ",".join(sorted(replied)) or "none"), file=sys.stderr)
