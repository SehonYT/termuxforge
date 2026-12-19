#!/usr/bin/env node
// Neutralize set_robust_list (arm64 syscall 99) in a shared object: rewrite every
// "mov x8,#99" that precedes a "svc" (within 64 bytes) into "mov x8,#0", so the
// kernel returns ENOSYS, which glibc handles by disabling robust lists.
import fs from "node:fs";
const [file, out] = process.argv.slice(2);
const buf = fs.readFileSync(file);
const SVC = [0x01, 0x00, 0x00, 0xd4];
const variants = [
  { name: "mov x8,#99", mov: [0x68, 0x0c, 0x80, 0xd2], rep: [0x08, 0x00, 0x80, 0xd2] },
  { name: "mov w8,#99", mov: [0x68, 0x0c, 0x80, 0x52], rep: [0x08, 0x00, 0x80, 0x52] },
];
let patched = 0;
const eq = (o, off, b) => b.every((v, i) => o[off + i] === v);
for (const { name, mov, rep } of variants) {
  for (let i = 0; i + 72 <= buf.length; i += 4) {
    if (!eq(buf, i, mov)) continue;
    let hit = -1;
    for (let k = 8; k <= 64; k += 4) if (eq(buf, i + k, SVC)) { hit = i + k; break; }
    if (hit > 0) {
      for (let j = 0; j < 4; j++) buf[i + j] = rep[j];
      patched++;
      console.log(name + " @ 0x" + i.toString(16) + " -> mov 0 (svc at 0x" + hit.toString(16) + ")");
    }
  }
}
console.log(file + ": " + patched + " site(s) patched" + (out ? " -> " + out : ""));
if (out) fs.writeFileSync(out, buf);
