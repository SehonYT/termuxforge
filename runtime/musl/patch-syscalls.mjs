#!/usr/bin/env node
// Patch Android-blocked syscalls in static musl AArch64 Codex binaries.
// 1. Static inline sites: replace svc #0 with mov x0, #-38 (-ENOSYS) when x8/w8
//    is loaded with a blocked syscall number and not overwritten before svc.
// 2. Dynamic musl wrappers (syscall() and __syscall()): redirect svc #0 into
//    a filter cave in .fini padding that returns -38 (-ENOSYS) for blocked
//    syscalls and forwards everything else untouched.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export const PATCH_VERSION = "codex-musl-enosys-v1";

const SVC = 0xd4000001;
const RET = 0xd65f03c0;
const RETURN_ENOSYS = 0x928004a0; // mov x0, #-38

// Syscalls that Android 10 seccomp kills with SIGSYS instead of returning ENOSYS.
const STATIC_BLOCKED_NRS = new Set([
  99, 100, // set_robust_list, get_robust_list
  283, // membarrier
  288, 289, 290, 291, 292, 293, 294, 295, 296, 297, 298, 299, 300, // pwritev2, pkey_*, statx, io_pgetevents, rseq...
]);
for (let nr = 420; nr <= 465; nr++) STATIC_BLOCKED_NRS.add(nr);

const E = {
  subW: (rd, rn, imm) => (0x51000000 | ((imm & 0xfff) << 10) | (rn << 5) | rd) >>> 0,
  cmpW: (rn, imm) => (0x7100001f | ((imm & 0xfff) << 10) | (rn << 5)) >>> 0,
  bcond: (off, cond) => (0x54000000 | (((off >> 2) & 0x7ffff) << 5) | cond) >>> 0,
  b: (off) => (0x14000000 | ((off >> 2) & 0x3ffffff)) >>> 0,
  svc: SVC,
  ret: RET,
  movnX: (rd, imm) => (0x92800000 | ((imm & 0xffff) << 5) | rd) >>> 0,
};

function validateElf(buf) {
  if (
    buf.length < 64 ||
    buf.readUInt32LE(0) !== 0x464c457f ||
    buf[4] !== 2 ||
    buf[5] !== 1 ||
    buf.readUInt16LE(18) !== 183
  ) {
    throw new Error("expected little-endian AArch64 ELF64");
  }
}

export function execRanges(buf) {
  validateElf(buf);
  const offset = Number(buf.readBigUInt64LE(32));
  const stride = buf.readUInt16LE(54);
  const count = buf.readUInt16LE(56);
  if (stride < 56 || offset + stride * count > buf.length) {
    throw new Error("invalid program headers");
  }
  const ranges = [];
  for (let j = 0; j < count; j++) {
    const p = offset + j * stride;
    if (buf.readUInt32LE(p) !== 1 || !(buf.readUInt32LE(p + 4) & 1)) continue;
    const start = Number(buf.readBigUInt64LE(p + 8));
    const size = Number(buf.readBigUInt64LE(p + 32));
    if (!Number.isSafeInteger(start + size) || start + size > buf.length) {
      throw new Error("invalid executable segment");
    }
    ranges.push([Math.ceil(start / 4) * 4, start + size]);
  }
  return ranges;
}

function codeSectionBounds(buf) {
  const e_shoff = Number(buf.readBigUInt64LE(0x28));
  const e_shentsize = buf.readUInt16LE(0x3a);
  const e_shnum = buf.readUInt16LE(0x3c);
  const e_shstrndx = buf.readUInt16LE(0x3e);
  if (!e_shoff || !e_shnum || e_shoff + e_shentsize * e_shnum > buf.length) {
    return null;
  }
  const sh = (i) => {
    const o = e_shoff + i * e_shentsize;
    return {
      nameOff: buf.readUInt32LE(o),
      flags: Number(buf.readBigUInt64LE(o + 8)),
      off: Number(buf.readBigUInt64LE(o + 0x18)),
      size: Number(buf.readBigUInt64LE(o + 0x20)),
    };
  };
  if (e_shstrndx >= e_shnum) return null;
  const strSec = sh(e_shstrndx);
  if (strSec.off + strSec.size > buf.length) return null;
  const cstr = (off) => {
    let e = off;
    while (e < strSec.off + strSec.size && buf[e] !== 0) e++;
    return buf.toString("latin1", off, e);
  };
  let textStart = -1;
  let finiEnd = -1;
  let rodataStart = -1;
  for (let i = 0; i < e_shnum; i++) {
    const s = sh(i);
    const name = cstr(strSec.off + s.nameOff);
    if (name === ".text") textStart = s.off;
    if (name === ".fini") finiEnd = s.off + s.size;
    if (name === ".rodata") rodataStart = s.off;
  }
  return { textStart, finiEnd, rodataStart };
}

