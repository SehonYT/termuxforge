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

// Go's Syscall and Syscall6 use X0 for the syscall number and X2 for
// errno. A constant followed by a call alone also matches ordinary Go
// functions. Check both the callee and the caller's errno branch.
const unsupported=new Set([283,291,424,434,435,436,437,438,439,440,441])
const prologue=Buffer.from('fe0f1af8fd831ff8fd2300d1e08706a9e28f07a9','hex')
export function patchGoCalls(buf,ranges) {
  const sites=[]
  for (const [start,end] of ranges) {
    for (let pos=start;pos+12<=end;pos+=4) {
      const mov=buf.readUInt32LE(pos)
      if (((mov&0xffe0001f)>>>0)!==0xd2800000) continue
      const nr=(mov>>>5)&0xffff
      if (!unsupported.has(nr)) continue
      const bl=buf.readUInt32LE(pos+4)
      const branch=buf.readUInt32LE(pos+8)
      if ((bl>>>26)!==37 || ((branch&0xfe00001f)>>>0)!==0xb4000002) continue
      const target=pos+4+((bl<<6)>>4)
      if (target<start || target+80>end || !buf.subarray(target,target+20).equals(prologue)) continue
      const six=buf.readUInt32LE(target+20)===0xa90897e4
      const call=target+(six?48:44)
      if ((buf.readUInt32LE(call)>>>26)!==37 ||
          buf.readUInt32LE(call+4)!==0xa90483e1 ||
          buf.readUInt32LE(call+8)!==0xf90023e2) continue
      sites.push({pos,nr})
    }
  }
  for (const {pos} of sites) {
    buf.writeUInt32LE(0x92800000,pos)   // X0 = -1
    buf.writeUInt32LE(0xd28004c2,pos+4) // X2 = ENOSYS
  }
  return sites
}
