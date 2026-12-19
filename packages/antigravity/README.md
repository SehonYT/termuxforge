# Antigravity for Termux

Install with `tforge install agy`. Launch with `agy` and check for new releases
with `agy update`. Use `agy changelog` for a local startup check.

The [native source](native) includes the original launcher, binary and runtime
patchers, proxy, shell helper, OAuth URL extractor and diagnostic sources.
The managed installer downloads the official CLI separately and stages updates
outside the active build. TermuxForge keeps a verified rollback copy.

Use `agy extract-url FILE` to reconstruct a wrapped Google sign-in link from
your own terminal capture. Keep the capture and the resulting URL private.
