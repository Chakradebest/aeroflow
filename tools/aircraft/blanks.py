"""Unpainted versions of the aircraft textures: only windows, doors, panel lines and dirt on white.

    python tools/aircraft/blanks.py

They come from the paint kits of the FlightGear projects, or from laying all their liveries over each other
and keeping the lightest value of every point: airlines differ, doors and windows don't. No airline's
artwork is left. Needs Pillow, NumPy and gimpformats. Writes to .aircraft-source/blank.
"""

import glob
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / ".aircraft-source"
OUT = SOURCE / "blank"
PROJECTS = json.loads((ROOT / "tools/aircraft/sources.json").read_text())["projects"]
Image.MAX_IMAGE_PIXELS = None


def folder(project):
    return SOURCE / "flightgear" / PROJECTS[project]["repo"].replace("/", "_")


def files(project, pattern):
    """Downloads what matches."""
    tree = json.loads(next(folder(project).glob("tree-*.json")).read_text("utf8"))["tree"]
    found = []
    for entry in tree:
        if entry["type"] == "blob" and re.search(pattern, entry["path"]):
            to = folder(project) / entry["path"]
            if not to.exists():
                to.parent.mkdir(parents=True, exist_ok=True)
                project_ = PROJECTS[project]
                url = f"https://raw.githubusercontent.com/{project_['repo']}/{project_['commit']}/{urllib.parse.quote(entry['path'])}"
                to.write_bytes(urllib.request.urlopen(url, timeout=180).read())
            found.append(to)
    return found


def rgb(path, size=None):
    image = Image.open(path).convert("RGBA")
    if size and image.size != size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    white = Image.new("RGBA", image.size, "white")
    white.alpha_composite(image)
    return np.asarray(white.convert("RGB"), np.float32) / 255


def lightest(paths):
    """Of all liveries at every point. The second lightest, so that one odd livery can't leave a hole."""
    size = max((Image.open(p).size for p in paths), key=lambda s: s[0])
    every = np.stack([rgb(p, size).min(axis=2) for p in paths])
    every.sort(axis=0)
    return every[-2] if len(paths) > 4 else every[-1]


def layers(path, names, colors=False):
    """Chosen layers of a paint kit over white."""
    from gimpformats.gimpXcfDocument import GimpDocument
    kit = GimpDocument(str(path))
    out = Image.new("RGBA", (kit.width, kit.height), "white")
    for layer in reversed(kit._layers):
        if not re.search(names, layer.name):
            continue
        full = Image.new("RGBA", out.size, (0, 0, 0, 0))
        full.paste(layer.image.convert("RGBA"), (getattr(layer, "xOffset", 0) or 0, getattr(layer, "yOffset", 0) or 0))
        share = layer.opacity if layer.opacity <= 1 else layer.opacity / 255
        if share < 1:
            full.putalpha(full.getchannel("A").point(lambda a, s=share: int(a * s)))
        out.alpha_composite(full)
    values = np.asarray(out.convert("RGB"), np.float32) / 255
    return values if colors else values.min(axis=2)


def save(name, values):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(values, 0, 1) * 255).astype(np.uint8)).save(OUT / f"{name}.png")
    print(name, values.shape[1], values.shape[0], round(float(values.mean()), 2), flush=True)


