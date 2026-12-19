import os
import sys
data = open(os.environ["HOME"] + "/.config/manicode/freebuff", "rb").read()
needle = b"cat >/dev/null"
i = 0
count = 0
while count < 6:
    i = data.find(needle, i)
    if i < 0: break
    lo = max(0, i - 700)
    hi = min(len(data), i + 1500)
    chunk = data[lo:hi].decode("latin1")
    chunk = "".join(c if 32 <= ord(c) < 127 or c == "\n" else " " for c in chunk)
    print("=== offset %d ===" % i)
    print(chunk)
    print()
    i += 1
    count += 1
