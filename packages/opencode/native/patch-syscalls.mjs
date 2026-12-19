#!/usr/bin/env node
// Rewrite "movz x0/x1,#NR" (NR in a set the Android 10 filter answers with SIGSYS
// instead of ENOSYS).
// CRITICAL FIX:
// - faccessat2 (439) must map to faccessat (48) so LookPath / findExecutable succeeds!
// - Other syscalls map to 0 (io_setup / dummy).
import fs from "node:fs";
const [file, out] = process.argv.slice(2);
const NRS = [283, 291, 424, 434, 435, 436, 437, 438, 439, 440, 441];
const b = fs.readFileSync(file);
let total = 0;
for (const nr of NRS) {
  // Target replacement syscall number:
  // For 439 (faccessat2), map to 48 (faccessat)!
  const targetNr = (nr === 439) ? 48 : 0;
  for (const rd of [0, 1]) {
    const enc = 0xd2800000 | (nr << 5) | rd;
    const pat = Buffer.from([enc & 0xff, (enc >> 8) & 0xff, (enc >> 16) & 0xff, (enc >> 24) & 0xff]);
    let i = 0;
    while ((i = b.indexOf(pat, i)) !== -1) {
      if (i % 4 === 0) {
        const w = b.readUInt32LE(i + 4);
        if (((w >> 26) & 0x3f) === 0x25) { // BL follows: a real wrapper
          const repEnc = 0xd2800000 | (targetNr << 5) | rd;
          b[i] = repEnc & 0xff;
          b[i + 1] = (repEnc >> 8) & 0xff;
          b[i + 2] = (repEnc >> 16) & 0xff;
          b[i + 3] = (repEnc >> 24) & 0xff;
          total++;
          console.log("nr " + nr + " x" + rd + " @ 0x" + i.toString(16) + " -> movz x" + rd + ",#" + targetNr);
        }
      }
      i += 4;
    }
  }
}
console.log(file + ": " + total + " sites patched");
fs.writeFileSync(out || file, b);
