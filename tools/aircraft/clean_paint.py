"""Paints over the maker's name on the fuselage of the 777, which came with the open model: `python tools/aircraft/clean_paint.py`.

Run it after paint.py. It is a trademark, and in the way of the airline's own name.
"""
from pathlib import Path
import numpy as np
from PIL import Image

PAINT = Path(__file__).resolve().parents[2] / "public" / "aircraft" / "paint"
for file in sorted(PAINT.glob("777-*-hull.webp")):
    image = np.asarray(Image.open(file).convert("RGB")).astype(float)
    height, width = image.shape[:2]
    letters = np.zeros((height, width), bool)
    # In shares of the picture, which is laid out alike for all of them. A door begins just below the first word.
    for left, right, top, bottom in ((0.852, 0.893, 0.186, 0.2215), (0.893, 0.971, 0.186, 0.2285)):
        part = np.s_[round(top * height):round(bottom * height), round(left * width):round(right * width)]
        letters[part] = image[part].max(2) < 62
    unknown = letters.copy()
    for dy in range(-5, 6):
        for dx in range(-5, 6):
            unknown |= np.roll(np.roll(letters, dy, 0), dx, 1)
    # What lies around the letters grows over them.
    while unknown.any():
        total, count = np.zeros_like(image), np.zeros((height, width))
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            known = ~np.roll(np.roll(unknown, dy, 0), dx, 1)
            total += np.roll(np.roll(image, dy, 0), dx, 1) * known[..., None]
            count += known
        edge = unknown & (count > 0)
        image[edge] = total[edge] / count[edge][:, None]
        unknown &= ~edge
    Image.fromarray(image.round().astype(np.uint8)).save(file, quality=86, method=5)
    print(file.name, int(letters.sum()))
