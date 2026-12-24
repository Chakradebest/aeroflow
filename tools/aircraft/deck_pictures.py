"""Turns what cockpit.py worked out into the pictures of the flight decks: public/cabin/deck-<name>{,-light}.webp."""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
for path in sorted((ROOT / ".aircraft-source" / "baked").glob("deck-*.npz")):
    if sys.argv[1:] and path.stem[5:] not in sys.argv[1:]:
        continue
    data = np.load(path)
    color = data["color"] if data["film"] else data["color"][..., :3]
    out = ROOT / "public" / "cabin" / f"{path.stem}.webp"
    Image.fromarray(color).save(out, quality=82, method=5)
    Image.fromarray(data["light"]).save(out.with_name(f"{path.stem}-light.webp"), quality=88, method=5)
    print(path.stem, round(out.stat().st_size / 1e6, 2), "MB")
