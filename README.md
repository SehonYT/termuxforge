<img src="docs/mark.svg" width="68" alt="TermuxForge logo">

# TermuxForge

[![Checks](https://github.com/SehonYT/termuxforge/actions/workflows/checks.yml/badge.svg)](https://github.com/SehonYT/termuxforge/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/SehonYT/termuxforge)](https://github.com/SehonYT/termuxforge/releases)
[![License](https://img.shields.io/badge/license-MIT-274cf2)](LICENSE)
[![Platform](https://img.shields.io/badge/Termux-ARM64-ccfb96)](#device-support)

**Run Codex, Freebuff, OpenCode and Antigravity in Termux.** No root, proot or emulation required.

[Quick start](https://sehonyt.github.io/termuxforge/) · [Install](#install-or-repair) · [Choose a CLI](#choose-a-cli) · [Troubleshooting](#troubleshooting) · [Changelog](CHANGELOG.md)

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
| Codex | `tforge install codex` | `tforge codex` |
| Freebuff | `tforge install freebuff` | `tforge freebuff` |
| OpenCode | `tforge install opencode` | `tforge opencode` |
| Antigravity | `tforge install agy` | `tforge agy` |

The [quick start](https://sehonyt.github.io/termuxforge/) also generates a
single install command for any of these tools. The longer form `tforge run codex`
still works.

To sign in to Freebuff and start a session, run

```bash
tforge freebuff login
tforge freebuff
```

## Device support

| Environment | Support |
| --- | --- |
| 32-bit Termux on a 64-bit ARM kernel | Tested with all four CLIs |
| 64-bit ARM Termux | Uses the same builds. Startup tested on ARM64 Linux |
| ARM32-only kernel or CPU | These releases require ARM64 |
| Intel or AMD | Currently unsupported |

Run `tforge doctor` to check actual ARM64 execution. This downloads the
shared runtime on first use. A shell reporting `armv8l` can still pass.

## Check and recover

| Command | What it does |
| --- | --- |
| `tforge list` | Show catalog and installed versions offline |
| `tforge doctor --report` | Check the runtime and print fixed pass/fail labels for a bug report |
| `tforge doctor codex` | Verify the installed binary and test startup |
| `tforge repair codex` | Rebuild from a verified archive |
| `tforge rollback codex` | Switch back to the previous working build |
| `tforge uninstall codex` | Remove managed builds and keep settings and downloads |

Replace `codex` with any package name above. Each new build must pass
`--version` and `--help` before it becomes active.

## Update

Repeat the installer command to refresh the patcher and catalog. Then run
`tforge update --all` to rebuild installed tools, or `tforge update agy` to
update only Antigravity. The [catalog](registry.json) pins tested releases.

## Troubleshooting

- **Command missing** — reopen Termux and repeat the installer.
- **Local changes** — run `git -C ~/termuxforge status` and save your edits before updating.
- **Old patchelf** — run `pkg upgrade patchelf`. The glibc tools need version 0.19.3 or newer.
- **Storage** — leave room for the download, extracted CLI and previous build. All four together can use several GB.
- **Still stuck?** [Open an issue](https://github.com/SehonYT/termuxforge/issues/new/choose) with the failed command and a short error. Remove private paths, credentials and account details.

## How it works

- Managed builds live in `~/.local/share/termuxforge`. Set `TFORGE_HOME` to use another private directory.
- A local HTTP/CONNECT proxy handles DNS on a random loopback port during a session. Set `TFORGE_PROXY=0` to disable it.
- Codex uses musl and reads Android’s time zone at install time. Run `tforge repair codex` after changing zones.
- The other CLIs use a private glibc runtime from [Freebuff Native](https://github.com/SehonYT/freebuff-native) and Debian. Freebuff runs directly without its npm launcher.

Run `node --test tests/*.test.mjs` and `bash tests/installer.sh` for offline tests.
These checks cover startup. Sign-in and model responses require separate testing.

## License

[MIT](LICENSE) for the toolkit. This independent project distributes no vendor
CLI binaries. Downloaded tools and runtimes retain their own licenses.
