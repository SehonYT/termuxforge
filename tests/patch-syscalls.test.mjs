import assert from "node:assert/strict";
import test from "node:test";
import { patchBuffer } from "../runtime/musl/patch-syscalls.mjs";

const SVC = 0xd4000001;
const RET = 0xd65f03c0;
const ENOSYS = 0x928004a0;
const w8 = (n) => (0x52800008 | (n << 5)) >>> 0;
const x8 = (n) => (0xd2800008 | (n << 5)) >>> 0;

function elf(words, data = [], size = 2048) {
  const b = Buffer.alloc(size);
  b.writeUInt32LE(0x464c457f, 0);
  b[4] = 2;
  b[5] = 1;
  b.writeUInt16LE(183, 18);
  b.writeBigUInt64LE(64n, 32);
  b.writeUInt16LE(56, 54);
  b.writeUInt16LE(2, 56);
  const execOff = 512;
  const execBytes = Math.max(words.length * 4, size - execOff - 512);
  b.writeUInt32LE(1, 64);
  b.writeUInt32LE(5, 68);
  b.writeBigUInt64LE(BigInt(execOff), 72);
  b.writeBigUInt64LE(BigInt(execBytes), 96);
  const dataOff = size - 512;
  b.writeUInt32LE(1, 120);
  b.writeUInt32LE(4, 124);
  b.writeBigUInt64LE(BigInt(dataOff), 128);
  b.writeBigUInt64LE(BigInt(data.length * 4), 152);
  words.forEach((w, i) => b.writeUInt32LE(w >>> 0, execOff + i * 4));
  data.forEach((w, i) => b.writeUInt32LE(w >>> 0, dataOff + i * 4));
  return b;
}

test("unsupported static syscalls return raw -ENOSYS and patch is idempotent", () => {
  for (const nr of [99, 291, 437, 439, 441, 444]) {
    for (const mov of [w8, x8]) {
      const b = elf([mov(nr), 0xaa0903e0, SVC, 0xb140041f]);
      const before = Buffer.from(b);
      assert.equal(patchBuffer(b).length, 1);
      assert.equal(b.readUInt32LE(512), before.readUInt32LE(512));
      assert.equal(b.readUInt32LE(520), ENOSYS);
      assert.equal(patchBuffer(b).length, 0);
    }
  }
});

test("ordinary syscall zero and supported syscalls remain untouched", () => {
  for (const nr of [0, 56, 220, 260, 279]) {
    const b = elf([w8(nr), SVC]);
    const original = Buffer.from(b);
    assert.deepEqual(patchBuffer(b), []);
    assert.deepEqual(b, original);
  }
});

test("constants used in open flags must not disable openat", () => {
  const b = elf([w8(438), 0x2a08001a, w8(56), 0xaa1903e0, SVC]);
  const original = Buffer.from(b);
  assert.deepEqual(patchBuffer(b), []);
  assert.deepEqual(b, original);
});

test("an x8 overwrite invalidates a syscall-number candidate", () => {
  const b = elf([w8(436), 0x910003e8, SVC]);
  const original = Buffer.from(b);
  assert.deepEqual(patchBuffer(b), []);
  assert.deepEqual(b, original);
});

test("read-only data segments are never modified", () => {
  const b = elf([w8(434)], [w8(434), SVC]);
  const original = Buffer.from(b);
  assert.deepEqual(patchBuffer(b), []);
  assert.deepEqual(b, original);
});

test("dynamic musl __syscall() and syscall() are routed through filter cave idempotently", () => {
  const words = [
    // __syscall()
    0xaa0003e8, 0xaa0103e0, 0xaa0203e1, 0xaa0303e2, 0xaa0403e3, 0xaa0503e4, 0xaa0603e5, SVC, RET,
    // syscall(nr, ...)
    0xaa0003e8, 0xaa0203e1, 0xaa0603e5, SVC, 0x94000010, 0xa8c67bfd, RET,
  ];
  const b = elf(words, [], 4096);
  const patched = patchBuffer(b);
  assert.equal(patched.length, 2);
  // Both svc sites are now unconditional forward branches (0x14xxxxxx)
  assert.equal((b.readUInt32LE(512 + 7 * 4) & 0xfc000000) >>> 0, 0x14000000);
  assert.equal((b.readUInt32LE(512 + 12 * 4) & 0xfc000000) >>> 0, 0x14000000);
  // Second pass is idempotent
  assert.deepEqual(patchBuffer(b), []);
});

test("invalid and non-arm64 inputs are rejected without writes", () => {
  const b = Buffer.alloc(32);
  assert.throws(() => patchBuffer(b), /ELF/);
  const wrong = elf([w8(434), SVC]);
  wrong.writeUInt16LE(62, 18);
  assert.throws(() => patchBuffer(wrong), /AArch64/);
});
