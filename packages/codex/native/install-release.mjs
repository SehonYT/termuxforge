#!/usr/bin/env node
// Fetch, verify, patch, and install Codex standalone releases into
// ~/.codex/packages/standalone/ with atomic cutover and rollback safety.
import { patchTimezone } from "./timezone.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchBuffer, PATCH_VERSION } from "./patch-syscalls.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PREFIX = process.env.CODEX_PREFIX || process.env.PREFIX || "/data/data/com.termux/files/usr";
const CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
const STANDALONE = path.join(CODEX_HOME, "packages", "standalone");
const RELEASES_DIR = path.join(STANDALONE, "releases");
const CURRENT_LINK = path.join(STANDALONE, "current");
const CACHE = path.join(DIR, "cache");
const BAK = path.join(DIR, "bak");
const MD5F = path.join(DIR, "codex.md5");
const PATCHF = path.join(DIR, "codex.patch-version");
const PORT = Number(process.env.CODEX_PROXY_PORT || 8975);
const RELEASES_BASE = "https://releases.openai.com/codex";

function parseArgs(argv) {
  const opts = {
    release: process.env.CODEX_RELEASE || "latest",
    target: process.env.CODEX_TARGET || detectTarget(),
    check: false,
    repair: false,
    quiet: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--release" && argv[i + 1]) opts.release = normalizeVersion(argv[++i]);
    else if (a === "--target" && argv[i + 1]) opts.target = argv[++i];
    else if (a === "--check") opts.check = true;
    else if (a === "--repair") opts.repair = true;
    else if (a === "--quiet") opts.quiet = true;
  }
  return opts;
}

function detectTarget() {
  const m = os.arch();
  if (m === "arm64" || m === "arm") return "aarch64-unknown-linux-musl";
  if (m === "x64") return "x86_64-unknown-linux-musl";
  throw new Error("unsupported Node arch: " + m);
}

function normalizeVersion(v) {
  if (!v || v === "latest") return "latest";
  if (v.startsWith("rust-v")) return v.slice(6);
  if (v.startsWith("v")) return v.slice(1);
  return v;
}

const directEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => !["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"].includes(k)
  )
);

function curlText(url, timeoutSec = 30) {
  try {
    return execFileSync("curl", ["-fsSL", "--connect-timeout", "10", "--max-time", String(timeoutSec), url], {
      env: directEnv,
      stdio: ["ignore", "pipe", "pipe"],
    }).toString("utf8");
  } catch (e) {
    try {
      return execFileSync(
        "curl",
        ["-fsSL", "--connect-timeout", "10", "--max-time", String(timeoutSec), "-x", `http://127.0.0.1:${PORT}`, url],
        { env: directEnv, stdio: ["ignore", "pipe", "pipe"] }
      ).toString("utf8");
    } catch {
      throw e;
    }
  }
}

function curlDownload(url, outPath, timeoutSec = 300) {
  const args = ["-fsSL", "--connect-timeout", "15", "--max-time", String(timeoutSec), "-C", "-", "-o", outPath, url];
  try {
    execFileSync("curl", args, { env: directEnv, stdio: ["ignore", "inherit", "inherit"] });
  } catch {
    execFileSync("curl", ["-x", `http://127.0.0.1:${PORT}`, ...args], {
      env: directEnv,
      stdio: ["ignore", "inherit", "inherit"],
    });
  }
}

const sha256File = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const md5Buf = (b) => crypto.createHash("md5").update(b).digest("hex");
const md5File = (f) => md5Buf(fs.readFileSync(f));

function resolveRelease(version) {
  const sources = [];
  if (version === "latest") {
    sources.push({
      name: "releases.openai.com",
      url: `${RELEASES_BASE}/channels/latest`,
    });
    sources.push({
      name: "github",
      url: "https://api.github.com/repos/openai/codex/releases/latest",
    });
  } else {
    sources.push({
      name: "releases.openai.com",
      url: `${RELEASES_BASE}/releases/${version}/release.json`,
    });
    sources.push({
      name: "github",
      url: `https://api.github.com/repos/openai/codex/releases/tags/rust-v${version}`,
    });
  }

  let lastErr;
  for (const src of sources) {
    try {
      const data = JSON.parse(curlText(src.url, 30));
      const tag = String(data.tag_name || "");
      const resolved = tag.startsWith("rust-v") ? tag.slice(6) : normalizeVersion(tag);
      if (!resolved) throw new Error("missing tag_name in metadata");
      const assets = new Map();
      for (const a of data.assets || []) {
        if (a.name && a.digest && String(a.digest).startsWith("sha256:")) {
          assets.set(a.name, {
            digest: String(a.digest).slice(7).toLowerCase(),
            url: a.browser_download_url,
          });
        }
      }
      return { source: src.name, version: resolved, assets };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("could not resolve Codex release metadata");
}

function parseSha256Sums(text, assetName) {
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2].trim() === assetName) return m[1].toLowerCase();
  }
  return null;
}

