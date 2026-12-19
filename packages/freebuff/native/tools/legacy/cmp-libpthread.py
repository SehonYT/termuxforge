import os
import struct
pairs = [
  ("extract-test/lib/aarch64-linux-gnu/libpthread-2.31.so", "fresh"),
  (os.environ["HOME"] + "/agy-native/lib231p/libpthread.so.0", "agy"),
]
for f, label in pairs:
    d = open(f, "rb").read()
    print(label, "size", len(d))
    for off in (0x5b88, 0x5dd8, 0x7534):
        print("  0x%x: %08x" % (off, struct.unpack_from("<I", d, off)[0]))
# count svc sites in fresh libpthread and show x8 setters
d = open("extract-test/lib/aarch64-linux-gnu/libpthread-2.31.so", "rb").read()
sites = []
for i in range(0, len(d) - 4, 4):
    if struct.unpack_from("<I", d, i)[0] == 0xd4000001:
        sites.append(i)
print("fresh svc sites:", len(sites))
def setter(off):
    for j in range(1, 65):
        w = struct.unpack_from("<I", d, off - 4 * j)[0]
        rd = w & 0x1f
        if rd != 8:
            continue
        base = w & 0xffe00000
        if base == 0xd2800000:
            return "movz x8,#%d gap=%d" % ((w >> 5) & 0xffff, j)
        if base == 0x52800000:
            return "movz w8,#%d gap=%d" % ((w >> 5) & 0xffff, j)
        if (w & 0xffe0fc00) == 0xaa000000:
            return "mov x8,x%d gap=%d" % ((w >> 16) & 0x1f, j)
        return "other %08x gap=%d" % (w, j)
    return "none<=64w"
for s in sites[:14]:
    print("  svc@0x%x setter: %s" % (s, setter(s)))
