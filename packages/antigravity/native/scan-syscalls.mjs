#!/usr/bin/env node
// Scan for "movz x/w<reg>, #NR" (Go syscall wrapper constants) in the binary.
import fs from "node:fs";
const file = process.argv[2];
const NRS = [291, 283, 435, 436, 439, 441];
const b = fs.readFileSync(file);
for (const nr of NRS) {
  let found = false;
  for (const base of [0xd2800000, 0x52800000]) {
    for (let rd = 0; rd < 31; rd++) {
      const enc = base | (nr << 5) | rd;
      const pat = Buffer.from([enc & 0xff, (enc >> 8) & 0xff, (enc >> 16) & 0xff, (enc >> 24) & 0xff]);
      let i = 0; const hits = [];
      while ((i = b.indexOf(pat, i)) !== -1) { hits.push(i); i += 4; }
      if (hits.length) { found = true; console.log("movz " + (base === 0xd2800000 ? "x" : "w") + rd + ",#" + nr + " @ " + hits.map(h => "0x" + h.toString(16)).join(",")); }
    }
  }
  if (!found) console.log("nr " + nr + ": none");
}
