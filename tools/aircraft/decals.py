"""Makes the airlines' names and emblems ready for painting: tools/aircraft/logos/*.svg -> .aircraft-source/decals/*.png

    python tools/aircraft/decals.py

The logos come from Wikimedia Commons, where they are in the public domain because they are too simple for copyright
(ASSETS.md lists each). They remain trademarks of the airlines, and show here only whose aircraft it is. The files
named `drawn-` were drawn for AeroFlow after photographs. A browser turns them into pictures with transparency.
"""

import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import label

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / ".aircraft-source" / "decals"
EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"


def raw(name, width=2200, height=2200):
    """An SVG as numbers from 0 to 1: red, green, blue, and how much there is."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        page, shot = Path(folder) / "page.html", Path(folder) / "shot.png"
        address = (HERE / "logos" / f"{name}.svg").as_uri()
        page.write_text(f'<body style="margin:0"><img src="{address}" style="width:{width}px;height:{height}px;object-fit:contain">')
        subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--allow-file-access-from-files", f"--user-data-dir={folder}/profile", "--default-background-color=00000000",
                        "--virtual-time-budget=3000", f"--window-size={width},{height}", f"--screenshot={shot}", page.as_uri()], check=True, capture_output=True, timeout=90)
        return trim(np.asarray(Image.open(shot).convert("RGBA"), np.float32) / 255)


def trim(a):
    rows, columns = np.nonzero(a[..., 3].max(1) > 0.03)[0], np.nonzero(a[..., 3].max(0) > 0.03)[0]
    return a[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1]


def cut(a, x0=0.0, x1=1.0, y0=0.0, y1=1.0):
    h, w = a.shape[:2]
    return trim(a[int(h * y0):int(h * y1), int(w * x0):int(w * x1)])


def only(a, wanted):
    """The separate pieces whose middle (from 0 to 1) is wanted."""
    pieces, count = label(a[..., 3] > 0.03, np.ones((3, 3)))
    out = a.copy()
    for one in range(1, count + 1):
        rows, columns = np.nonzero(pieces == one)
        if not wanted(columns.mean() / a.shape[1], rows.mean() / a.shape[0]):
            out[rows, columns, 3] = 0
    return trim(out)


def dyed(a, tone):
    out = a.copy()
    out[..., :3] = [int(tone[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return out


def beside(*parts):
    """From left to right: pictures, their height as a part of the tallest, where they stand (0 at the foot), gap after."""
    tall = 700
    made, x = [], 0
    for a, high, foot, gap in parts:
        size = (max(1, int(a.shape[1] * tall * high / a.shape[0])), int(tall * high))
        made.append((np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize(size, Image.LANCZOS), np.float32) / 255, x, foot))
        x += size[0] + int(gap * tall)
    canvas = np.zeros((tall, x, 4), np.float32)
    for a, left, foot in made:
        top = tall - a.shape[0] - int(foot * tall)
        canvas[top:top + a.shape[0], left:left + a.shape[1]] = a
    return trim(canvas)


def dot(tone):
    y, x = np.mgrid[-1:1:200j, -1:1:200j]
    a = np.ones((200, 200, 4), np.float32)
    a[..., 3] = np.clip((1 - np.hypot(x, y)) * 60, 0, 1)
    return dyed(a, tone)


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    def save(name, left, right=None):
        """As seen from the left, with the nose at the left. From the right it reads the same, unless told otherwise."""
        for side, a in (("left", left), ("right", left if right is None else right)):
            Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(OUT / f"{name}-{side}.png")

    def facing(name, a, nose="left"):
        """An emblem that looks ahead on both sides."""
        save(name, *((a, a[:, ::-1]) if nose == "left" else (a[:, ::-1], a)))

    klm = raw("KLM_logo")
    save("klm-white", dyed(klm, "#ffffff"))
    save("klm-blue", dyed(klm, "#00a1de"))
    save("airfrance", cut(raw("Air_France_Logo"), 0, 0.865))
    save("delta", only(raw("Delta_logo"), lambda x, y: not (0.18 < x < 0.22 and y > 0.7)))
    india = raw("Air_India_2023")
    india[..., 3] *= (india[..., 1] < 0.4) & (india[..., 0] > 0.5)
    save("airindia", only(india, lambda x, y: y > 0.4))
    save("singapore", dyed(cut(raw("Singapore_Airlines_Logo"), 0, 1, 0, 0.8), "#1a2a5e"))
    facing("bird", raw("drawn-singapore-bird"), "right")
    emirates = raw("Emirates_Logo")
    save("emirates", dyed(only(cut(emirates, 0, 1, 0.70, 1), lambda x, y: not (x > 0.48 and y < 0.12)), "#a98a3f"))
    save("emirates-arabic", dyed(raw("arabic-emirates"), "#7d6a3c"))
    save("emirates-engine", dyed(cut(emirates, 0, 1, 0, 0.695), "#c8202f"))
    symbol, word = raw("drawn-american-symbol"), dyed(cut(raw("American_Airlines_wordmark_2013"), 0, 0.548), "#4b5a68")
    save("american", word)
    facing("american-symbol", symbol)
    save("lufthansa", cut(raw("Lufthansa_Logo_2018"), 0.24, 1))
    facing("crane", dyed(raw("Lufthansa_Logo_2018_crane"), "#ffffff"), "right")
    logo = only(raw("Corendon_Airlines_Logo_2017"), lambda x, y: x < 0.24 or y < 0.75)
    star, word = only(logo, lambda x, y: x < 0.28 and not (x > 0.24 and y > 0.45 and x > 0.262)), only(logo, lambda x, y: x >= 0.28)
    white = lambda a: dyed(a, "#ffffff")
    save("corendon", beside((star, 1, 0, 0.05), (word, 0.62, 0.12, 0)), beside((word, 0.62, 0.12, 0.05), (star, 1, 0, 0)))
    save("corendon-fin", beside((white(star), 1, 0, 0.05), (white(word), 0.62, 0.12, 0)), beside((white(word), 0.62, 0.12, 0.05), (white(star), 1, 0, 0)))
    save("corendon-dutch", beside((dyed(word, "#e4261b"), 1, 0, 0.08), (dot("#f8c91a"), 0.34, 0.05, 0)))
    save("corendon-dutch-fin", beside((dot("#f8c91a"), 0.40, 0.05, 0.08), (white(word), 1, 0, 0)))
    tui = raw("TUI_Logo_2016")
    save("tui", cut(tui, 0.60, 1))
    save("smile", cut(tui, 0, 0.57))
    save("indigo", raw("IndiGo_Airlines_logo"))
    print("made", len(list(OUT.glob("*.png"))), "decals")


if __name__ == "__main__":
    main()