function getCurrentVersion() {
  try {
    const bin = path.join(CURRENT_LINK, "bin", "codex");
    if (!fs.existsSync(bin)) return null;
    const out = execFileSync(bin, ["--version"], { stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }).toString("utf8");
    const m = /([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.+-]+)?)/.exec(out);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function patchReleaseDir(releaseDir, target, log = console.log) {
  const rgTermux = path.join(PREFIX, "bin", "rg");
  const rgDest = path.join(releaseDir, "codex-path", "rg");
  if (fs.existsSync(rgTermux) && fs.existsSync(path.dirname(rgDest))) {
    try {
      // Must be a regular file, not a symlink: app-server-daemon rejects symlinks
      // whose target escapes the package root ("package link escapes its root").
      fs.rmSync(rgDest, { force: true });
      fs.copyFileSync(rgTermux, rgDest);
      fs.chmodSync(rgDest, 0o755);
      log("codex-native: installed Termux rg -> codex-path/rg");
    } catch (e) {
      console.error("codex-native: warning: could not copy rg: " + e.message);
    }
  }

  if (!target.startsWith("aarch64-")) return;

  const bins = [
    path.join(releaseDir, "bin", "codex"),
    path.join(releaseDir, "bin", "codex-code-mode-host"),
    path.join(releaseDir, "bin", "codex-exec-server"),
  ];
  for (const binPath of bins) {
    if (!fs.existsSync(binPath)) continue;
    fs.chmodSync(binPath, 0o755);
    const buf = fs.readFileSync(binPath);
    const sites = patchBuffer(buf);
    const zoneChanged = binPath === bins[0] && patchTimezone(buf);
    if (zoneChanged) log("codex-native: patched Android timezone lookup");
    if (sites.length > 0 || zoneChanged) {
      const tmpOut = binPath + ".patching." + process.pid;
      const fd = fs.openSync(tmpOut, "w", 0o755);
      fs.writeSync(fd, buf);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fs.renameSync(tmpOut, binPath);
      fs.chmodSync(binPath, 0o755);
    }
    log(`codex-native: ${path.basename(binPath)}: ${sites.length} syscall site(s) patched`);
  }
}

export function verifyReleaseDir(releaseDir, expectedVersion = null) {
  const codexBin = path.join(releaseDir, "bin", "codex");
  const vOut = execFileSync(codexBin, ["--version"], { stdio: ["ignore", "pipe", "pipe"], timeout: 30000 }).toString("utf8").trim();
  if (expectedVersion && !vOut.includes(expectedVersion)) {
    throw new Error(`version mismatch: got "${vOut}", expected ${expectedVersion}`);
  }
  execFileSync(codexBin, ["--help"], { stdio: "ignore", timeout: 30000 });

  const execServer = path.join(releaseDir, "bin", "codex-exec-server");
  if (fs.existsSync(execServer)) {
    execFileSync(execServer, ["--version"], { stdio: "ignore", timeout: 30000 });
  }
  const codeMode = path.join(releaseDir, "bin", "codex-code-mode-host");
  if (fs.existsSync(codeMode)) {
    execFileSync(codeMode, ["--help"], { stdio: "ignore", timeout: 30000 });
  }
  const rgPath = path.join(releaseDir, "codex-path", "rg");
  if (fs.existsSync(rgPath)) {
    execFileSync(rgPath, ["--version"], { stdio: "ignore", timeout: 15000 });
  }
  return vOut;
}

function saveBackupAndMarkers(releaseDir, releaseName) {
  fs.mkdirSync(BAK, { recursive: true });
  for (const name of ["codex", "codex-code-mode-host", "codex-exec-server"]) {
    const src = path.join(releaseDir, "bin", name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(BAK, name + ".bak"));
      fs.chmodSync(path.join(BAK, name + ".bak"), 0o755);
    }
  }
  const pkgJson = path.join(releaseDir, "codex-package.json");
  if (fs.existsSync(pkgJson)) fs.copyFileSync(pkgJson, path.join(BAK, "codex-package.json"));
  fs.writeFileSync(path.join(BAK, "release-name"), releaseName + "\n");
  fs.writeFileSync(MD5F, md5File(path.join(releaseDir, "bin", "codex")) + "\n");
  fs.writeFileSync(PATCHF, PATCH_VERSION + "\n");
}

