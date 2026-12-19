"""Compare standalone patch sources without printing their contents."""
from pathlib import Path
import sys

home = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home()
packages = Path(__file__).resolve().parents[1] / "packages"
failed = False
for name in ("agy", "codex", "freebuff", "opencode"):
    src = home / (name + "-native")
    dest = packages / ("antigravity" if name == "agy" else name) / "native"
    if not src.is_dir():
        print(name, "standalone folder missing")
        failed = True
        continue
    sources = {f for folder in (src, src / "tests", src / "tools") for f in folder.glob("*")
               if f.is_file() and (f.suffix in {".sh", ".mjs", ".js", ".py", ".c", ".map"}
                                   or f.name in {"agy", "opencode", "LICENSE"})}
    if name == "agy":
        sources.add(src / "work/bash")
    exact = adapted = 0
    for f in sorted(sources):
        rel = f.relative_to(src)
        copy = dest / rel
        if name == "freebuff" and rel.parent == Path(".") and (dest / "tools/legacy" / rel).exists():
            copy = dest / "tools/legacy" / rel
        if not f.is_file() or not copy.is_file():
            print(name, rel, "missing")
            failed = True
        elif copy.read_bytes() == f.read_bytes():
            exact += 1
        else:
            print(name, rel, "differs")
            adapted += 1
            if not (copy.parent.name == "legacy" or
                    (name == "codex" and f.name in {"install-release.mjs", "wrapper.sh"})):
                failed = True
    print(name, exact, "identical,", adapted, "different")
sys.exit(int(failed))
