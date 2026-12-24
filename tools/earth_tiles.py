"""Cuts the built-in Earth into squares, so that the close-up globe is complete at once and offline.

    python tools/earth_tiles.py

Makes public/earth/tiles/<level>/<x>/<y>.webp from NASA's Blue Marble (.earth-source/day.jpg, 21600 by 10800),
512 dots a square and 16384 around the Earth, and public/earth/relief.webp from Terrain Tiles
(.earth-source/terrain, see earth_height.py): heights in steps of 4 m, 2048 dots around the Earth in Mercator.
"""

import io
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = 21600 * 10800
ROOT = Path(__file__).resolve().parents[1]
SOURCE, OUT = ROOT / ".earth-source", ROOT / "public" / "earth"
FINEST = 4


def pictures():
    shutil.rmtree(OUT / "tiles", ignore_errors=True)
    whole = Image.open(SOURCE / "day.jpg").convert("RGB")
    total = 0
    for level in range(FINEST, -1, -1):
        rows = 2**level
        # Scaling down softens a little. This restores the edge without adding halos.
        whole = whole.resize((rows * 1024, rows * 512), Image.Resampling.LANCZOS).filter(ImageFilter.UnsharpMask(0.9, 45, 2))
        for x in range(rows * 2):
            folder = OUT / "tiles" / str(level) / str(x)
            folder.mkdir(parents=True, exist_ok=True)
            for y in range(rows):
                path = folder / f"{y}.webp"
                whole.crop((x * 512, y * 512, x * 512 + 512, y * 512 + 512)).save(path, quality=82, method=6)
                total += path.stat().st_size
    print(f"pictures: {total / 1e6:.1f} MB")


def relief():
    def tile(x, y):
        rgb = np.asarray(Image.open(io.BytesIO((SOURCE / "terrain" / f"4-{x}-{y}.png").read_bytes())).convert("RGB"), np.float64)
        return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

    world = np.block([[tile(x, y) for x in range(16)] for y in range(16)])
    small = np.maximum(world, 0).reshape(2048, 2, 2048, 2).mean((1, 3))
    steps = np.round(small / 4).astype(np.uint16)
    made = np.stack([steps >> 8, steps & 255, np.zeros_like(steps)], -1).astype(np.uint8)
    Image.fromarray(made, "RGB").save(OUT / "relief.webp", lossless=True, method=6, exact=True)
    print(f"relief: {(OUT / 'relief.webp').stat().st_size / 1e6:.1f} MB")


pictures()
relief()