def main():
    save("white", np.ones((8, 8)))
    save("a320", lightest(files("a320", r"Liveries/(CFM|IAE|CFM-NEO|PW-NEO)/4k/\w+-fuselage\.png$")))
    save("a320-cfm", rgb(files("a320", r"CFM56-white\.png$")[0]).min(axis=2))
    save("a320-leap", rgb(files("a320", r"CFM-LEAP-white\.png$")[0]).min(axis=2))
    for kind in ("318", "319", "321"):
        save(f"a{kind}", layers(files("a320old", rf"Paintkit/a{kind}\.paintkit\.xcf$")[0], r"Universal"))
    for kind in ("8", "9", "10"):
        save(f"787-{kind}", layers(files("787", rf"Paintkit/787-{kind}\.xcf$")[0], r"^(?!Note|Background$|Paint|Dirt|.*stains|Transformation|Oil|.*weather|Outlines|Seems)"))
    for kind in ("7", "8", "9"):
        found = files("ngall", rf"Liveries-{kind}00/.*\.png$")
        save(f"737-{kind}00", lightest(found))
    # Real paint jobs of the A220, whose panel lines are the same.
    save("a220-100", lightest(files("a220", r"Liveries/CS100/(Bombardier|merlion|swiss)\.png$")))
    save("a220-300", rgb(files("a220", r"Liveries/CS300/BTI\.png$")[0]).min(axis=2))
    save("max", lightest(files("max", r"Liveries-9/\w[\w-]*\.png$")))
    save("max-engine", lightest(files("max", r"Liveries-engine/\w[\w-]*\.png$")))
    save("a330-200", rgb(files("a332", r"Models/243_blank\.png$")[0]).min(axis=2))
    save("a330-300", rgb(files("a333", r"Models/343_blank\.png$")[0]).min(axis=2))
    save("a340", layers(files("a343", r"Paintkit/A340-313X-paintkit\.xcf$")[0], r"Doors|Engines|Details"))
    save("a380", rgb(files("a380", r"Liveries/blank\.png$")[0]).min(axis=2))
    save("747-400", rgb(files("744", r"Liveries/BLANK\.png$")[0]).min(axis=2))
    marks = layers(files("748", r"747-8i_paintkit\.xcf$")[0], r"Doors|Windows", colors=True)
    save("747-8", np.where(marks.max(axis=2) - marks.min(axis=2) > 0.15, 1, marks.min(axis=2)))
    save("747-8-engine", rgb(files("748", r"VRG_turbofan_white\.png$")[0]).min(axis=2))
    save("757-200", layers(files("757", r"Models/paintkit-hd\.xcf$")[0], r"Taso|BLN"))
    save("757-300", layers(files("757", r"Models/paintkit-300-hd\.xcf$")[0], r"Doors|BLN"))
    save("767", rgb(files("767", r"Models/template\.png$")[0]).min(axis=2))
    save("atr", rgb(files("atr", r"Liveries/White\.png$")[0]).min(axis=2))
    # Doors are gray lines there, and all lettering is blue or red.
    kit = files("a350", r"Paintkit/a350xwb\.xcf$")[0]
    marks = layers(kit, r"^Taso #1$", colors=True)
    gray = marks.max(axis=2) - marks.min(axis=2) < 0.06
    save("a350", np.minimum(np.where(gray, marks.min(axis=2), 1), layers(kit, r"^a350xwb\.png #1$")))
    for kind in ("200ER", "200LR", "300ER"):
        skin = rgb(files("777", rf"Liveries-{kind}/AFR1blanc\.png$")[0])
        height, width = skin.shape[:2]
        # The only words on it.
        for top, bottom in ((0.09, 0.115), (0.195, 0.22), (0.595, 0.625), (0.73, 0.76)):
            skin[int(top * height):int(bottom * height), : int(0.75 * width)] = 1
        save(f"777-{kind}", skin.min(axis=2))
        save(f"777-{kind}-doors", rgb(files("777", rf"Liveries-{kind}/AFR4blanc\.png$")[0]).min(axis=2))
        save(f"777-{kind}-fin", rgb(files("777", rf"Liveries-{kind}/AFR5blanc\.png$")[0]).min(axis=2))
    # The only livery of the 717. Everything colorful goes, black lines and gray metal stay.
    one = rgb(files("717", r"Models/TRS\.png$")[0])
    colorful = one.max(axis=2) - one.min(axis=2)
    save("717", np.where(colorful > 0.09, 1.0, one.min(axis=2)))


main()