function isZeroRange(buf, start, bytes) {
  if (start < 0 || start + bytes > buf.length) return false;
  for (let i = 0; i < bytes; i += 4) {
    if (buf.readUInt32LE(start + i) !== 0) return false;
  }
  return true;
}

function findCave(buf, ranges, needBytes) {
  const sec = codeSectionBounds(buf);
  if (sec && sec.finiEnd > 0 && sec.rodataStart > sec.finiEnd) {
    const aligned = (sec.finiEnd + 15) & ~15;
    if (aligned + needBytes <= sec.rodataStart && isZeroRange(buf, aligned, needBytes)) {
      return aligned;
    }
  }
  const needWords = Math.ceil(needBytes / 4);
  for (let r = ranges.length - 1; r >= 0; r--) {
    const [start, end] = ranges[r];
    outer: for (let i = end - needWords * 4; i >= start + 0x200; i -= 4) {
      for (let k = 0; k < needWords; k++) {
        if (buf.readUInt32LE(i + k * 4) !== 0) continue outer;
      }
      return i;
    }
  }
  return -1;
}

function changesX8(w) {
  if ((w & 31) !== 8) return false;
  const moveWide = (w & 0x1f800000) === 0x12800000;
  const dataProcessing = (w & 0x1c000000) === 0x10000000 || (w & 0x1e000000) === 0x0a000000;
  const load = (w & 0x0a400000) === 0x08400000;
  return moveWide || dataProcessing || load;
}

function isFilterStart(buf, off) {
  if (off < 0 || off + 64 > buf.length) return false;
  return buf.readUInt32LE(off) === E.subW(9, 8, 424) && buf.readUInt32LE(off + 4) === E.cmpW(9, 87);
}

function branchTarget(buf, off) {
  const w = buf.readUInt32LE(off);
  if (((w & 0xfc000000) >>> 0) !== 0x14000000) return -1;
  let imm = w & 0x3ffffff;
  if (imm >= 0x2000000) imm -= 0x4000000;
  return off + imm * 4;
}

function emitFilter(buf, baseOff, afterSvcTarget) {
  const at = (idx) => baseOff + idx * 4;
  const BLOCKED = 14 * 4;
  const code = [
    E.subW(9, 8, 424),                  // 0:  424..511
    E.cmpW(9, 87),                      // 1
    E.bcond(BLOCKED - 2 * 4, 9),        // 2:  b.ls blocked
    E.subW(9, 8, 288),                  // 3:  288..300
    E.cmpW(9, 12),                      // 4
    E.bcond(BLOCKED - 5 * 4, 9),        // 5:  b.ls blocked
    E.cmpW(8, 99),                      // 6:  set_robust_list
    E.bcond(BLOCKED - 7 * 4, 0),        // 7:  b.eq blocked
    E.cmpW(8, 100),                     // 8:  get_robust_list
    E.bcond(BLOCKED - 9 * 4, 0),        // 9:  b.eq blocked
    E.cmpW(8, 283),                     // 10: membarrier
    E.bcond(BLOCKED - 11 * 4, 0),       // 11: b.eq blocked
    E.svc,                              // 12: svc #0
    afterSvcTarget !== null ? E.b(afterSvcTarget - at(13)) : E.ret, // 13
    E.movnX(0, 37),                     // 14: blocked: mov x0, #-38 (-ENOSYS)
    afterSvcTarget !== null ? E.b(afterSvcTarget - at(15)) : E.ret, // 15
  ];
  code.forEach((w, idx) => buf.writeUInt32LE(w >>> 0, baseOff + idx * 4));
  return code.length * 4;
}

