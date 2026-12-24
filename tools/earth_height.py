"""Makes public/earth/height.png, the relief of the globe, from Terrain Tiles (see docs/PROVIDERS.md).

    python tools/earth_height.py

Needs Pillow and NumPy. The 256 tiles are kept in .earth-source/terrain, so running it again is quick.
"""

import io
import math
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ZOOM = 4
SIZE = (2048, 1024)
KEPT = Path(__file__).resolve().parents[1] / ".earth-source" / "terrain"
OUT = Path(__file__).resolve().parents[1] / "public" / "earth" / "height.png"


def tile(x, y):
    path = KEPT / f"{ZOOM}-{x}-{y}.png"
    if not path.exists():
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{x}/{y}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(urllib.request.urlopen(url, timeout=30).read())
        time.sleep(0.05)
    rgb = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"), np.float64)
    return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


count = 2**ZOOM
world = np.block([[tile(x, y) for x in range(count)] for y in range(count)])
n = world.shape[0]
width, height = SIZE
# From Mercator, in which the tiles are, to a plain grid of degrees. The poles repeat the last row.
lat = np.radians(90 - (np.arange(height * 2) + 0.5) / (height * 2) * 180)
limit = math.radians(85.05)
y = (1 - np.arcsinh(np.tan(np.clip(lat, -limit, limit))) / math.pi) / 2 * n - 0.5
low = np.clip(np.floor(y).astype(int), 0, n - 2)
share = (y - low)[:, None].clip(0, 1)
flat = world[low] * (1 - share) + world[low + 1] * share
# The tiles end at 85 degrees. Beyond that, the average of their last row.
for beyond, last in ((lat > limit, np.argmax(lat <= limit)), (lat < -limit, len(lat) - 1 - np.argmax(lat[::-1] >= -limit))):
    flat[beyond] = flat[last].mean()
# Only land stands out, and this curve keeps hills visible beside the Himalaya.
shade = (np.clip(flat, 0, 8000) / 8000) ** 0.68 * 255
Image.fromarray(shade.astype(np.uint8)).resize(SIZE, Image.Resampling.LANCZOS).save(OUT, optimize=True)
print(f"{OUT}: {OUT.stat().st_size // 1024} KB, highest {flat.max():.0f} m")
