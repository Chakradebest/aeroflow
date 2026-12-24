"""Makes the Earth pictures in public/earth from their originals.

Needs Python with Pillow and NumPy, and the originals in .earth-source (see ASSETS.md):
    python tools/earth_textures.py
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = 21600 * 10800
ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / ".earth-source"
TARGET = ROOT / "public" / "earth"
SIZE = (8192, 4096)


def fitted(name: str, mode: str) -> Image.Image:
    with Image.open(SOURCE / name) as picture:
        picture = picture.convert(mode)
        return picture if picture.size == SIZE else picture.resize(SIZE, Image.Resampling.LANCZOS)


def day() -> None:
    # Scaling down softens a little. This restores the edge without adding halos.
    picture = fitted("day.jpg", "RGB").filter(ImageFilter.UnsharpMask(1.1, 55, 2))
    picture.save(TARGET / "day.webp", quality=88, method=4)


def lights() -> None:
    """Only the lamps: they are warm, while land, ice and sea at night are blue or gray."""
    picture = np.asarray(fitted("night.jpg", "RGB"), dtype=np.float32) / 255
    red, green, blue = picture[..., 0], picture[..., 1], picture[..., 2]
    warmth = np.clip((red - blue * 0.92) / 0.3, 0, 1)
    bright = np.clip((np.maximum(red, green) - 0.18) / 0.82, 0, 1) ** 1.7
    # Centers of large cities are white rather than warm.
    white = np.clip((np.minimum(red, green) - 0.62) / 0.25, 0, 1)
    lamps = np.maximum(bright * warmth, bright * white)
    # Snow and ice near the poles are bright as well, but nobody lives there.
    rows = np.abs(np.linspace(90, -90, SIZE[1]))[:, None]
    lamps *= np.clip((72 - rows) / 3, 0, 1)
    lamps[int(SIZE[1] * (90 + 57) / 180):] = 0
    Image.fromarray((lamps * 255).astype(np.uint8), "L").save(
        TARGET / "lights.webp", quality=88, method=4
    )


def water() -> None:
    """Where the sea is, for its reflections: blue in this picture, and nothing else is."""
    picture = np.asarray(fitted("day.jpg", "RGB"), dtype=np.float32) / 255
    red, green, blue = picture[..., 0], picture[..., 1], picture[..., 2]
    sea = np.clip((blue - np.maximum(red, green * 0.85) - 0.02) / 0.06, 0, 1)
    mask = Image.fromarray((sea * 255).astype(np.uint8), "L").filter(ImageFilter.MedianFilter(3))
    mask.resize((4096, 2048), Image.Resampling.BOX).save(TARGET / "water.webp", quality=80, method=4)


def clouds() -> None:
    fitted("clouds.jpg", "L").save(TARGET / "clouds.webp", quality=84, method=4)


if __name__ == "__main__":
    TARGET.mkdir(parents=True, exist_ok=True)
    wanted = sys.argv[1:]
    for make in (day, lights, water, clouds):
        if not wanted or make.__name__ in wanted:
            make()
            print(make.__name__)
