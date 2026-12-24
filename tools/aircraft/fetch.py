"""Downloads the open aircraft models that AeroFlow's are made from, with their textures.

    python tools/aircraft/fetch.py [type ...]

They are part of FlightGear projects on GitHub, all under the GPL. sources.json says which file of which
project belongs to which type, and pins the version. Everything lands in .aircraft-source/flightgear.
"""

import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KEPT = ROOT / ".aircraft-source" / "flightgear"
SOURCES = json.loads((Path(__file__).parent / "sources.json").read_text())
trees = {}


def tree(repo, commit):
    if repo not in trees:
        kept = KEPT / repo.replace("/", "_") / f"tree-{commit[:10]}.json"
        if not kept.exists():
            kept.parent.mkdir(parents=True, exist_ok=True)
            kept.write_bytes(subprocess.run(["gh", "api", f"repos/{repo}/git/trees/{commit}?recursive=1"], capture_output=True, check=True).stdout)
        trees[repo] = [e["path"] for e in json.loads(kept.read_text("utf8"))["tree"] if e["type"] == "blob"]
    return trees[repo]


def load(repo, commit, path):
    to = KEPT / repo.replace("/", "_") / path
    if not to.exists():
        to.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://raw.githubusercontent.com/{repo}/{commit}/{urllib.parse.quote(path)}"
        to.write_bytes(urllib.request.urlopen(url, timeout=120).read())
    return to


def main():
    wanted = sys.argv[1:]
    for project, entry in SOURCES["projects"].items():
        repo, commit = entry["repo"], entry["commit"]
        files = {f for name, t in SOURCES["types"].items() if not wanted or name in wanted
                 for part in t["parts"] if part["project"] == project for f in [part["file"]]}
        for file in sorted(files):
            model = load(repo, commit, file)
            folder = Path(file).parent
            names = set(re.findall(r'^texture "([^"]+)"', model.read_text("latin1"), re.M))
            for name in sorted(names):
                near = (folder / name).as_posix()
                every = tree(repo, commit)
                hits = [p for p in every if p == near] or [p for p in every if p.lower().endswith("/" + Path(name.replace("\\", "/")).name.lower())]
                if hits:
                    load(repo, commit, min(hits, key=len))
                else:
                    print(f"  {project}: no texture {name}")
            print(project, file, len(names), "textures", flush=True)


if __name__ == "__main__":
    main()
