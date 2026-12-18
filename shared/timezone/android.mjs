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

// Android stores individual TZif records in a shared tzdata file.
import fs from "node:fs";
import path from "node:path";

export function zoneRecord(data, zone) {
  if (!/^[\w+-]+(?:\/[\w+-]+)*$/.test(zone)) throw Error("Invalid timezone");
  if (data.toString("ascii", 0, 6) !== "tzdata") throw Error("Invalid tzdata");
  const base = data.readUInt32BE(16);
  if (base > data.length) throw Error("Truncated zone index");
  for (let i = data.readUInt32BE(12); i + 52 <= base; i += 52) {
    if (data.toString("ascii", i, i + 40).split("\0")[0] !== zone) continue;
    const start = base + data.readUInt32BE(i + 40);
    const end = start + data.readUInt32BE(i + 44);
    if (end > data.length || data.toString("ascii", start, start + 4) !== "TZif") break;
    return data.subarray(start, end);
  }
  throw Error("Zone unavailable");
}

export function writeZone(dir, zone) {
  for (const file of ["/apex/com.android.tzdata/etc/tz/tzdata", "/system/usr/share/zoneinfo/tzdata"]) {
    try {
      const record = zoneRecord(fs.readFileSync(file), zone);
      const target = path.join(dir, "zoneinfo", zone);
      fs.mkdirSync(path.dirname(target), {recursive:true});
      fs.writeFileSync(target, record);
      fs.writeFileSync(path.join(dir, "zone"), zone + "\n");
      return true;
    } catch {}
  }
  return false;
}
