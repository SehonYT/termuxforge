// Only for the pinned Linux ARM64 1.6.0 build. Android may reject
// faccessat2 during executable discovery. Let Go's Faccessat implementation
// handle ENOSYS and its own permission checks instead of discarding flags.
export function patchAccess(buf, offset = 0x9d2c94c) {
  const expected = Buffer.from('e45f40f9e5031faae6031faae03680d270120094420300b45f0800f1', 'hex')
  if (!buf.subarray(offset - 12, offset + 16).equals(expected)) {
    throw Error('Unrecognized Antigravity access check; keeping previous build')
  }
  // Go ARM64 Syscall6 returns errno in x2, immediately tested by CBZ x2.
  buf.writeUInt32LE(0xd28004c2, offset) // mov x2, #38
  buf.writeUInt32LE(0xd503201f, offset + 4) // nop
}