function atomicSymlink(target, linkPath) {
  const tmpLink = path.join(path.dirname(linkPath), `.tmp-link.${process.pid}`);
  fs.rmSync(tmpLink, { force: true });
  fs.symlinkSync(target, tmpLink);
  fs.renameSync(tmpLink, linkPath);
}

function updateSelectionHistory(releaseName, previousName) {
  const historyPath = path.join(STANDALONE, "selection-history");
  const st = fs.lstatSync(CURRENT_LINK);
  const id = `${st.dev} ${st.ino} ${Math.floor(st.ctimeMs / 1000)}.${String(Math.floor((st.ctimeMs % 1000) * 1e6)).padStart(9, "0")}`;
  const tmp = historyPath + ".tmp." + process.pid;
  fs.writeFileSync(tmp, `${releaseName}\n${previousName || ""}\n${id}\n`);
  fs.renameSync(tmp, historyPath);
}

function pruneOldReleases(keepNames) {
  if (!fs.existsSync(RELEASES_DIR)) return;
  for (const entry of fs.readdirSync(RELEASES_DIR)) {
    if (entry.startsWith(".staging.") || entry.startsWith(".retired.")) {
      fs.rmSync(path.join(RELEASES_DIR, entry), { recursive: true, force: true });
      continue;
    }
    if (!keepNames.has(entry)) {
      try {
        fs.rmSync(path.join(RELEASES_DIR, entry), { recursive: true, force: true });
      } catch {}
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const log = opts.quiet ? () => {} : console.log;

  if (opts.repair) {
    const currentReal = fs.existsSync(CURRENT_LINK) ? fs.realpathSync(CURRENT_LINK) : null;
    if (currentReal && fs.existsSync(path.join(currentReal, "bin", "codex"))) {
      patchReleaseDir(currentReal, opts.target, log);
      const ver = verifyReleaseDir(currentReal);
      saveBackupAndMarkers(currentReal, path.basename(currentReal));
      log(`codex-native: repaired ${ver} at ${currentReal}`);
      return;
    }
    log("codex-native: no intact release found to repair; performing full install...");
  }

  const installedVer = getCurrentVersion();
  const meta = resolveRelease(opts.release);
  const pkgAsset = `codex-package-${opts.target}.tar.gz`;
  const sumAsset = "codex-package_SHA256SUMS";

  if (opts.check) {
    const patchOk =
      fs.existsSync(PATCHF) &&
      fs.readFileSync(PATCHF, "utf8").trim() === PATCH_VERSION &&
      fs.existsSync(path.join(CURRENT_LINK, "bin", "codex")) &&
      fs.existsSync(MD5F) &&
      md5File(path.join(CURRENT_LINK, "bin", "codex")) === fs.readFileSync(MD5F, "utf8").trim();
    console.log(
      JSON.stringify({
        installed: installedVer,
        latest: meta.version,
        source: meta.source,
        upToDate: installedVer === meta.version && patchOk,
        patchOk,
      })
    );
    return;
  }

  const releaseName = `${meta.version}-${opts.target}`;
  const releaseDir = path.join(RELEASES_DIR, releaseName);

  // Fast path: already on this version with current patch & md5 intact
  if (
    fs.existsSync(path.join(releaseDir, "bin", "codex")) &&
    fs.existsSync(PATCHF) &&
    fs.readFileSync(PATCHF, "utf8").trim() === PATCH_VERSION &&
    fs.existsSync(MD5F) &&
    md5File(path.join(releaseDir, "bin", "codex")) === fs.readFileSync(MD5F, "utf8").trim()
  ) {
    try {
      const ver = verifyReleaseDir(releaseDir, meta.version);
      if (!fs.existsSync(CURRENT_LINK) || fs.realpathSync(CURRENT_LINK) !== fs.realpathSync(releaseDir)) {
        const prev = fs.existsSync(CURRENT_LINK) ? path.basename(fs.realpathSync(CURRENT_LINK)) : "";
        atomicSymlink(releaseDir, CURRENT_LINK);
        updateSelectionHistory(releaseName, prev);
      }
      log(`codex-native: ${ver} (${opts.target}) is already installed and patched`);
      return;
    } catch {
      // fall through to re-patch/reinstall
    }
  }

  const pkgMeta = meta.assets.get(pkgAsset);
  const sumMeta = meta.assets.get(sumAsset);
  if (!pkgMeta || !sumMeta) {
    throw new Error(`release ${meta.version} missing ${pkgAsset} or ${sumAsset}`);
  }

  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(RELEASES_DIR, { recursive: true });

  // Download and verify SHA256SUMS
  const sumsText = curlText(sumMeta.url, 30);
  const sumsDigest = crypto.createHash("sha256").update(sumsText).digest("hex");
  if (sumsDigest !== sumMeta.digest) {
    throw new Error(`SHA256SUMS digest mismatch (${sumsDigest} != ${sumMeta.digest})`);
  }
  const expectedPkgSha = parseSha256Sums(sumsText, pkgAsset);
  if (!expectedPkgSha || expectedPkgSha !== pkgMeta.digest) {
    throw new Error(`package digest mismatch for ${pkgAsset}`);
  }

  // Reuse cached archive if exact sha256 matches
  const versionedArchive = path.join(CACHE, `codex-package-${opts.target}-${meta.version}.tar.gz`);
  const genericArchive = path.join(CACHE, pkgAsset);
  let archivePath = versionedArchive;

  if (fs.existsSync(versionedArchive) && sha256File(versionedArchive) === expectedPkgSha) {
    log(`codex-native: using verified cached archive for ${meta.version}`);
  } else if (fs.existsSync(genericArchive) && sha256File(genericArchive) === expectedPkgSha) {
    fs.renameSync(genericArchive, versionedArchive);
    log(`codex-native: using verified cached archive for ${meta.version}`);
  } else {
    log(`codex-native: downloading Codex ${meta.version} (${opts.target})...`);
    const tmpDl = versionedArchive + ".part";
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const dlUrl =
          attempt <= 3
            ? pkgMeta.url
            : `https://github.com/openai/codex/releases/download/rust-v${meta.version}/${pkgAsset}`;
        curlDownload(dlUrl, tmpDl, 300);
        if (sha256File(tmpDl) !== expectedPkgSha) {
          fs.rmSync(tmpDl, { force: true });
          throw new Error("downloaded archive sha256 mismatch");
        }
        fs.renameSync(tmpDl, versionedArchive);
        break;
      } catch (e) {
        if (attempt === 5) throw e;
        log(`codex-native: download attempt ${attempt} failed (${e.message}); retrying...`);
      }
    }
  }

  const stageDir = path.join(RELEASES_DIR, `.staging.${releaseName}.${process.pid}`);
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });
  log(`codex-native: extracting to staging...`);
  execFileSync("tar", ["-xzf", archivePath, "-C", stageDir], { stdio: ["ignore", "ignore", "inherit"], timeout: 120000 });

  for (const rel of ["bin/codex", "bin/codex-code-mode-host", "bin/codex-exec-server", "codex-resources/bwrap"]) {
    const p = path.join(stageDir, rel);
    if (fs.existsSync(p)) fs.chmodSync(p, 0o755);
  }
  const aliasLink = path.join(stageDir, "codex");
  fs.rmSync(aliasLink, { force: true });
  fs.symlinkSync("bin/codex", aliasLink);

  patchReleaseDir(stageDir, opts.target, log);
  const verifiedVer = verifyReleaseDir(stageDir, meta.version);

  const prevReal = fs.existsSync(CURRENT_LINK) ? fs.realpathSync(CURRENT_LINK) : null;
  const prevName = prevReal ? path.basename(prevReal) : "";

  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.renameSync(stageDir, releaseDir);
  atomicSymlink(releaseDir, CURRENT_LINK);
  updateSelectionHistory(releaseName, prevName);

  const autoUpdateFile = path.join(STANDALONE, "auto-update-version");
  if (opts.release === "latest") fs.writeFileSync(autoUpdateFile, releaseName);
  else fs.rmSync(autoUpdateFile, { force: true });

  saveBackupAndMarkers(releaseDir, releaseName);

  // Keep current and previous release; clean up older releases & old cached tarballs
  const keep = new Set([releaseName]);
  if (prevName) keep.add(prevName);
  pruneOldReleases(keep);
  for (const entry of fs.readdirSync(CACHE)) {
    const p = path.join(CACHE, entry);
    if (p !== versionedArchive && entry.endsWith(".tar.gz")) fs.rmSync(p, { force: true });
  }

  log(`codex-native: installed ${verifiedVer} (${opts.target}, native, patched)`);
}

if (import.meta.url === new URL(process.argv[1], "file://").href || process.argv[1]?.endsWith("install-release.mjs")) {
  main().catch((e) => {
    console.error("codex-native install-release error:", e?.message || e);
    process.exit(1);
  });
}

// TermuxForge adapter exports. Keep the standalone implementation above intact.
export {resolveRelease, parseSha256Sums, curlText, normalizeVersion, parseArgs, detectTarget}
