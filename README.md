<img src="docs/mark.svg" width="68" alt="TermuxForge logo">

# TermuxForge

[![Checks](https://github.com/SehonYT/termuxforge/actions/workflows/checks.yml/badge.svg)](https://github.com/SehonYT/termuxforge/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/SehonYT/termuxforge)](https://github.com/SehonYT/termuxforge/releases)
[![License](https://img.shields.io/badge/license-MIT-274cf2)](LICENSE)
[![Platform](https://img.shields.io/badge/Termux-32%20%26%2064%20bit-ccfb96)](#device-support)

**Run Codex, Freebuff, OpenCode and Antigravity in Termux.** No root, proot or emulation required.

[Quick start](https://sehonyt.github.io/termuxforge/) · [Code explorer](https://sehonyt.github.io/termuxforge/#map/network) · [Install](#install-or-repair) · [Choose a CLI](#choose-a-cli) · [Troubleshooting](#troubleshooting) · [Changelog](CHANGELOG.md)

## Install or repair

Paste this into Termux. If you don’t have curl, run `pkg install curl` first.

```bash
curl -fsSL https://raw.githubusercontent.com/SehonYT/termuxforge/main/install.sh | bash
```

**This installs the patcher only.** The [installer](install.sh) sets up
`tforge` and its dependencies. You choose which CLIs to download. Each
release comes from its upstream source and is verified and patched on your
device. Existing commands and sign-ins stay in place.

If setup stops halfway, repeat the command. Keep `~/termuxforge` because
the launcher uses it.

## Choose a CLI

Run `tforge setup` for a numbered menu. You can leave without downloading anything.

<img src="docs/setup.gif" width="490" alt="TermuxForge setup menu showing four CLIs and a confirmation before downloading Freebuff">

For guided setup from a fresh Termux session, use

```bash
curl -fsSL https://raw.githubusercontent.com/SehonYT/termuxforge/main/install.sh | bash -s -- --interactive
```

Or install a single tool from the table. Start it in your project directory.

| CLI | Install | Start |
| --- | --- | --- |
| Codex | `tforge install codex` | `codex` |
| Freebuff | `tforge install freebuff` | `freebuff` |
| OpenCode | `tforge install opencode` | `opencode` |
| Antigravity | `tforge install agy` | `agy` |

The [quick start](https://sehonyt.github.io/termuxforge/) also generates a
single install command for any of these tools. Run the tool by name after installation.
The launcher handles compatibility settings, patch checks and recovery.

**Already have that command?** TermuxForge preserves it. Use `tforge codex`
to try the managed build. To switch the command in the same bin directory,
run `tforge link codex --replace`. This saves the existing command beside
the link. `tforge uninstall codex` restores it. Substitute the name you need.
If another directory takes priority, check `type -a codex` and your PATH.

To sign in to Freebuff and start a session, run

```bash
freebuff login
freebuff
```

## Device support

**Both 32-bit and 64-bit Termux can work.** The patcher tests whether Android
can run the binaries. A 32-bit shell, Node, or Android app ABI list can still
work when the kernel supports the AArch64 executables used by these recipes.

| Environment | Support |
| --- | --- |
| 32-bit Termux on a 64-bit ARM kernel | Tested with all four CLIs |
| 64-bit ARM Termux | All four use native AArch64 builds. Android device testing pending |
| ARM32-only kernel or CPU | These releases require ARM64 |
| x86-64 | Experimental Codex and Freebuff support |

Run `tforge doctor` to check actual 64-bit execution. This downloads the
shared runtime on first use. A shell reporting `armv8l` can still pass.

## Check and recover

| Command | What it does |
| --- | --- |
| `tforge check` | Compare catalog versions with upstream releases online |
| `tforge list` | Show catalog and installed versions offline |
| `tforge doctor --report` | Check the runtime and print fixed pass/fail labels for a bug report |
| `tforge doctor codex` | Verify the installed binary and test startup |
| `tforge repair codex` | Rebuild from a verified archive |
| `tforge rollback codex` | Switch back to the previous working build |
| `tforge uninstall codex` | Remove managed builds and keep settings and downloads |

Replace `codex` with any package name above. Each new build must pass
`--version` and `--help` before it becomes active.

## Patch sources

Browse the imported [Antigravity](packages/antigravity/native),
[Codex](packages/codex/native), [Freebuff](packages/freebuff/native) and
[OpenCode](packages/opencode/native) sources. Use the managed commands below.
Standalone installers can change your home directory and shell settings.
TermuxForge keeps a separate backup build for recovery, so allow space for two copies.

Maintainers can run `python tools/compare-native.py` with the four standalone
folders under `$HOME` to compare patch sources. The comparison excludes vendor
packages, generated installations, private state and compiled binaries.
The optional [legacy diagnostics](packages/freebuff/native/tools/legacy) can
capture terminal output, process arguments and hostnames. Keep their output private.

## Update

Use each tool’s update command directly.

| Command | Release source |
| --- | --- |
| `codex update` | OpenAI standalone releases |
| `freebuff update` | Freebuff npm launcher and matching vendor binary |
| `opencode upgrade` | OpenCode platform package on npm |
| `agy update` | Antigravity’s Linux ARM release manifest |

TermuxForge handles these commands through its launcher. It refreshes the
patches from GitHub, checks the vendor feed and verifies the downloaded
archive against the vendor checksum. Newer releases can be tried before
the bundled catalog changes. A separate build must pass patch validation,
version and startup checks before it replaces the active build. If a vendor
changes the executable layout, a new patch may be needed.

Run `tforge update` to refresh the patcher and update all managed CLIs.
Existing standalone installations stay separate. If the list is empty,
use `tforge setup` to choose a tool. A named update such as
`tforge update agy` will also install that tool if needed.

Each tool has a `patchVersion` in the [catalog](registry.json). The installed
manifest also records a digest of the recipe, launcher, relevant runtime
and release information. Changing a recipe alone triggers a rebuild even
when the vendor version stays the same. Current builds are skipped.

**Automatic updates** run before the first launch of each managed tool,
then in the background every six hours when you run it. The launcher reports
patch updates and tests each build before switching. Set `TFORGE_BACKGROUND=0`
for synchronous checks. Checks can use mobile data. Set the interval in seconds
with `TFORGE_UPDATE_INTERVAL` or a tool override such as `AGY_UPDATE_INTERVAL`.
Set `TFORGE_AUTO_UPDATE=0` to opt out. Rollback pauses automatic reinstallation
of that revision until a new revision arrives or you update manually.

After a failure, run `tforge update` again. The updater tries each tool
independently and keeps the last working build when a candidate fails.
Use `tforge repair NAME` to force a rebuild with the local recipes.
`freebuff repair` also checks for a patch update first. If a different CLI
already pulled a new patch, the next launch can rebuild without waiting for
the next scheduled check. Rollback and automatic update opt-outs still apply.

When a new version is available, a manual `agy update` runs the native updater
on a private copy in its own process group. TermuxForge checks any replacement
against the verified vendor archive. This can download the release twice.
Automatic checks use the verified archive directly.

Before launch, TermuxForge checks required files. If a build is incomplete,
it tests the previous build and restores it if possible. Otherwise it
rebuilds from verified downloads. Older installs may need a one-time rebuild
for the new manifest. Freebuff setup needs npm and may need network access.

If a tool exits with 126 or 127, or Codex exits with 159, the launcher
checks the installation again. It retries once after a verified recovery.
If the same installation passes its startup checks, it returns the original
exit code to avoid repeating a command that already ran.

## Troubleshooting

After a patcher failure, run `tforge logs` to read the most recent local trace.
It includes the Git revision, Node version, architecture, kernel, stack frames,
and available child process diagnostics. To print traces immediately, rerun
the failing command with `TFORGE_DEBUG=1`, for example
`TFORGE_DEBUG=1 tforge update`. Early bootstrap errors print the installer
line directly in the terminal.

For a GitHub issue, run `tforge logs --report` **before** running further
checks. Review the summary and include it alongside `tforge doctor --report`
and a short description of the error. The summary omits raw messages and
subprocess output. Keep full traces private. Filtering can miss sensitive data.

TermuxForge retains up to ten traces under `~/.local/share/termuxforge/logs`
or `$TFORGE_HOME/logs`. Long traces keep the first and last 32,768 characters.
Use `tforge logs --all` to inspect them, `tforge logs --clear` to remove them
or `TFORGE_LOGS=0` to disable saving. Interactive CLI sessions are never recorded.

- **Codex repair** — `codex repair` and `codex self-heal` rebuild the managed CLI. The launcher enables system proxy support by default and respects an existing setting in `config.toml`. It leaves your sandbox policy unchanged.
- **Freebuff search and loading** — the launcher links Termux ripgrep when missing, preserves existing files, and accepts `FREEBUFF_LOADER_PATH` and `FREEBUFF_LIB_DIR` for an explicit loader.
- **Codex app-server socket missing** — TermuxForge starts local sessions with `--no-daemon`, including `resume` and `fork`. [Codex 0.179.0](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/uds/src/daemon_directory.rs) requires a fixed `/tmp` directory for the daemon socket. Use `CODEX_USE_DAEMON=1 tforge codex` to try upstream defaults.
- **Command missing** — reopen Termux and repeat the installer.
- **Local changes** — run `git -C ~/termuxforge status` and save your edits before updating.
- **Old patchelf** — run `pkg upgrade patchelf`. The glibc tools need version 0.19.3 or newer.
- **Storage** — leave room for the download, extracted CLI and previous build. All four together can use several GB.
- **Still stuck?** [Open an issue](https://github.com/SehonYT/termuxforge/issues/new/choose) with the failed command and a short error. Remove private paths, credentials and account details.

## How it works

- Managed builds live in `~/.local/share/termuxforge`. Set `TFORGE_HOME` to use another private directory.
- A local HTTP/CONNECT proxy handles DNS on a random loopback port during a session. Set `TFORGE_PROXY=0` to disable it.
- Codex uses musl and reads Android’s time zone at install time. Run `tforge repair codex` after changing zones.
- OpenCode and Antigravity use a private Debian glibc runtime patched locally. On ARM64, Freebuff downloads the original Freebuff Native runtime at a pinned commit, verifies SHA-256 and runs the standalone extractor. The locally patched Debian runtime is the fallback. Freebuff uses its verified npm launcher with locked dependencies.
- Regenerate the [interactive code map](https://sehonyt.github.io/termuxforge/#map) with `node tools/code-map.mjs` after staging new source files.
- Inspect [package recipes and launchers](packages), [runtime patches](runtime), [DNS, ELF and timezone helpers](shared), and [installation and recovery](core).
- Set `NO_COLOR=1` for plain terminal output.

Run `node --test tests/*.test.mjs`, `bash tests/installer.sh` `bash tests/updates.sh` and `bash tests/recovery.sh` for offline tests.
These checks cover startup. Sign-in and model responses require separate testing.

## License

[MIT](LICENSE) for the toolkit. This independent project distributes no vendor
CLI binaries. Downloaded tools and runtimes retain their own licenses.
