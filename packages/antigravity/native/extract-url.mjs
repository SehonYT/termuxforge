import fs from "node:fs";
// Stitch a TUI-wrapped OAuth URL back together: skip whitespace runs between
// URL-legal chars, then cut cleanly at the end of the state token.
const srcs = process.argv.slice(2);
for (const f of srcs) {
  let s;
  try { s = fs.readFileSync(f, "latin1"); } catch { continue; }
  s = s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b\][^\x07]*\x07/g, "").replace(/\r/g, "\n");
  const i = s.indexOf("https://accounts.google.com/o/oauth2/auth?");
  if (i < 0) continue;
  const seg = s.slice(i, i + 4000);
  let out = "";
  for (const ch of seg) {
    if (/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]/.test(ch)) out += ch;
    else if (/\s/.test(ch)) continue;
    else break;
    if (out.length > 2500) break;
  }
  const k = out.indexOf("state=");
  if (k >= 0) {
    const m = /^[A-Za-z0-9_-]+/.exec(out.slice(k + 6));
    out = out.slice(0, k + 6 + (m ? m[0].length : 0));
  }
  if (out.includes("oauth2/auth?")) { console.log(out); process.exit(0); }
}
process.exit(1);