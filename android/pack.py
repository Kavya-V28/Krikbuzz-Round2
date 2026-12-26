"""Append Android assets with canonical slash paths on Windows."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(sys.argv[1])
with ZipFile(root / "unsigned.apk", "a", compression=ZIP_DEFLATED) as bundle:
    bundle.write(root / "dex/classes.dex", "classes.dex")
    for item in sorted((root / "assets/web").rglob("*")):
        if item.is_file() and item.name != "sw.js":
            bundle.write(item, item.relative_to(root).as_posix())
