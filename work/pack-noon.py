from zipfile import ZipFile, ZIP_DEFLATED
from pathlib import Path
import json
out=Path("outputs")
folder=out/"扩展版"
files=list(sorted(folder.iterdir()))
assert sorted(x.name for x in files)==['action.js','assistant.js','manifest.json']
version=json.loads((folder/"manifest.json").read_text(encoding="utf-8"))["version"]
archive=Path("work")/f"build-{version}.zip"
with ZipFile(archive,"w",compression=ZIP_DEFLATED) as z:
    for f in files:z.write(f,f.relative_to(out).as_posix())
with ZipFile(archive,"r") as z:
    assert z.testzip() is None
    for f in files: assert z.read(f.relative_to(out).as_posix())==f.read_bytes()
    print(json.loads(z.read("扩展版/manifest.json"))["version"],z.namelist())
dest=out/"扩展版.zip"
dest.write_bytes(archive.read_bytes())
assert dest.read_bytes()==archive.read_bytes()
