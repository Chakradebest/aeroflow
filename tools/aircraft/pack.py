"""Packs what the aircraft are made from into archives for GitHub: python tools/aircraft/pack.py <folder>.

docs/DEVELOPING.md says how they are used. Places are kept to 2 mm, and directions, which nothing reads any more,
are left out. That makes them five times smaller.
"""
import sys
import tarfile
import zipfile
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]


def small(file):
    data = dict(np.load(file))
    # Flight decks are kept as they are.
    if "place" in data:
        data.pop("normal", None)
        # Dots that belong to nothing have no place.
        steps = np.round(np.nan_to_num(data.pop("place")) * 512).astype(np.int32)
        # Steps from dot to dot repeat, which packs far better than the places themselves.
        steps[:, 1:] -= steps[:, :-1].copy()
        data["place_steps"] = steps
    out = BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_LZMA) as pack:
        for name, value in data.items():
            made = BytesIO()
            np.lib.format.write_array(made, value)
            pack.writestr(f"{name}.npy", made.getvalue())
    return file.name, out.getvalue()


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.mkdir(parents=True, exist_ok=True)
    baked = sorted((ROOT / ".aircraft-source" / "baked").glob("*.npz"))
    with tarfile.open(target / "aircraft-baked.tar", "w") as pack, ProcessPoolExecutor(6) as pool:
        for name, data in pool.map(small, baked):
            info = tarfile.TarInfo(f".aircraft-source/baked/{name}")
            info.size = len(data)
            pack.addfile(info, BytesIO(data))
            print(name, len(data) // 1000, "kB", flush=True)
    with tarfile.open(target / "aircraft-models.tar.xz", "w:xz") as pack:
        for name in ("open", "outline", "blank", "kits"):
            pack.add(ROOT / ".aircraft-source" / name, f".aircraft-source/{name}")
    with tarfile.open(target / "earth-and-airports.tar", "w") as pack:
        for name in (".earth-source", ".airport-source"):
            pack.add(ROOT / name, name)
