# TermuxForge

TermuxForge is a local compatibility patcher for Codex, Freebuff, OpenCode
and Antigravity on ARM Android. This repository contains **no vendor CLI
binaries**. The installer sets up the patcher and missing Termux dependencies.

## Install the patcher

Run this in Termux. [Review the installer](install.sh) before running it.

```bash
curl -fsSL https://raw.githubusercontent.com/SehonYT/termuxforge/main/install.sh | bash
```

If curl is missing, run `pkg install curl` first. The installer clones the
source into `~/termuxforge` and links `tforge` on your PATH. Keep the checkout.
Repeat the same command to update the patcher or retry an interrupted setup.
For a manual checkout, run `bash install.sh` from the repository.

## Choose a CLI

`tforge list` shows the catalog offline. `tforge doctor` downloads the shared
runtime and checks ARM64 execution. Only when you install a tool does
TermuxForge download that CLI from its upstream release, verify its checksum,
and patch a separate local copy. Existing CLI commands stay in place.

Use patchelf 0.19.3 or newer for glibc tools. Older builds caused startup
crashes in ARM64 testing. Run `pkg upgrade patchelf` if needed.
Choose a tool, then run it from your project directory.

```bash
tforge install codex
tforge run codex --version
tforge run codex
```

| Tool | Catalog version | Install | Start |
| --- | --- | --- | --- |
| Codex | 0.179.0 | `tforge install codex` | `tforge run codex` |
| Freebuff | 0.2.39 | `tforge install freebuff` | `tforge run freebuff` |
| OpenCode | 2.6.4 | `tforge install opencode` | `tforge run opencode` |
| Antigravity | 1.6.0 | `tforge install agy` | `tforge run agy` |

Sign in using the CLI's own prompts. The CLIs use their normal account
and project settings. TermuxForge manages only the downloaded builds.
Freebuff runs directly without the separate npm launcher.

## Which phones work?

- **32-bit Termux with a 64-bit ARM kernel** — tested locally. An `armv8l`
  shell can run these tools when the ARM64 execution check passes.
- **64-bit ARM Termux** — uses the same packages. A separate Linux ARM64
  runner checks startup. Android versions and vendor restrictions can differ.
- **32-bit-only kernels and CPUs** — the upstream packages here require
  ARM64. The installer cannot convert these executables to ARM32.
- Intel and other architectures are outside the current catalog.

No root, proot, or emulation is required. Keep enough free space for the
archive, extracted files and a previous build. Allow several GB for all four.

## Maintain an installation

```bash
tforge list
tforge doctor agy
tforge repair agy
tforge rollback agy
tforge uninstall agy
```

Install and repair rebuild from verified archives. The manager checks
`--version` and `--help` before switching builds. Rollback switches to the
previous build after verifying it. Uninstall keeps the download cache and
the tool's own settings. These operations do not undo changes made by a CLI
to its own configuration.

To update the catalog, pull the checkout first. Review changes and run
the update command to rebuild installed packages at the catalog versions.

```bash
git -C ~/termuxforge pull --ff-only
tforge update --all
```

Use `tforge update opencode` to rebuild only OpenCode. Upstream versions
are pinned so a new release cannot silently receive a patch intended for a
different binary. If a CLI replaces itself, run `tforge repair` with its name.

## Runtime and privacy

- The default installation directory is `~/.local/share/termuxforge`.
  Set `TFORGE_HOME` to a separate private directory to isolate test builds.
- A session-local HTTP/CONNECT proxy listens on a random loopback port
  so Termux can handle DNS. Set `TFORGE_PROXY=0` to disable it.
- Codex reads Android's timezone data at install time. Run
  `tforge repair codex` after changing zones. The toolkit does not grant
  sandbox capabilities that Android lacks.
- Startup checks do not test account access, model responses or all commands.
  Review and redact errors before posting logs. Never upload your CLI home directory.

## Development

Run `node --test tests/*.test.mjs` for the offline tests. The release
catalog in [registry.json](registry.json) records the source URLs and
expected SHA-256 or SHA-512 digests. Codex uses a musl build. The other
tools use a private patched glibc runtime from
[freebuff-native](https://github.com/SehonYT/freebuff-native) and Debian
glibc 2.31. Antigravity uses the Linux ARM64 distribution from
[Google's installer](https://antigravity.google/docs/getting-started/).

This is an independent community project. Toolkit source is covered by
the [MIT license](LICENSE). Downloaded software retains its own terms.
No vendor CLI binaries or user configurations are included in this repository.
