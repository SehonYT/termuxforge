// Match the complete instruction sequence seen in 1.6.0. Android may reject
// faccessat2 during executable discovery. Let Go's Faccessat implementation
// handle ENOSYS and its own permission checks instead of discarding flags.
const expected = Buffer.from('e45f40f9e5031faae6031faae03680d270120094420300b45f0800f1', 'hex')
export function locateAccess(buf) {
  const pos=buf.indexOf(expected)
  if (pos<0 || pos%4 || buf.indexOf(expected,pos+1)!==-1)
    throw Error('Unknown or ambiguous Antigravity access check. A new patch is needed.')
  return pos+12
}
export function patchAccess(buf, offset=locateAccess(buf)) {
  if (!buf.subarray(offset - 12, offset + 16).equals(expected)) {
    throw Error('Unrecognized Antigravity access check; keeping previous build')
  }
  // Go ARM64 Syscall6 returns errno in x2, immediately tested by CBZ x2.
  buf.writeUInt32LE(0xd28004c2, offset) // mov x2, #38
  buf.writeUInt32LE(0xd503201f, offset + 4) // nop
}