function patchDynamicMusl(buf, ranges) {
  const patched = [];
  const __sysPre = [0xaa0003e8, 0xaa0103e0, 0xaa0203e1, 0xaa0303e2, 0xaa0403e3, 0xaa0503e4, 0xaa0603e5];

  let __sysSvc = -1;
  let __sysAlready = false;
  let sysSvc = -1;
  let sysAlready = false;

  for (const [start, end] of ranges) {
    for (let i = start; i + 36 <= end; i += 4) {
      if (buf.readUInt32LE(i) !== 0xaa0003e8) continue;

      if (__sysSvc < 0 && !__sysAlready) {
        let match = true;
        for (let k = 1; k < __sysPre.length; k++) {
          if (buf.readUInt32LE(i + k * 4) !== __sysPre[k]) {
            match = false;
            break;
          }
        }
        if (match && buf.readUInt32LE(i + 32) === RET) {
          const wSvc = buf.readUInt32LE(i + 28);
          if (wSvc === SVC) {
            __sysSvc = i + 28;
          } else {
            const t = branchTarget(buf, i + 28);
            if (isFilterStart(buf, t)) __sysAlready = true;
          }
          continue;
        }
      }

      if (sysSvc < 0 && !sysAlready && i + 28 * 4 <= end) {
        let hasMov12 = false;
        let hasMov56 = false;
        let cand = -1;
        let already = false;
        for (let j = 1; j <= 24; j++) {
          const w = buf.readUInt32LE(i + j * 4);
          if (w === 0xaa0203e1) hasMov12 = true;
          if (w === 0xaa0603e5) hasMov56 = true;
          if (w === SVC) {
            const next = buf.readUInt32LE(i + (j + 1) * 4);
            if (((next & 0xfc000000) >>> 0) === 0x94000000) cand = i + j * 4;
            break;
          }
          const t = branchTarget(buf, i + j * 4);
          if (t >= 0 && isFilterStart(buf, t)) {
            const next = buf.readUInt32LE(i + (j + 1) * 4);
            if (((next & 0xfc000000) >>> 0) === 0x94000000) already = true;
            break;
          }
        }
        if (hasMov12 && hasMov56) {
          if (cand >= 0) sysSvc = cand;
          else if (already) sysAlready = true;
        }
      }
    }
  }

  const jobs = [];
  if (sysSvc >= 0) jobs.push({ name: "musl syscall()", svc: sysSvc, after: sysSvc + 4 });
  if (__sysSvc >= 0) jobs.push({ name: "musl __syscall()", svc: __sysSvc, after: null });
  if (jobs.length === 0) return patched;

  const needBytes = jobs.length * 64;
  let cave = findCave(buf, ranges, needBytes);
  if (cave < 0) {
    throw new Error("no executable code cave found for dynamic syscall filter");
  }
  for (const job of jobs) {
    const rel = cave - job.svc;
    if (rel < -0x8000000 || rel >= 0x8000000) {
      throw new Error("code cave out of AArch64 branch range for " + job.name);
    }
    const sz = emitFilter(buf, cave, job.after);
    buf.writeUInt32LE(E.b(rel), job.svc);
    patched.push(job.name + " svc=0x" + job.svc.toString(16) + " -> cave=0x" + cave.toString(16));
    cave += sz;
  }
  return patched;
}

export function patchBuffer(buf, opts = {}) {
  const ranges = execRanges(buf);
  const patched = [];

  for (const [start, end] of ranges) {
    for (let i = start; i + 4 <= end; i += 4) {
      const w = buf.readUInt32LE(i);
      const base = (w & 0xffe0001f) >>> 0;
      if (base !== 0xd2800008 && base !== 0x52800008) continue;
      const nr = (w >>> 5) & 0xffff;
      if (!(opts.numbers ?? STATIC_BLOCKED_NRS).has(nr)) continue;
      for (let j = 1; j <= 24 && i + j * 4 + 4 <= end; j++) {
        const at = i + j * 4;
        const next = buf.readUInt32LE(at);
        if (next === RETURN_ENOSYS) break;
        if (next === SVC) {
          buf.writeUInt32LE(RETURN_ENOSYS, at);
          patched.push("nr=" + nr + " svc=0x" + at.toString(16) + " -> -ENOSYS");
          break;
        }
        if (changesX8(next)) break;
        if ((next & 0x7c000000) === 0x14000000 || (next & 0xfffffc1f) === (0xd65f0000 | 0)) break;
      }
    }
  }

  if (opts.dynamic !== false) {
    patched.push(...patchDynamicMusl(buf, ranges));
  }

  return patched;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const input = process.argv[2];
  if (!input) {
    console.error("usage: node patch-syscalls.mjs <in> [out]");
    process.exit(2);
  }
  const b = fs.readFileSync(input);
  const sites = patchBuffer(b);
  if (sites.length || process.argv[3]) fs.writeFileSync(process.argv[3] || input, b);
  for (const site of sites) console.error("patched " + site);
  console.log("patch-syscalls: " + sites.length + " site(s) patched in " + input);
}
