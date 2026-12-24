"""Paints the aircraft: public/aircraft/paint/<type>-<airline>-{hull,parts}.webp.

    python tools/aircraft/paint.py [type or type-airline ...]

build.py has worked out where every point of the two pictures is on the aircraft. Here each airline's colors are
laid over them, following photographs of its aircraft (Wikimedia Commons, looked at, not copied). Names and emblems
are the airlines' own, made ready by decals.py, at the place and size that photographs show. Lines, windows and doors
come from the open models.
Registrations are ones that such an aircraft of that airline carries or carried. Where none is known for sure,
there is none.
"""

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, grey_closing, map_coordinates, zoom
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
BAKED, OUT = ROOT / ".aircraft-source" / "baked", ROOT / "public" / "aircraft" / "paint"
BODY, WING, HSTAB, FIN, ENGINE, WINGLET, GLASS, FAN = range(8)
SAME = {"A321-100": "A321-200", "A321XLR": "A321neo", "A350-900ULR": "A350-900", "737-900ER": "737-900"}


def rgb(text):
    return np.array([int(text[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


WHITE, GREY, WING_GREY, METAL = rgb("#f1f2f3"), rgb("#cfd3d6"), rgb("#b9bec3"), rgb("#c9ccd0")


# Lettering that the open models have as lines: from, to, in meters behind the nose and in fuselage radii.
CLEAN = {
    "a350-900": [(12, 26, -1.0, -0.12)], "a350-1000": [(12, 30, -1.0, -0.12)],
    "777-200er": [(46.5, 50.6, 0.42, 1.0)], "777-200lr": [(46.5, 50.6, 0.42, 1.0)], "777-300er": [(56.5, 61, 0.42, 1.0)],
    "a220-100": [(6, 9.3, -0.4, 0.2), (9.4, 10.9, -0.3, 0.6), (21.6, 23.2, -0.3, 0.6)],
    "a220-300": [(6, 11, -0.4, 0.2), (11.3, 12.9, -0.3, 0.6), (23.5, 26.8, -0.3, 0.6), (7.5, 11.5, 0.45, 0.95)],
    # The windows of the 767 are of glass. The painted ones beside them are left over.
    "767-300er": [(6.7, 41, 0.02, 0.62)], "767-400er": [(6.7, 47.5, 0.02, 0.62)],
}


def baked(name):
    data = dict(np.load(BAKED / f"{name}.npz"))
    if "place_steps" in data:
        # As pack.py keeps it.
        data["place"] = (np.cumsum(data.pop("place_steps"), axis=1) / 512).astype(np.float32)
    return data


FINER = 2
FONTS = Path("C:/Windows/Fonts")

# Where names and emblems stand on the fuselage: which, start and length as parts of the fuselage, and the height of
# their middle above the windows as a part of its radius. "Royal Dutch Airlines" is plain type.
NAMES = {
    "KL": [("klm-white", 0.143, 0.050, 0.47), (("Royal Dutch Airlines", "arial", "#ffffff"), 0.200, 0.080, 0.36)],
    "AF": [("airfrance", 0.122, 0.255, 0.37)],
    "DL": [("delta", 0.128, 0.142, 0.38)],
    "AI": [("airindia", 0.118, 0.300, 0.08)],
    "SQ": [("singapore", 0.130, 0.290, 0.47)],
    "EK": [("emirates", 0.150, 0.232, 0.06), ("emirates-arabic", 0.398, 0.072, 0.36)],
    "AA": [("american-symbol", 0.166, 0.043, 0.06), ("american", 0.220, 0.212, 0.06)],
    "LH": [("lufthansa", 0.112, 0.128, 0.36)],
    "XC": [("corendon", 0.115, 0.215, 0.12)],
    "CD": [("corendon-dutch", 0.150, 0.235, 0.06)],
    "OR": [("tui", 0.145, 0.074, 0.24)],
    "BY": [("tui", 0.145, 0.074, 0.24)],
    "6E": [("indigo", 0.120, 0.150, 0.12)],
}
# On the fin: which, where its middle is from the front edge to the rear one and from foot to top, how long
# it is as a part of the height of the fin, and whether it climbs along the front edge.
FINS = {
    "KL": ("klm-blue", 0.50, 0.36, 0.52, False),
    "LH": ("crane", 0.47, 0.37, 0.43, False),
    "SQ": ("bird", 0.40, 0.43, 0.60, False),
    "OR": ("smile", 0.50, 0.42, 0.44, False),
    "BY": ("smile", 0.50, 0.42, 0.44, False),
    "XC": ("corendon-fin", 0.50, 0.50, 0.92, True),
    "CD": ("corendon-dutch-fin", 0.50, 0.55, 0.98, True),
    "6E": ("indigo", 0.33, 0.74, 0.42, True),
}
# On the outer side of the engines: which, and how high it is as a part of their height.
ENGINES = {"KL": ("klm-blue", 0.20), "EK": ("emirates-engine", 0.42)}
MARKS = {
    "KL": {"737-700": "PH-BGD", "737-800": "PH-BXA", "737-900": "PH-BXO", "777-200er": "PH-BQA", "777-300er": "PH-BVA", "787-9": "PH-BHA", "787-10": "PH-BKA", "a330-200": "PH-AOA", "a330-300": "PH-AKA", "a321neo": "PH-AXA"},
    "AF": {"a318-100": "F-GUGA", "a319-100": "F-GRHB", "a320-200": "F-GKXA", "a321-200": "F-GTAD", "a220-300": "F-HZUA", "a330-200": "F-GZCA", "a350-900": "F-HTYA", "777-200er": "F-GSPA", "777-300er": "F-GSQA", "787-9": "F-HRBA"},
    "DL": {"a220-100": "N101DU", "a220-300": "N301DU", "a319-100": "N301NB", "a321-200": "N301DN", "a321neo": "N501DA", "a330-200": "N851NW", "a330-300": "N801NW", "a330-900": "N401DZ", "a350-900": "N501DN", "737-800": "N371DA", "737-900": "N801DZ", "757-300": "N581NW", "767-400er": "N825MH"},
    "EK": {"777-300er": "A6-ENA", "777-200lr": "A6-EWA", "a380-800": "A6-EDA", "a350-900": "A6-EXA"},
    "SQ": {"a350-900": "9V-SMA", "a380-800": "9V-SKA", "777-300er": "9V-SWA", "787-10": "9V-SCA", "737-max-8": "9V-MBA"},
    "LH": {"a319-100": "D-AILA", "a320-200": "D-AIZA", "a320neo": "D-AINA", "a321-200": "D-AIRA", "a321neo": "D-AIEA", "a330-300": "D-AIKA", "a340-300": "D-AIGL", "a350-900": "D-AIXA", "747-8i": "D-ABYA", "a380-800": "D-AIMA", "787-9": "D-ABPA"},
    "AI": {"a350-900": "VT-JRA", "777-300er": "VT-ALJ", "787-8": "VT-ANA"},
}


def lettering(text, face, space, height=160):
    """Text as a picture of how much paint there is."""
    font = ImageFont.truetype(str(FONTS / f"{face}.ttf"), height)
    x, at = 0.0, []
    for one in text:
        at.append(x)
        x += font.getlength(one) + space * height
    image = Image.new("L", (int(x) + height, height * 2))
    pen = ImageDraw.Draw(image)
    for one, left in zip(text, at):
        pen.text((height // 2 + left, height // 4), one, font=font, fill=255)
    return np.asarray(image.crop(image.getbbox()), np.float32) / 255


DECALS = {}


def decal(what, side):
    """A name or an emblem as numbers from 0 to 1: red, green, blue, and how much paint there is."""
    if isinstance(what, tuple):
        mask = lettering(what[0], what[1], 0.0)
        return np.dstack([np.broadcast_to(rgb(what[2]), (*mask.shape, 3)), mask])
    if (what, side) not in DECALS:
        image = Image.open(BAKED.parent / "decals" / f"{what}-{side}.png")
        image.thumbnail((1500, 700), Image.LANCZOS)
        a = np.asarray(image, np.float32) / 255
        # Under what is transparent the color goes on, or edges would be dark.
        near = distance_transform_edt(a[..., 3] < 0.5, return_distances=False, return_indices=True)
        a = a.copy()
        a[..., :3] = a[..., :3][tuple(near)]
        DECALS[what, side] = np.pad(a, ((2, 2), (2, 2), (0, 0)))
    return DECALS[what, side]


def lay(color, image, near, row, column, step):
    """Lays a picture over the color. Several looks for each dot, or thin strokes would break."""
    if not near.any():
        return color
    found = np.zeros((int(near.sum()), 4), np.float32)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            much = map_coordinates(image[..., 3], [row[near] + a * step, column[near] + b * step], order=1)
            for k in range(3):
                found[:, k] += much * map_coordinates(image[..., k], [row[near] + a * step, column[near] + b * step], order=0, mode="nearest")
            found[:, 3] += much
    color = np.array(color)
    share = found[:, 3:] / 9
    color[near] = color[near] * (1 - share) + found[:, :3] / 9
    return color


def write(craft, p, color, what, start, length, middle):
    """Writes on both sides of the fuselage, each to be read from its own side. All in meters, `middle` in height."""
    for side, here in (("left", p["y"] > 0), ("right", p["y"] <= 0)):
        color = write_side(craft, p, color, decal(what, side), start, length, middle, here)
    return color


def write_side(craft, p, color, image, start, length, middle, here):
    rows, columns = image.shape[:2]
    tall = length * rows / columns
    z0 = np.clip((middle - craft.axis_z) / craft.radius, -0.95, 0.95)
    # Along the curve of the skin, so that letters aren't stretched where it bends away.
    round_ = np.arctan2(p["z"] - craft.axis_z, np.abs(p["y"])) * craft.radius
    up = round_ - np.arcsin(z0) * craft.radius
    # The nose is at the left of those who look at the left side, and at the right of the others.
    along_ = np.where(p["y"] > 0, p["s"] - start, start + length - p["s"])
    row, column = (0.5 - up / tall) * rows, along_ / length * columns
    near = (row > -1) & (row < rows) & (column > -1) & (column < columns) & (p["kind"] == BODY) & here
    return lay(color, image, near, row, column, columns / length / p["density"] / 3)


def write_engines(p, color, what, high):
    """On the side of each engine that faces away from the fuselage."""
    engine = p["kind"] == ENGINE
    if not engine.any():
        return color
    away = np.abs(p["y"])
    far = away[engine]
    cuts = [0.0, (far.min() + far.max()) / 2, 1e9] if np.ptp(far) > 9 else [0.0, 1e9]
    for a, b in zip(cuts[:-1], cuts[1:]):
        for side, sign in (("left", 1), ("right", -1)):
            one = engine & (away >= a) & (away < b) & (p["y"] * sign > 0)
            if one.sum() < 200:
                continue
            s, y, z = p["s"][one], away[one], p["z"][one]
            front = np.percentile(s, 0.5)
            ring = s < front + 1.6
            middle_y, middle_z = (y[ring].min() + y[ring].max()) / 2, (z[ring].min() + z[ring].max()) / 2
            tall = np.ptp(z[ring])
            image = decal(what, side)
            rows, columns = image.shape[:2]
            size = high * tall
            length = size * columns / rows
            ahead = (p["s"] - front - 0.36 * tall) * sign
            row, column = (0.5 - (p["z"] - middle_z - 0.03 * tall) / size) * rows, ahead / length * columns + (0 if sign > 0 else columns)
            near = one & (away > middle_y) & (row > -1) & (row < rows) & (column > -1) & (column < columns)
            color = lay(color, image, near, row, column, columns / length / p["density"] / 3)
    return color


def write_fin(craft, p, color, what, back, high, long, climbs):
    for side, here in (("left", p["y"] > 0), ("right", p["y"] <= 0)):
        color = write_fin_side(craft, p, color, decal(what, side), back, high, long, climbs, here)
    return color


def write_fin_side(craft, p, color, image, back, high, long, climbs, here):
    rows, columns = image.shape[:2]
    tall = craft.fin_high - craft.fin_low
    z0 = craft.fin_low + high * tall
    front, rear = (np.interp(z0, craft.fin_level, v) for v in (craft.fin_front, craft.fin_back))
    s0 = front + (rear - front) * back
    ahead, up = (p["s"] - s0) * np.where(p["y"] > 0, 1, -1), p["z"] - z0
    if climbs:
        # Along the lean of the front edge, reading upward. On the right side the lean goes the other way.
        lean = np.arctan2(1.0, craft.fin_lean)
        side = np.where(p["y"] > 0, 1, -1)
        turn = np.where(side > 0, lean, -(np.pi - (np.pi - lean)))
        x, y = ahead * np.cos(turn) + up * np.sin(turn), -ahead * np.sin(turn) + up * np.cos(turn)
        x, y = np.where(side > 0, x, x), y
    else:
        x, y = ahead, up
    length = long * tall
    high_ = length * rows / columns
    row, column = (0.5 - y / high_) * rows, (0.5 + x / length) * columns
    near = (row > -1) & (row < rows) & (column > -1) & (column < columns) & (p["kind"] == FIN) & here
    return lay(color, image, near, row, column, columns / length / p["density"] / 3)


class Craft:
    """What a livery can ask about each point: all in meters, or as a part of something."""

    def __init__(self, file):
        self.file, self.pictures = file, {}
        hull = baked(f"{file}-hull")
        self.at, self.middle, self.half, self.wide = hull["axis"]
        _, self.axis_z, self.radius, self.radius_y = hull["about"]
        self.nose, self.long = self.at[-1], self.at[-1] - self.at[0]
        for label in ("hull", "parts"):
            self.pictures[label] = self.read(file, label)
        hull = self.pictures["hull"]
        for a, b, low, high in CLEAN.get(file, []):
            hull["detail"][(hull["s"] > a) & (hull["s"] < b) & (hull["t"] > low) & (hull["t"] < high)] = 1
        if file == "747-8i":
            # Its windshield is painted on, and too large to pass for a window by itself.
            hull["detail"][(hull["s"] < 8) & (hull["t"] > 0.4) & (hull["light"] < 0.4)] = 0
        self.fin_shape()
        self.window_line()
        self.between()
        self.mask = None
        if file.startswith("a350") or file == "a330-900":
            p = self.pictures["parts"]
            pane = (p["kind"] == GLASS) & (p["s"] < 5.5) & (p["t"] > 0.1)
            if file == "a330-900":
                p = self.pictures["hull"]
                pane = (p["kind"] == BODY) & (p["s"] < 4.6) & (p["t"] > 0.15) & (p["light"] < 0.35)
            self.mask = cKDTree(np.column_stack([p[k][pane] for k in ("s", "y", "z")])) if pane.sum() > 50 else None
        # The foot of the fin is where the roof ends, whatever the model calls it.
        for p in self.pictures.values():
            foot = (p["s"] > self.fin_root - self.radius * 3) & (np.abs(p["y"]) < self.radius * 0.4)
            p["kind"][(p["kind"] == BODY) & foot & (p["t"] > 1.05)] = FIN
            p["kind"][(p["kind"] == FIN) & (p["t"] < 1.05) & (np.abs(p["y"]) > self.radius * 0.12)] = BODY

    def read(self, file, label):
        data = baked(f"{file}-{label}")
        kind = data["kind"]
        # Points between the parts take after the nearest one, so that no seams show from afar.
        empty = kind == 255
        near = distance_transform_edt(empty, return_distances=False, return_indices=True)
        place, color, shade = (data[k][tuple(near)].astype(np.float32) for k in ("place", "color", "shade"))
        kind = kind[tuple(near)]
        if label == "hull":
            # Letters need more dots than the bake has.
            place = np.stack([zoom(place[..., k], FINER, order=1, grid_mode=True, mode="nearest") for k in range(3)], -1)
            color = np.stack([zoom(color[..., k], FINER, order=1, grid_mode=True, mode="nearest") for k in range(4)], -1)
            shade = zoom(shade, FINER, order=1, grid_mode=True, mode="nearest")
            kind = np.repeat(np.repeat(kind, FINER, 0), FINER, 1)
        if file == "777-200lr" and label == "parts":
            # Wing and flaps lie on each other in this one, which looks like shadow.
            shade = np.where((kind == WING) | (kind == HSTAB), np.maximum(shade, 200), shade)
        if file.startswith("a220"):
            # Here the winglets are one piece with the wing.
            kind[(kind == WING) & (np.abs(place[..., 1]) > 16.05)] = WINGLET
        light = color[..., :3].mean(-1) / 255 * (color[..., 3] / 255) + (1 - color[..., 3] / 255) * 0.1
        density = kind.shape[1] / self.long if label == "hull" else 45
        # Only small dark things are windows, doors and lines. Large ones are leftovers of old paint.
        size = max(3, int(0.62 * density) | 1)
        if label == "hull":
            # A gap beside a door is a line, not a shadow. Real shadows, as of the wing, are larger.
            broad = int(1.5 * density) | 1
            shade = np.maximum(shade, grey_closing(shade, size=(broad, broad)) * 0.93)
        detail = np.clip(light / np.maximum(grey_closing(light, size=(size, size)), 0.05), 0, 1)
        return dict(
            kind=kind, s=self.nose - place[..., 0], y=place[..., 1], z=place[..., 2], t=(place[..., 2] - self.axis_z) / self.radius,
            detail=np.clip((detail - 0.05) / 0.8, 0, 1), light=light, shade=shade / 255, source=color[..., :3] / 255, density=density,
        )

    def fin_shape(self):
        s, z = (np.concatenate([p[k][p["kind"] == FIN] for p in self.pictures.values()]) for k in ("s", "z"))
        low, high = np.percentile(z, [1, 99.7])
        low = max(low, self.axis_z + self.radius * 1.04)
        steps = np.linspace(low, high, 14)
        front, back, level = [], [], []
        for a, b in zip(steps[:-1], steps[1:]):
            here = s[(z >= a) & (z < b)]
            if len(here) > 30:
                front.append(np.percentile(here, 1)), back.append(np.percentile(here, 99)), level.append((a + b) / 2)
        self.fin_low, self.fin_high = low, high
        self.fin_level, self.fin_front, self.fin_back = np.array(level), np.array(front), np.array(back)
        # Where the front edge meets the roof, without the curved part in front of it.
        lean = np.polyfit(self.fin_level[3:-2], self.fin_front[3:-2], 1)
        self.fin_root = float(np.polyval(lean, self.axis_z + self.radius))
        self.fin_lean = float(lean[0])
        self.fin_foot = float(np.polyval(np.polyfit(self.fin_level[2:-2], self.fin_back[2:-2], 1), self.axis_z + self.radius)) - self.fin_root

    def window_line(self):
        p = self.pictures["hull"]
        here = (p["detail"] < 0.45) & (p["s"] > self.long * 0.25) & (p["s"] < self.long * 0.65) & (p["t"] > -0.15) & (p["t"] < 0.62)
        count, edge = np.histogram(p["t"][here], bins=40, range=(-0.15, 0.62))
        self.window = float((edge[count.argmax()] + edge[count.argmax() + 1]) / 2) if here.sum() > 200 else 0.25

    def between(self):
        """On an A380 the names and stripes go by the lower deck, not by the row of windows near the roof."""
        if self.file == "a380-800":
            self.window = -0.12
        elif self.file == "747-8i":
            self.window = -0.10
        elif self.file.startswith("a220"):
            # Its windows are of glass, so the painting doesn't show them.
            self.window = 0.37

    def fin_place(self, p):
        """Height along the fin, how far from its front to its rear edge, and how far behind the front edge as a
        part of the length of its foot: lines along the front edge keep the same value of that."""
        h = (p["z"] - self.fin_low) / (self.fin_high - self.fin_low)
        front, back = (np.interp(p["z"], self.fin_level, v) for v in (self.fin_front, self.fin_back))
        return h, (p["s"] - front) / np.maximum(back - front, 0.3), (p["s"] - front) / self.fin_foot


def soft(value, width=0.03):
    """1 above zero, 0 below, with an edge as thin as a painted one."""
    return np.clip(value / width + 0.5, 0, 1)


def mix(under, color, much):
    return under + (np.asarray(color, np.float32) - under) * much[..., None]


def curve(at, *points):
    x, y = zip(*points)
    # Rounded between the points.
    fine = np.linspace(x[0], x[-1], 200)
    line = np.interp(fine, x, y)
    size = 25
    line = np.convolve(np.pad(line, size // 2, "edge"), np.ones(size) / size, "valid")
    return np.interp(at, fine, line)


def plain(c, p, q):
    return dict(body=WHITE, fin=WHITE, engine=WHITE, winglet=WHITE)


def klm(c, p, q):
    light, dark = rgb("#1483d2"), rgb("#0b2d63")
    f, t = p["s"] / c.long, p["t"]
    edge = curve(f, (0, -0.62), (0.03, -0.5), (0.12, -0.2), (0.2, -0.14), (0.8, -0.14), (0.92, 0.12), (1, 0.42))
    body = mix(np.broadcast_to(WHITE, (*t.shape, 3)), dark, soft(t - edge + 0.13))
    body = mix(body, light, soft(t - edge))
    return dict(body=body, fin=WHITE, engine=rgb("#e9ebed"), winglet=WHITE)


def air_france(c, p, q):
    blue, red = rgb("#1b2559"), rgb("#e1251b")
    h, d, m = q
    fin = np.broadcast_to(WHITE, (*h.shape, 3))
    # Bars along the front edge: a wide one, three that get thinner, and a red one.
    for a, b, color in ((0.07, 0.33, blue), (0.40, 0.49, blue), (0.555, 0.605, blue), (0.665, 0.69, blue), (0.75, 1.10, red)):
        fin = mix(fin, color, soft(m - a, 0.012) * soft(b - m, 0.012) * soft(h - 0.03, 0.01) * soft(0.965 - d, 0.02))
    return dict(body=WHITE, fin=fin, engine=WHITE, winglet=blue)


def delta(c, p, q):
    navy, red, wine = rgb("#0e1d42"), rgb("#d8392c"), rgb("#a92a2b")
    f, t = p["s"] / c.long, p["t"]
    edge = curve(f, (0, -1.4), (0.07, -1.05), (0.16, -0.68), (0.3, -0.58), (0.72, -0.58), (0.86, -0.8), (0.95, -1.5), (1, -1.6))
    body = mix(np.broadcast_to(WHITE, (*t.shape, 3)), navy, soft(edge - t))
    h, d, _ = q
    fin = np.broadcast_to(navy, (*h.shape, 3))
    # A red panel over the full width, and below it a dark and a light one that narrow toward the front.
    fin = mix(fin, red, soft(h - 0.56 + 0.06 * d, 0.012) * soft(0.81 - h, 0.012))
    under = soft(0.50 - h - 0.06 * d, 0.012)
    fin = mix(fin, wine, under * soft(d - 0.30 - 0.45 * (0.5 - h), 0.012))
    fin = mix(fin, red, under * soft(d - 0.62 - 0.2 * (0.5 - h), 0.012))
    return dict(body=body, fin=fin, engine=navy, winglet=navy)


def air_india(c, p, q):
    red, wine, gold = rgb("#d3182b"), rgb("#43214f"), rgb("#d99a2b")
    f, t = p["s"] / c.long, p["t"]
    edge = curve(f, (0, -1.5), (0.13, -1.3), (0.2, -0.72), (0.28, -0.6), (0.68, -0.6), (0.74, -0.75), (0.8, -1.3), (1, -1.5))
    body = mix(np.broadcast_to(WHITE, (*t.shape, 3)), rgb("#8d6b4a"), soft(edge + 0.07 - t))
    body = mix(body, WHITE, soft(edge + 0.045 - t))
    body = mix(body, red, soft(edge - t))
    h, d, m = q
    # The frame of a window, in steps: dark, gold and red. The bands go on around the rear of the fuselage.
    fin = np.broadcast_to(WHITE, (*h.shape, 3))
    slant = h - 0.10 * d
    fin = mix(fin, wine, soft(m - 0.12, 0.012) * soft(0.56 - slant, 0.012))
    fin = mix(fin, red, soft(m - 0.28, 0.012) * soft(0.90 - slant, 0.012))
    fin = mix(fin, gold, soft(m - 0.27, 0.012) * soft(0.74 - slant, 0.012))
    fin = mix(fin, red, soft(m - 0.42, 0.012) * soft(0.62 - slant, 0.012))
    down = c.axis_z + c.radius - p["z"]
    behind = p["s"] - c.fin_root + 0.04 * down
    for part, color in ((0.12, wine), (0.27, gold), (0.42, red)):
        body = mix(body, color, soft(behind - part * c.fin_foot))
    reach = np.abs(p["y"])
    tips = np.abs(p["y"][p["kind"] == WINGLET]) if (p["kind"] == WINGLET).any() else np.array([0.0, 1.0])
    tip = mix(np.broadcast_to(wine, (*t.shape, 3)), gold, soft(reach - tips.min() - np.ptp(tips) * 0.72, 0.05))
    return dict(body=body, fin=fin, engine=red, winglet=tip)


def singapore(c, p, q):
    navy, gold, orange = rgb("#12204a"), rgb("#d2a344"), rgb("#ef8a1d")
    f, t, w = p["s"] / c.long, p["t"], c.window
    start = np.clip((f - 0.125) / 0.05, 0, 1)
    lift = curve(f, (0, 0), (0.85, 0), (1, 0.12))
    body = np.broadcast_to(WHITE, (*t.shape, 3))
    end = soft(f - 0.125, 0.002)
    body = mix(body, navy, end * soft(t - (w + lift - 0.16), 0.02) * soft(w + lift - 0.16 + 0.30 * start - t, 0.02))
    # The gold below it widens to the rear, until it covers the whole underside.
    low = curve(f, (0, 0.30), (0.5, 0.31), (0.68, 0.5), (0.8, 1.0), (0.92, 1.9), (1, 2.2))
    body = mix(body, orange, end * soft(t - (w + lift - 0.21), 0.015) * soft(w + lift - 0.175 - t, 0.015))
    body = mix(body, gold, end * soft(t - (w + lift - 0.215 - (low - 0.215) * start), 0.02) * soft(w + lift - 0.215 - t, 0.02))
    h, d, _ = q
    fin = mix(np.broadcast_to(navy, (*h.shape, 3)), orange, soft(d - 0.955, 0.01))
    return dict(body=body, fin=fin, engine=WHITE, winglet=navy)


def emirates(c, p, q):
    red, green, black = rgb("#d71a21"), rgb("#00743f"), rgb("#1c1c1e")
    h, d, _ = q
    fin = np.broadcast_to(WHITE, (*h.shape, 3))
    # The flag of the United Arab Emirates, waving: green, white and black, and red along the front.
    wave = h - 0.60 * d + 0.03 * np.sin(d * 6)
    fin = mix(fin, green, soft(wave - 0.10, 0.012) * soft(0.47 - wave, 0.012))
    fin = mix(fin, black, soft(wave + 0.36, 0.012) * soft(-0.03 - wave, 0.012))
    fin = mix(fin, red, soft(0.50 - 0.74 * h - d, 0.012) * soft(d - 0.03, 0.01))
    # The red goes on over the fuselage, down and forward, and ends in a point.
    down = np.clip((c.axis_z + c.radius - p["z"]) / (2 * c.radius), 0, 1)
    first = c.fin_root + c.fin_foot * (0.03 - 1.0 * down**0.85)
    wide = c.fin_foot * 0.45 * np.clip(1 - down / 0.88, 0, 1)
    body = mix(np.broadcast_to(WHITE, (*h.shape, 3)), red, soft(p["s"] - first) * soft(first + wide - p["s"]))
    return dict(body=body, fin=fin, engine=WHITE, winglet=red)


def american(c, p, q):
    silver, blue, red = rgb("#d6dade"), rgb("#1267ab"), rgb("#c8202f")
    h, d, _ = q
    # Bands, blue in the front half and red in the rear, and only red ones at the foot.
    split = soft(0.56 + 0.22 * h - d, 0.012) * soft(h - 0.30, 0.012)
    level = np.where(h > 0.30, (h - 0.03 * d) * 9.0, (h - 0.03 * d) * 6.4 + 0.25)
    band = np.abs((level + 0.5 * (1 - split)) % 1 - 0.5)
    fin = np.broadcast_to(rgb("#eceef0"), (*h.shape, 3))
    front = split
    on = soft(0.33 - band, 0.05) * soft(d - 0.04, 0.02)
    fin = mix(mix(fin, red, on * (1 - front)), blue, on * front)
    fin = mix(fin, silver, soft(0.03 - d, 0.02))
    t = p["t"]
    behind = (p["s"] - c.fin_root) / c.fin_foot
    body = mix(np.broadcast_to(silver, (*h.shape, 3)), red, soft(behind - 0.12 - 0.25 * (0.9 - t), 0.01) * soft(1.35 - behind, 0.02) * np.maximum(soft(t - 0.18, 0.02) * soft(0.44 - t, 0.02), soft(t - 0.62, 0.02) * soft(0.90 - t, 0.02)))
    return dict(body=body, fin=fin, engine=silver, winglet=silver)


def corendon(c, p, q):
    red, yellow = rgb("#e2132b"), rgb("#f6c21c")
    down = c.axis_z + c.radius - p["z"]
    line = c.fin_root - 1.6 + down * 1.35
    body = mix(np.broadcast_to(WHITE, (*down.shape, 3)), yellow, soft(p["s"] - line))
    body = mix(body, WHITE, soft(p["s"] - line - 0.13))
    body = mix(body, red, soft(p["s"] - line - 0.24))
    return dict(body=body, fin=red, engine=red, winglet=red)


def corendon_dutch(c, p, q):
    red, yellow = rgb("#e4261b"), rgb("#f8c91a")
    down = c.axis_z + c.radius - p["z"]
    line = c.long * 0.70 - down * 2.3
    body = mix(np.broadcast_to(WHITE, (*down.shape, 3)), yellow, soft(p["s"] - line))
    body = mix(body, red, soft(p["s"] - line - 0.22))
    return dict(body=body, fin=red, engine=red, winglet=red)


def tui(c, p, q):
    light, navy = rgb("#48aee4"), rgb("#10294d")
    f, t = p["s"] / c.long, p["t"]
    edge = curve(f, (0, -0.3), (0.16, -0.25), (0.27, 0.2), (0.38, 0.68), (0.47, 0.72), (0.58, 0.45), (0.7, 0.0), (0.82, -0.32), (1, -0.45))
    body = mix(np.broadcast_to(WHITE, (*t.shape, 3)), light, soft(t - edge))
    dark = curve(f, (0, 1.6), (0.44, 1.4), (0.52, 0.95), (0.65, 0.55), (0.78, 0.18), (0.88, 0.1), (1, 0.4))
    body = mix(body, navy, soft(t - dark) * soft(c.fin_root + 0.3 * c.long * 0.3 - p["s"], 0.03))
    return dict(body=body, fin=light, engine=WHITE, winglet=light)


def indigo(c, p, q):
    blue, sky, pale = rgb("#1b3fae"), rgb("#4aa3e8"), rgb("#e4e7ea")
    f, t = p["s"] / c.long, p["t"]
    edge = curve(f, (0, -1.3), (0.06, -0.86), (0.2, -0.62), (0.5, -0.5), (0.68, -0.25), (0.8, 0.25), (0.88, 1.0), (1, 1.6))
    body = mix(np.broadcast_to(pale, (*t.shape, 3)), sky, soft(edge + 0.10 - t))
    body = mix(body, blue, soft(edge - t))
    h, d, _ = q
    rise = lambda x: 0.97 * np.clip(x, 0, 2) ** 1.5
    fin = mix(np.broadcast_to(pale, (*h.shape, 3)), sky, soft(rise((d + 0.20) / 0.92) - h, 0.012))
    fin = mix(fin, pale, soft(rise((d + 0.02) / 0.92) - h, 0.012))
    fin = mix(fin, blue, soft(rise((d - 0.07) / 0.92) - h, 0.012))
    return dict(body=body, fin=fin, engine=blue, winglet=blue)


def lufthansa(c, p, q):
    navy = rgb("#0a1d4d")
    down = c.axis_z + c.radius - p["z"]
    # The front edge of the fin goes on over the fuselage.
    line = c.fin_root - down * min(c.fin_lean, 0.75)
    body = mix(np.broadcast_to(WHITE, (*down.shape, 3)), navy, soft(p["s"] - line))
    return dict(body=body, fin=navy, engine=WHITE, winglet=WHITE)


AIRLINES = {
    "": plain, "KL": klm, "AF": air_france, "DL": delta, "AI": air_india, "SQ": singapore, "EK": emirates, "AA": american,
    "XC": corendon, "CD": corendon_dutch, "OR": tui, "BY": tui, "6E": indigo, "LH": lufthansa,
}


def painted(craft, livery, airline=""):
    done = {}
    for label, p in craft.pictures.items():
        kind, shape = p["kind"], p["kind"].shape
        colors = livery(craft, p, craft.fin_place(p))
        color = np.empty((*shape, 3), np.float32)
        color[:] = WING_GREY
        for part, name in ((BODY, "body"), (FIN, "fin"), (ENGINE, "engine"), (WINGLET, "winglet")):
            here = kind == part
            value = np.asarray(colors[name], np.float32)
            color[here] = value if value.ndim == 1 else value[here]
        color[kind == HSTAB] = GREY
        detail = p["detail"].copy()
        if craft.file.startswith("737-max"):
            # Its windows are painted paler than those of the others.
            detail = np.clip((detail - 0.32) / 0.6, 0, 1)
        # Domes on the roof are white.
        dome = (kind == BODY) & (p["t"] > 1.02) if label == "parts" else np.zeros(shape, bool)
        detail[dome] = 1
        # No lines on these: what is there belongs to other airlines.
        detail[(kind == FIN) | (kind == WINGLET)] = 1
        engine = kind == ENGINE
        # Exhausts keep the dark metal of the source. The A220's comes from an aircraft with black engines.
        dark = engine & (p["light"] < (0.2 if craft.file.startswith("777") else 0.45)) & (not craft.file.startswith("a220"))
        color[dark] = p["source"][dark]
        detail[engine] = np.maximum(detail[engine], 1 if craft.file.startswith("a220") else 0.75)
        detail[kind == WING] = np.maximum(detail[kind == WING], 0.88 if craft.file == "777-200lr" else 0.62)
        if label == "parts":
            detail[kind == BODY] = np.maximum(detail[kind == BODY], 0.62)
        if engine.any():
            # The ring at the front of an engine is bare metal.
            for side in (1, -1):
                for inner in (True, False):
                    y = np.abs(p["y"])
                    split = (y[engine].min() + y[engine].max()) / 2 if np.ptp(y[engine]) > 9 else 1e9
                    here = engine & (p["y"] * side > 0) & ((y < split) == inner)
                    if here.sum() > 100:
                        first = np.percentile(p["s"][here], 0.2)
                        color[here & (p["s"] < first + 0.2)] = METAL
        if label == "hull":
            line = craft.axis_z + craft.window * craft.radius
            for what, start, length, above in NAMES.get(airline, []):
                color = write(craft, p, color, what, start * craft.long, length * craft.long, line + above * craft.radius)
            mark = MARKS.get(airline, {}).get(craft.file)
            if mark:
                tone = "#ffffff" if airline == "KL" else "#1d2430"
                color = write(craft, p, color, (mark, "arialbd", tone), 0.775 * craft.long, 0.62 * len(mark) * 0.44, line + 0.30 * craft.radius)
        if airline in FINS:
            color = write_fin(craft, p, color, *FINS[airline])
        if ENGINES.get(airline):
            color = write_engines(p, color, *ENGINES[airline])
        window = (kind == BODY) & (detail < 0.4)
        color = color * (0.25 + 0.75 * detail[..., None])
        color[window] = color[window] * 0.35 + np.array([0.045, 0.055, 0.075]) * 0.65
        if craft.mask is not None:
            # The dark frame around the windshield that Airbus gives the A350 and A330neo.
            near = np.nonzero((kind == BODY) & (p["s"] < 5.5) & (p["t"] > 0))
            far, _ = craft.mask.query(np.column_stack([p[k][near] for k in ("s", "y", "z")]))
            color[near] = mix(color[near], rgb("#191b1f"), soft(0.21 - far, 0.03))
        light = 0.42 + 0.58 * np.clip(p["shade"], 0, 1) ** 0.8
        # Pictures start at the top, texture coordinates at the bottom.
        done[label] = Image.fromarray((np.clip(color * light[..., None], 0, 1) * 255).astype(np.uint8)[::-1])
    return done


def pairs():
    """Every type with the airlines that fly it, from the app's own list of fleets."""
    text = (ROOT / "src" / "cabin" / "plans.ts").read_text(encoding="utf8")
    found = {}
    for airline, block in re.findall(r"^  '?(\w\w)'?: [`']([^`']+)[`']", text, re.M):
        for line in block.splitlines():
            kind = re.match(r"\s*(.+?) (?=[FJWY]\d)", line)
            if kind:
                name = SAME.get(kind[1], kind[1])
                found.setdefault(name, set()).add(airline)
    return found


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    flown, total = pairs(), 0
    for name in json.loads((ROOT / "tools" / "aircraft" / "fits.json").read_text()) | {"ATR 72-600": 0}:
        file = name.lower().replace(" ", "-")
        wanted = [w for w in sys.argv[1:] if w == file or w.startswith(file + "@")]
        if (sys.argv[1:] and not wanted) or not (BAKED / f"{file}-parts.npz").exists():
            continue
        craft = Craft(file)
        for airline in ["", *sorted(flown.get(name, []))]:
            if wanted and file not in wanted and f"{file}@{airline}" not in wanted:
                continue
            for label, image in painted(craft, AIRLINES[airline], airline).items():
                path = OUT / f"{file}-{airline.lower() or 'plain'}-{label}.webp"
                image.save(path, quality=84 if label == "hull" else 78, method=5)
                total += path.stat().st_size
        print(f"{file}: windows at {craft.window:.2f}, fin from {craft.fin_root:.1f} m, {', '.join(sorted(flown.get(name, []))) or 'no airline'}", flush=True)
    if not sys.argv[1:]:
        names = {name.lower().replace(" ", "-"): sorted(airlines) for name, airlines in sorted(flown.items())}
        (ROOT / "src" / "aircraft" / "paints.json").write_text(json.dumps(names, separators=(",", ": ")).replace("],", "],\n ") + "\n", encoding="utf8", newline="\n")
    print(f"{total / 1e6:.1f} MB")
