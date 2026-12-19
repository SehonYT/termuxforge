// Android's zone database is a single archive. Expose the local zone name
// and its extracted TZif directory via read-only descriptors in wrapper.sh.
// Match only the known Rust / musl path tables and preserve byte lengths.
export function patchTimezone(buf) {
  const rules = [
    ["/etc/timezone", "/dev/fd////87", "/etc/localtime"],
    ...["too short for i64", "/share/zoneinfo", "/\0/share/zoneinfo"].map(suffix =>
      ["/usr/share/zoneinfo", "/dev/fd/88".padEnd(19, "/"), suffix])
  ];
  const edits = [];
  for (const [from, to, suffix] of rules) {
    if (from.length !== to.length) throw new Error("timezone path length mismatch");
    const key = from + suffix;
    const offset = buf.indexOf(key);
    if (offset < 0 && buf.includes(to + suffix)) continue;
    if (offset < 0 || buf.indexOf(key, offset + 1) !== -1) {
      console.warn("codex-native: unrecognized timezone table, skipping timezone patch");
      return false;
    }
    edits.push([offset, to]);
  }
  for (const [offset, to] of edits) buf.write(to, offset, "ascii");
  return edits.length > 0;
}
