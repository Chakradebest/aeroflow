"""Builds the cabins: shells for every width of fuselage, and the seats that go in them.

    blender -b --factory-startup -P tools/blender/cabin.py -- seats
    blender -b --factory-startup -P tools/blender/cabin.py -- shell a320 [787 ...]

The light is path traced and kept in a picture with three layers: lamps along the ceiling (red), daylight through
the windows (green), mood lighting (blue). The app mixes them. Forward is +X, left +Y, the floor is at Z = 0.

Widths are published. Everything else is estimated from pictures, so all of this is APPROXIMATE.
"""

import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from solid import Part, bake, clear, export, far_copy, keep, lamp, pictures, turn, unwrap  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "public" / "cabin"

# Inside: width at the widest point, height of the ceiling. Windows: distance, width, height, middle above the floor.
SHELLS = {
    "atr": dict(w=2.57, h=1.91, gap=0.51, win=(0.25, 0.35), sill=1.0),
    "717": dict(w=3.14, h=2.06, gap=0.48, win=(0.23, 0.33), sill=1.0),
    "a220": dict(w=3.28, h=2.11, gap=0.51, win=(0.28, 0.41), sill=1.05),
    "737": dict(w=3.54, h=2.13, gap=0.508, win=(0.25, 0.35), sill=1.0),
    "a320": dict(w=3.70, h=2.16, gap=0.533, win=(0.23, 0.33), sill=1.02),
    "767": dict(w=4.72, h=2.2, gap=0.56, win=(0.25, 0.36), sill=1.03, twin=0.62),
    "a330": dict(w=5.28, h=2.25, gap=0.533, win=(0.23, 0.33), sill=1.03, twin=0.92),
    "a350": dict(w=5.61, h=2.4, gap=0.61, win=(0.25, 0.38), sill=1.06, twin=0.72),
    "787": dict(w=5.49, h=2.42, gap=0.61, win=(0.28, 0.47), sill=1.12, twin=0.72),
    "777": dict(w=5.87, h=2.4, gap=0.533, win=(0.27, 0.39), sill=1.05, twin=0.92),
    "747": dict(w=6.10, h=2.4, gap=0.508, win=(0.25, 0.36), sill=1.03, twin=0.92),
    "a380": dict(w=6.50, h=2.4, gap=0.56, win=(0.25, 0.36), sill=1.06, twin=0.92),
    "a380up": dict(w=5.80, h=2.2, gap=0.56, win=(0.25, 0.36), sill=0.98, twin=0.92),
    "747up": dict(w=3.50, h=2.0, gap=0.508, win=(0.25, 0.36), sill=0.98),
}
PSU = 1.63  # Lowest edge of the bins above the floor.


class Shape:
    """The cross-section of a cabin."""

    def __init__(self, name):
        self.f = f = SHELLS[name]
        self.twin = f.get("twin")
        self.long = f["gap"] * 2
        self.half = f["w"] / 2
        self.low = PSU - (0.12 if f["h"] < 2.0 else 0.0)
        self.deep = 0.62 if self.half > 1.5 else 0.46

    def wall(self, z):
        """How far the wall is from the middle, at this height."""
        middle, tall = 0.78, max(1.85, self.half * 0.98)
        return self.half * math.sqrt(max(0.05, 1 - ((z - middle) / tall) ** 2))

    def bins(self):
        """The line of a side bin, from the wall below it to where the ceiling begins."""
        edge, z, d, h = self.wall(self.low), self.low, self.deep, self.f["h"]
        tall = min(0.42, h - z - 0.12)
        psu = [(edge - k * (d - 0.05), z + 0.012 + 0.02 * k) for k in np.linspace(0, 1, 7)]
        front = [(edge - d - 0.03 * math.sin(a) - 0.0, z + 0.05 + (tall - 0.07) * k) for k, a in
                 zip(np.linspace(0, 1, 9), np.linspace(0.15, math.pi * 0.93, 9))]
        top = [(edge - d + 0.02, z + tall), (edge - d + 0.075, z + tall + 0.012)]
        return psu, front, top


def columns(long, fine=0.055):
    e = long / 2
    return np.concatenate([[-e, -e + 0.0025, -e + 0.006, -e + 0.012, -e + 0.022], np.linspace(-e + 0.05, e - 0.05, max(4, int(long / fine))), [e - 0.022, e - 0.012, e - 0.006, e - 0.0025, e]])


def groove(x, long, deep=0.011):
    """Panels have rounded edges, with a dark gap between them."""
    away = (long / 2 - abs(x)) / 0.014
    return deep * (1 - math.sqrt(1 - (1 - away) ** 2)) if away < 1 else 0.0


def sweep(part, line, xs, kind, long, inward=(0, 0), flip=False):
    """Pulls a line (y, z) along the cabin, with a seam where two panels meet."""
    rows = []
    for x in xs:
        g = groove(x, long)
        rows.append([(x, y + inward[0] * g, z + inward[1] * g) for y, z in line])
    part.grid(rows, kind, flip=flip)


def contour(around, w, h, power=2.7):
    """Points on a rounded window, in the direction of the given points around it."""
    return np.array([(x * k, z * k) for x, z in around
                     for k in [(abs(x / w) ** power + abs(z / h) ** power) ** (-1 / power)]])


def side_wall(shape, name, kind):
    """One panel of the left wall, two windows long, with the bin above it."""
    part, long, f = Part(name), shape.long, shape.f
    part.inside = lambda x, y, z: (x, max(0, y - 1.3), 1.15)
    xs = columns(long, 0.034)
    wall = shape.wall
    foot = [(wall(0) - 0.055, 0.0), (wall(0) - 0.05, 0.012), (wall(0.1) - 0.045, 0.1), (wall(0.2) - 0.045, 0.2), (wall(0.27) - 0.04, 0.27)]
    sweep(part, foot, xs, "trim", long, (1, 0))
    sweep(part, [(wall(0.27) - 0.04, 0.27), (wall(0.285) - 0.012, 0.285), (wall(0.3), 0.3)], xs, "trim", long, (1, 0))
    w, h = f["win"][0] / 2, f["win"][1] / 2
    low, high = f["sill"] - h - 0.16, min(shape.low - 0.03, f["sill"] + h + 0.17)
    lines = lambda a, b, n: [(wall(z), z) for z in np.linspace(a, b, n)]
    rail = 0.60
    sweep(part, lines(0.3, rail - 0.02, 7), xs, "dado", long, (1, 0))
    sweep(part, [(wall(rail - 0.02), rail - 0.02), (wall(rail) - 0.012, rail - 0.017), (wall(rail) - 0.018, rail), (wall(rail) - 0.012, rail + 0.017), (wall(rail + 0.02), rail + 0.02)], xs, "trim", long, (1, 0))
    sweep(part, lines(rail + 0.02, low, 5), xs, "wall", long, (1, 0))
    sweep(part, lines(high, shape.low + 0.012, 4), xs, "wall", long, (1, 0))
    if kind == "window":
        middle = (low + high) / 2
        for cx in (-long / 4, long / 4):
            own = xs[(xs <= 1e-9) if cx < 0 else (xs >= -1e-9)]
            own = np.unique(np.concatenate([own, [0.0]]))
            zs = np.linspace(low, high, 23)
            edge = [(x - cx, low - f["sill"]) for x in own[:-1]] + [(own[-1] - cx, z - f["sill"]) for z in zs[:-1]]
            edge += [(x - cx, high - f["sill"]) for x in own[:0:-1]] + [(own[0] - cx, z - f["sill"]) for z in zs[:0:-1]]
            edge = np.array(edge)
            # A wide, soft hollow around the window, a rounded lip, and a deep funnel to the glass.
            flare = contour(edge, w + 0.062, h + 0.066)
            rows = []

            def ring(points, deep, seam=False):
                rows.append([(x + cx, wall(z + f["sill"]) + deep + (groove(x + cx, long) if seam else 0), z + f["sill"]) for x, z in points])

            outer = contour(edge, min(w + 0.105, shape.long / 4 - 0.022), h + 0.108, 3.4)
            for t in (0, 0.4, 0.75, 0.93, 1):
                ring(edge * (1 - t) + outer * t, 0, t == 0)
            for t in (0.12, 0.3, 0.5, 0.7, 0.88, 1):
                ring(outer * (1 - t) + flare * t, 0.012 * t * t * (3 - 2 * t))
            # Into the wall: a rounded lip, then a funnel to the glass.
            for a in (0.2, 0.4, 0.6, 0.8, 1.0, 1.2):
                ring(contour(edge, w + 0.062 - 0.026 * math.sin(a), h + 0.066 - 0.026 * math.sin(a)), 0.012 + 0.026 * (1 - math.cos(a)))
            for t in (0.12, 0.3, 0.5, 0.7, 0.88, 1.0):
                ring(contour(edge, w + 0.037 * (1 - t) ** 1.4, h + 0.041 * (1 - t) ** 1.4), 0.030 + 0.062 * t)
            part.grid(rows, "wall", close=True)
            rows = rows[-1:]
            ring(contour(edge, w - 0.007, h - 0.007), 0.092)
            ring(contour(edge, w - 0.007, h - 0.007), 0.125)
            part.grid(rows, "trim", close=True)
            rows = rows[-1:]
            ring(contour(edge, w + 0.012, h + 0.012), 0.16)
            part.grid(rows, "dark", close=True)
            rows = []
            for t in (1, 0.6, 0.25, 0.001):
                ring(contour(edge, (w - 0.005) * t, (h - 0.005) * t), 0.098)
            part.grid(rows, "pane", close=True)
    else:
        sweep(part, lines(low, high, 10), xs, "wall", long, (1, 0))
    if kind == "door":
        door(part, shape)
        return part
    psu, front, top = shape.bins()
    sweep(part, psu, xs, "bin", long, (0, 1))
    sweep(part, [psu[-1], *front], xs, "bin", long, (1, 0))
    sweep(part, [front[-1], *top], xs, "bin", long)
    # The latch, and a rail to hold on to.
    y, z = front[1]
    part.pad((0, y - 0.002, z + 0.036), (0.15, 0.016, 0.04), 0.0079, "trim", steps=4, inner=1)
    part.pad((0, y - 0.010, z + 0.036), (0.11, 0.010, 0.018), 0.0049, "metal", steps=4, inner=1)
    service(part, psu, shape)
    return part


def service(part, psu, shape):
    """Reading lights, air vents, signs and the call button, above the heads."""
    y, z = psu[3]
    part.pad((0, y, z - 0.002), (0.40, 0.235, 0.022), 0.0109, "bin", steps=4, inner=1)
    part.pad((0, y, z - 0.008), (0.34, 0.2, 0.016), 0.0079, "hard", steps=4, inner=1)
    for i in (-1, 0, 1):
        part.at((0.03, y + i * 0.062, z - 0.015), turn("x", 180))
        part.disc((0, 0, 0), 0.021, 0.008, "trim", bevel=0.3)
        part.disc((0, 0, 0.006), 0.013, 0.005, "sign", bevel=0.2)
        part.disc((-0.1, 0, 0), 0.024, 0.014, "trim", bevel=0.45)
        part.disc((-0.1, 0, 0.012), 0.009, 0.006, "dark")
        part.back()
    part.pad((0.12, y, z - 0.015), (0.045, 0.15, 0.008), 0.003, "dark", steps=1, inner=1)


def door(part, shape):
    """An exit on a plain wall: the panel, its handle, a small window, and the slide in its box."""
    wall = shape.wall
    xs = np.linspace(-0.46, 0.46, 12)
    zs = np.linspace(0.02, 1.86, 24)
    lift = lambda x, z: 0.045 * min(1, (0.46 - abs(x)) / 0.05, (1.86 - z) / 0.05)
    part.grid([[(x, wall(min(z, 1.8)) - 0.01 - max(0, lift(x, z)), z) for z in zs] for x in xs], "bin")
    y = wall(0.35) - 0.13
    part.pad((0, y, 0.36), (0.8, 0.2, 0.55), 0.06, "bin", puff=0.01)
    y = wall(1.25) - 0.075
    part.pad((-0.02, y, 1.22), (0.46, 0.05, 0.12), 0.02, "trim")
    part.tube([(-0.2, y - 0.03, 1.22), (-0.2, y - 0.075, 1.22), (0.16, y - 0.075, 1.22), (0.16, y - 0.03, 1.22)], 0.016, "metal")
    part.disc((0, wall(1.55) - 0.056, 1.55), 0.1, 0.02, "trim", axis="-y", turns=28)
    part.disc((0, wall(1.55) - 0.07, 1.55), 0.075, 0.008, "glow", axis="-y", turns=28)
    part.plate((0, wall(1.78) - 0.075, 1.78), 0.3, 0.09, "sign", axis="-y")


def floor(shape):
    part = Part("floor")
    part.inside = lambda x, y, z: (x, y, 1)
    w = shape.wall(0) - 0.05
    xs = np.linspace(-shape.long / 2, shape.long / 2, 9)
    part.grid([[(x, y, 0) for y in np.linspace(-w, w, 44)] for x in xs], "floor")
    return part


def roof(shape, name, center):
    """The ceiling. With `center`, bins hang over the middle block of a wide cabin."""
    part, f, long = Part(name), shape.f, shape.long
    lane = (shape.twin or 0) + 0.45
    part.inside = lambda x, y, z: (x, math.copysign(lane, y) if center and shape.twin else 0, 1.2)
    xs = columns(long, 0.09)
    _, _, top = shape.bins()
    edge, z = top[-1]
    h = f["h"]
    # The lamp behind the bin, then the ceiling itself.
    for side in (1, -1):
        sweep(part, [(side * edge, z), (side * (edge + 0.05), z + 0.02)], xs, "glow", long, flip=side < 0)
    if not shape.twin or not center:
        ys = np.linspace(edge + 0.05, -edge - 0.05, 33)
        reach = edge + 0.05
        line = [(y, z + 0.02 + (h - z - 0.02) * (1 - abs(y / reach) ** 3.2)) for y in ys]
        sweep(part, line, xs, "roof", long, (0, 1))
        return part
    c, low, tall = shape.twin, 1.70, 0.40
    for side in (1, -1):
        inner = c + 0.06
        ys = np.linspace(edge + 0.05, inner - 0.05, 15)
        middle, reach = (edge + 0.05 + inner - 0.05) / 2, (edge + 0.1 - inner) / 2
        base = low + tall + 0.03
        ceiling = [(side * y, max(z + 0.02 if y > middle else base, 0) + (h - (z + 0.02 if y > middle else base)) * (1 - abs((y - middle) / reach) ** 3)) for y in ys]
        sweep(part, ceiling, xs, "roof", long, (0, 1), flip=side < 0)
        sweep(part, [(side * (inner - 0.05), base), (side * (inner - 0.1), base - 0.02)], xs, "glow", long, flip=side < 0)
        front = [(c - 0.05 + 0.05 * math.sin(a), low + 0.05 + (tall - 0.05) * k) for k, a in zip(np.linspace(1, 0, 9), np.linspace(0.4, 2.7, 9))]
        sweep(part, [(side * y, q) for y, q in [(inner - 0.1, base - 0.02), *front]], xs, "bin", long, (-side, 0), flip=side < 0)
        under = [(front[-1][0], front[-1][1]), (c - 0.09, low), (c * 0.5, low + 0.005), (0, low + 0.01)]
        sweep(part, [(side * y, q) for y, q in under], xs, "bin", long, (0, 1), flip=side < 0)
        part.pad((0, side * (front[-2][0] + 0.004), front[-2][1] + 0.01), (0.13, 0.02, 0.035), 0.008, "trim", steps=2, inner=1)
    service(part, [(0, low + 0.004)] * 4, shape)
    return part


def shade(shape):
    """The blinds of two windows, hanging from the top edge."""
    part, f = Part("shade"), shape.f
    w, h = f["win"][0] / 2 + 0.02, f["win"][1] + 0.06
    for cx in (-shape.long / 4, shape.long / 4):
        rows = []
        for z in np.linspace(0, -h, 6):
            y = shape.wall(f["sill"] + f["win"][1] / 2 + z) + 0.075
            rows.append([(cx + x, y, z) for x in np.linspace(-w, w, 5)])
        part.grid(rows, "shade")
        y = shape.wall(f["sill"]) + 0.066
        part.pad((cx, y, -h + 0.035), (w * 1.1, 0.012, 0.022), 0.005, "shade", steps=2, inner=1)
    return part


# Seats. The origin is on the floor under the middle of the cushion, looking forward.

def back_curve(x, y, z):
    """A backrest follows the spine, and holds the shoulders."""
    return (x + 0.022 * math.sin(z * 5.2 + 0.5) + 0.35 * y * y, y, z)


def cushioned(part, w, deep, high, kind="seat", lean=12, thick=0.11, head=True, wings=0.03):
    """Cushion, backrest and headrest: what every seat has."""
    part.pad((0.03, 0, high - 0.065), (deep, w, 0.13), 0.05, kind, puff=0.014, inner=6)
    part.pad((0.03, 0, high - 0.13), (deep - 0.03, w - 0.02, 0.05), 0.02, "hard", steps=2)
    # Piping where the cushion is sewn together.
    part.at((-deep / 2 + 0.045, 0, high - 0.02), turn("y", -lean))
    part.pad((0, 0, 0.3), (thick, w - 0.01, 0.62), 0.045, kind, puff=0.012, inner=8, shape=back_curve)
    for z in (0.13, 0.27, 0.41):
        part.pad((thick / 2 + 0.012 + 0.022 * math.sin((z - 0.0) * 5.2 - 1.1), 0, z), (0.012, w * 0.72, 0.006), 0.0028, "belt", steps=1, inner=4,
                 shape=lambda x, y, q: (x + 0.35 * y * y, y, q))
    # Two seams run up the backrest, where the sides are sewn on.
    for side in (-1, 1):
        part.tube([(back_curve(thick / 2 + 0.0095, side * w * 0.36, z)) for z in np.linspace(0.05, 0.57, 14)], 0.0032, "belt", turns=6)
    if head:
        part.pad((0.022, 0, 0.68), (0.085, w * 0.9, 0.2), 0.036, "head", puff=0.008, inner=8,
                 shape=lambda x, y, q: (x + wings * (abs(y) / (w * 0.45)) ** 3 * 1.6, y, q))
    part.back()


def belt(part, w, high):
    for side in (-1, 1):
        part.pad((-0.06 + side * 0.02, side * w * 0.24, high + 0.018), (0.045, w * 0.42, 0.006), 0.002, "belt", steps=1, inner=6,
                 shape=lambda x, y, z, s=side: (x + y * s * 0.25, y, z - 0.012 * (y / w * 2) ** 2))
    part.pad((-0.05, 0.02, high + 0.027), (0.05, 0.06, 0.014), 0.005, "metal", steps=2, inner=1)


def economy():
    part = Part("economy")
    w = 0.445
    cushioned(part, w, 0.46, 0.46)
    belt(part, w, 0.46)
    # The back that the next row looks at.
    part.at((-0.23, 0, 0.44), turn("y", -12))
    part.pad((-0.05, 0, 0.36), (0.03, w - 0.015, 0.78), 0.014, "hard", inner=6, shape=lambda x, y, z: (x + 0.25 * y * y, y, z))
    part.pad((-0.069, 0, 0.6), (0.016, 0.31, 0.2), 0.008, "dark", steps=2, inner=1)
    part.plate((-0.0785, 0, 0.603), 0.275, 0.165, "screen")
    part.pad((-0.075, 0, 0.32), (0.022, 0.40, 0.25), 0.009, "bin", steps=2, inner=1)
    part.pad((-0.088, 0, 0.455), (0.014, 0.05, 0.02), 0.004, "trim", steps=2, inner=1)
    part.pad((-0.078, 0, 0.09), (0.028, 0.37, 0.19), 0.012, "belt", steps=2, inner=4, puff=0.01)
    part.pad((-0.092, 0, 0.187), (0.01, 0.38, 0.014), 0.004, "trim", steps=1, inner=1)
    part.back()
    # What sticks out of the pocket: a magazine, and the card with rules.
    part.pad((-0.090, 0.045, 0.165), (0.006, 0.20, 0.15), 0.002, "sign", steps=1, inner=1, rotation=turn("x", 2))
    part.pad((-0.086, -0.085, 0.155), (0.004, 0.13, 0.16), 0.0015, "accent", steps=1, inner=1, rotation=turn("x", -3))
    # What holds it to the floor.
    for x in (-0.13, 0.14):
        part.tube([(x, -w / 2 - 0.03, 0.31), (x, w / 2 + 0.03, 0.31)], 0.019, "metal")
    part.tube([(0.16, 0.16, 0.3), (0.2, 0.16, 0.02)], 0.014, "metal")
    part.tube([(-0.13, 0.16, 0.3), (-0.2, 0.16, 0.02)], 0.014, "metal")
    part.pad((0.0, 0.16, 0.012), (0.46, 0.035, 0.022), 0.006, "trim", steps=2, inner=1)
    part.pad((0.0, -0.05, 0.262), (0.24, 0.2, 0.05), 0.014, "belt", steps=2, inner=1)
    return part


def arm(name, wide):
    part = Part(name)
    part.pad((0.0, 0, 0.655), (0.40, wide, 0.042), 0.018, "hard", inner=4)
    part.pad((-0.02, 0, 0.56), (0.28, wide * 0.55, 0.17), 0.012, "hard", inner=2, shape=lambda x, y, z: (x * (1 - 0.7 * (0.085 - z)), y, z))
    part.pad((0.12, wide * 0.3, 0.63), (0.05, 0.012, 0.018), 0.004, "trim", steps=1, inner=1)
    part.pad((-0.02, 0, 0.40), (0.34, wide * 0.5, 0.2), 0.02, "trim", inner=2)
    return part


def recliner():
    """Premium Economy, and First on short flights."""
    part = Part("recliner")
    w = 0.49
    cushioned(part, w, 0.50, 0.47, lean=16, thick=0.13, wings=0.05)
    belt(part, w, 0.47)
    part.pad((0.31, 0, 0.30), (0.05, w - 0.04, 0.30), 0.022, "seat", puff=0.01, inner=4, rotation=turn("y", 14))
    part.at((-0.24, 0, 0.44), turn("y", -16))
    part.pad((-0.075, 0, 0.36), (0.045, w + 0.03, 0.80), 0.02, "hard", inner=6, shape=lambda x, y, z: (x + 0.25 * y * y, y, z))
    part.pad((-0.10, 0, 0.58), (0.018, 0.37, 0.235), 0.008, "dark", steps=2, inner=1)
    part.plate((-0.1105, 0, 0.583), 0.335, 0.195, "screen")
    part.pad((-0.104, 0, 0.14), (0.034, 0.40, 0.24), 0.014, "belt", steps=2, inner=4, puff=0.01)
    part.back()
    for side in (-1, 1):
        part.pad((0.0, side * 0.31, 0.655), (0.46, 0.10, 0.045), 0.02, "wood", inner=4)
        part.pad((-0.01, side * 0.31, 0.46), (0.44, 0.075, 0.36), 0.025, "hard", inner=2)
    part.pad((0, 0, 0.18), (0.42, 0.44, 0.24), 0.03, "trim", inner=1)
    part.pad((0.0, 0.16, 0.012), (0.5, 0.04, 0.022), 0.006, "trim", steps=2, inner=1)
    part.pad((0.0, -0.16, 0.012), (0.5, 0.04, 0.022), 0.006, "trim", steps=2, inner=1)
    return part


def shellseat():
    """Lie-flat seats next to each other, each in a fixed shell with a footrest under the seat ahead."""
    part = Part("shellseat")
    w = 0.52
    cushioned(part, w, 0.55, 0.45, lean=17, thick=0.14, wings=0.05)
    belt(part, w, 0.45)
    part.pad((0.36, 0, 0.30), (0.06, w - 0.04, 0.32), 0.025, "seat", puff=0.012, inner=4, rotation=turn("y", 16))
    path = [(0.12, -0.335), (-0.2, -0.335), (-0.42, -0.31), (-0.52, -0.22), (-0.55, 0), (-0.52, 0.22), (-0.42, 0.31), (-0.2, 0.335), (0.12, 0.335)]
    part.fence(smooth(path), 0.02, lambda t: 0.72 + 0.5 * bump(t, 0.24, 0.76, 0.14), 0.035, "hard")
    part.pad((-0.585, 0, 0.92), (0.03, 0.44, 0.29), 0.012, "dark", steps=2, inner=1)
    part.plate((-0.6015, 0, 0.922), 0.40, 0.25, "screen")
    part.pad((-0.60, 0, 0.62), (0.05, 0.5, 0.05), 0.016, "wood", inner=2)
    part.pad((-0.66, 0, 0.33), (0.24, 0.42, 0.09), 0.035, "seat", puff=0.012, inner=4)
    part.pad((-0.62, 0, 0.17), (0.2, 0.40, 0.3), 0.02, "dark", steps=2, inner=1)
    for side in (-1, 1):
        part.pad((-0.03, side * 0.30, 0.65), (0.5, 0.085, 0.05), 0.02, "wood", inner=4)
        part.pad((-0.03, side * 0.30, 0.42), (0.48, 0.07, 0.42), 0.02, "hard", inner=2)
    part.pad((0, 0, 0.17), (0.46, 0.46, 0.28), 0.03, "trim", inner=1)
    part.pad((-0.3, 0.317, 0.98), (0.09, 0.02, 0.05), 0.008, "accent", steps=2, inner=1)
    return part


def smooth(path, count=9):
    """A soft curve through the corners of a line."""
    p = np.asarray(path, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, count, False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array([*out, p[-2]])


def smooth3(path, count=8):
    """The same for a line in space."""
    p = np.asarray(path, float)
    a, b = smooth(p[:, :2], count), smooth(p[:, 1:], count)
    return np.column_stack([a[:, 0], a[:, 1], b[:, 1]])


def bump(t, a, b, soft):
    s = lambda e: max(0, min(1, e))
    ease = lambda v: v * v * (3 - 2 * v)
    return ease(s((t - a) / soft + 0.5)) * ease(s((b - t) / soft + 0.5))


def pod():
    """Business Class with a door: the seat turns towards the window, feet go beside the seat ahead.

    1.16 m long and 1.12 m wide. The window is on the left (+Y).
    """
    part = Part("pod")
    part.at((-0.14, -0.10, 0), turn("z", 24))
    cushioned(part, 0.53, 0.54, 0.45, lean=17, thick=0.14, wings=0.05)
    belt(part, 0.53, 0.45)
    part.pad((0.34, 0, 0.29), (0.06, 0.48, 0.32), 0.025, "seat", puff=0.012, inner=4, rotation=turn("y", 10))
    part.pad((0, 0, 0.17), (0.46, 0.46, 0.28), 0.03, "trim", inner=1)
    part.pad((0.0, -0.315, 0.62), (0.42, 0.075, 0.06), 0.025, "head", inner=4)
    part.pad((0.0, -0.315, 0.42), (0.40, 0.06, 0.36), 0.02, "hard", inner=2)
    part.back()
    # A pillow, left on the seat.
    part.at((-0.21, 0.02, 0.60), turn("z", 24) @ turn("y", -26))
    part.pad((0, 0, 0), (0.13, 0.40, 0.27), 0.060, "sign", puff=0.045, inner=8, steps=4)
    part.back()
    # The shell, from the aisle around the back to the window: soft inside, with a rail of metal on its edge.
    path = [(0.50, -0.55), (0.10, -0.555), (-0.32, -0.55), (-0.52, -0.42), (-0.575, -0.16), (-0.56, 0.14), (-0.50, 0.40), (-0.40, 0.54)]
    line, high = smooth(path, 16), lambda t: 1.06 + 0.20 * bump(t, 0.33, 1.2, 0.3)
    part.fence(line, 0.02, high, 0.055, "hard")
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    part.tube([(x, y, high(d / far[-1]) + 0.002) for (x, y), d in zip(line, far)], 0.0065, "trim", turns=8)
    inner = smooth([(0.02, -0.522), (-0.31, -0.518), (-0.492, -0.40), (-0.542, -0.15), (-0.527, 0.13), (-0.47, 0.375)], 16)
    part.fence(inner, 0.50, lambda t: 0.98 + 0.16 * bump(t, 0.33, 1.2, 0.3), 0.016, "head")
    # The side table with rounded ends, a lamp, a place for a drink, and a cupboard below.
    part.pad((-0.02, 0.40, 0.33), (0.80, 0.28, 0.62), 0.05, "hard", inner=4, steps=5)
    part.pad((-0.02, 0.255, 0.40), (0.30, 0.012, 0.34), 0.0059, "trim", inner=1, steps=3)
    part.pad((-0.02, 0.395, 0.662), (0.82, 0.31, 0.034), 0.0169, "wood", steps=5, inner=4)
    part.disc((-0.22, 0.40, 0.679), 0.048, 0.004, "metal", turns=40, bevel=0.4)
    part.disc((0.14, 0.41, 0.679), 0.036, 0.10, "pane", turns=36, bevel=0.05)
    part.tube(smooth3([(-0.40, 0.45, 0.68), (-0.40, 0.45, 0.82), (-0.395, 0.445, 0.90), (-0.36, 0.42, 0.945), (-0.31, 0.385, 0.95)]), 0.0065, "metal", turns=14)
    part.pad((-0.285, 0.368, 0.944), (0.085, 0.045, 0.022), 0.0109, "metal", steps=5, inner=2, rotation=turn("z", -35))
    part.pad((-0.285, 0.368, 0.934), (0.066, 0.030, 0.010), 0.0049, "accent", steps=3, inner=1, rotation=turn("z", -35))
    # In front: a wide screen in a soft frame, a shelf, and the opening for the feet below it.
    part.at((0.505, 0.14, 0), turn("z", 14))
    part.pad((0.0, 0, 0.98), (0.07, 0.70, 0.64), 0.034, "hard", inner=4, steps=6)
    part.pad((-0.036, 0, 0.985), (0.012, 0.64, 0.545), 0.0059, "head", inner=4, steps=3)
    part.pad((-0.046, 0.0, 1.03), (0.020, 0.57, 0.36), 0.0099, "dark", steps=4, inner=1)
    part.plate((-0.0567, 0.0, 1.031), 0.535, 0.315, "screen")
    part.pad((-0.045, 0.0, 0.795), (0.012, 0.50, 0.006), 0.0029, "metal", steps=2, inner=1)
    part.pad((-0.075, 0.0, 0.685), (0.17, 0.69, 0.034), 0.0169, "wood", steps=5, inner=4)
    part.pad((0.0, 0.255, 0.35), (0.09, 0.17, 0.66), 0.04, "hard", inner=2, steps=5)
    part.pad((0.0, -0.31, 0.35), (0.09, 0.08, 0.66), 0.04, "hard", inner=2, steps=5)
    part.pad((0.10, -0.06, 0.40), (0.02, 0.50, 0.52), 0.008, "belt", steps=2, inner=2)
    part.pad((0.0, -0.06, 0.25), (0.26, 0.44, 0.10), 0.045, "seat", puff=0.014, inner=6, steps=5)
    part.pad((-0.03, -0.06, 0.12), (0.18, 0.42, 0.20), 0.03, "trim", inner=2)
    part.pad((-0.10, 0.0, 0.662), (0.010, 0.56, 0.010), 0.0049, "accent", steps=2, inner=1)
    # A coat hook, and the headset on it.
    part.disc((-0.036, 0.312, 1.20), 0.012, 0.03, "metal", axis="-x", turns=20)
    part.back()
    # The sliding door toward the aisle.
    part.pad((0.30, -0.535, 0.60), (0.38, 0.026, 0.94), 0.0129, "wood", steps=5, inner=4)
    part.pad((0.13, -0.516, 0.62), (0.018, 0.018, 0.34), 0.0089, "metal", steps=4, inner=1)
    # What one can press beside the seat.
    part.pad((0.20, 0.275, 0.684), (0.14, 0.05, 0.010), 0.0049, "dark", steps=3, inner=1)
    for i in range(4):
        part.disc((0.155 + i * 0.03, 0.275, 0.688), 0.008, 0.003, "accent", turns=16)
    return part


def suite():
    """First Class behind high walls: an armchair, a wide screen, wood and a lamp. 2.1 m long, 1.4 m wide."""
    part = Part("suite")
    part.at((-0.42, -0.06, 0))
    cushioned(part, 0.62, 0.60, 0.46, kind="head", lean=15, thick=0.17, wings=0.06)
    belt(part, 0.62, 0.46)
    part.pad((0, 0, 0.18), (0.54, 0.58, 0.30), 0.04, "trim", inner=1)
    for side in (-1, 1):
        part.pad((0.02, side * 0.385, 0.62), (0.56, 0.13, 0.08), 0.035, "head", inner=4, puff=0.006)
        part.pad((0.02, side * 0.385, 0.40), (0.54, 0.11, 0.42), 0.03, "head", inner=2)
    part.pad((-0.10, 0.02, 0.68), (0.13, 0.42, 0.30), 0.06, "seat", puff=0.03, inner=5, rotation=turn("y", -22))
    part.back()
    path = [(0.36, -0.69), (0.0, -0.695), (-0.55, -0.695), (-0.95, -0.68), (-1.02, -0.55), (-1.03, 0), (-1.02, 0.55), (-0.96, 0.68)]
    part.fence(smooth(path), 0.02, 1.38, 0.05, "wood")
    part.pad((-0.99, 0, 0.72), (0.03, 1.2, 1.2), 0.012, "head", steps=2, inner=2)
    for y in (-0.4, -0.13, 0.13, 0.4):
        part.pad((-0.972, y, 0.95), (0.03, 0.25, 0.68), 0.014, "head", inner=4, puff=0.012)
    # Console under the window.
    part.pad((-0.05, 0.56, 0.32), (1.55, 0.24, 0.60), 0.03, "hard", inner=2)
    part.pad((-0.05, 0.555, 0.64), (1.58, 0.27, 0.035), 0.014, "wood", steps=2, inner=6)
    part.disc((-0.72, 0.56, 0.655), 0.05, 0.012, "metal")
    part.tube([(-0.72, 0.56, 0.66), (-0.72, 0.56, 0.82)], 0.009, "metal")
    rows = [[(-0.72 + r * math.cos(a), 0.56 + r * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 28, False)] for r, z in ((0.075, 0.82), (0.055, 0.98))]
    part.grid(rows, "accent", close=True)
    part.disc((-0.35, 0.56, 0.658), 0.04, 0.10, "pane", bevel=0.04)
    # The far end: a screen over an ottoman.
    part.pad((1.0, 0, 0.72), (0.05, 1.36, 1.36), 0.02, "wood", inner=2)
    part.pad((0.965, 0, 1.0), (0.03, 0.86, 0.52), 0.012, "dark", steps=2, inner=1)
    part.plate((0.949, 0, 1.0), 0.81, 0.46, "screen")
    part.pad((0.86, 0, 0.69), (0.26, 1.2, 0.035), 0.014, "wood", steps=2, inner=4)
    part.pad((0.80, -0.06, 0.40), (0.34, 0.6, 0.13), 0.05, "head", inner=5, puff=0.016)
    part.pad((0.80, -0.06, 0.18), (0.30, 0.54, 0.32), 0.03, "trim", inner=1)
    part.pad((0.93, 0, 0.665), (0.012, 1.1, 0.012), 0.004, "accent", steps=1, inner=1)
    part.pad((0.62, -0.695, 0.69), (0.52, 0.03, 1.36), 0.012, "wood", steps=2, inner=2)
    part.pad((0.40, -0.672, 0.72), (0.018, 0.024, 0.42), 0.007, "metal", steps=2, inner=1)
    return part


def galley():
    """The front of a kitchen: carts below, ovens and boxes above. 1 m wide, looking backward (-X)."""
    part = Part("galley")
    part.pad((0.02, 0, 1.0), (0.04, 1.0, 1.98), 0.008, "bin", steps=2, inner=2)
    for i in range(3):
        y = -0.33 + i * 0.33
        part.pad((-0.008, y, 0.52), (0.025, 0.305, 0.96), 0.01, "hard", steps=2, inner=2)
        part.pad((-0.024, y, 0.93), (0.012, 0.2, 0.03), 0.005, "metal", steps=2, inner=1)
        part.pad((-0.024, y, 0.10), (0.012, 0.24, 0.06), 0.005, "trim", steps=2, inner=1)
        part.pad((-0.022, y + 0.09, 0.80), (0.01, 0.05, 0.05), 0.004, "sign", steps=1, inner=1)
    part.pad((-0.10, 0, 1.035), (0.26, 1.0, 0.03), 0.012, "metal", steps=2, inner=2)
    for i in range(2):
        y = -0.25 + i * 0.3
        part.pad((-0.006, y, 1.32), (0.025, 0.28, 0.36), 0.012, "metal", steps=2, inner=1)
        part.pad((-0.022, y + 0.01, 1.30), (0.012, 0.2, 0.24), 0.008, "dark", steps=2, inner=1)
        part.pad((-0.024, y - 0.115, 1.32), (0.014, 0.018, 0.22), 0.006, "trim", steps=2, inner=1)
        part.pad((-0.022, y, 1.475), (0.01, 0.2, 0.03), 0.003, "screen", steps=1, inner=1)
    part.pad((-0.006, 0.35, 1.32), (0.025, 0.26, 0.36), 0.012, "dark", steps=2, inner=1)
    part.pad((-0.06, 0.35, 1.22), (0.1, 0.1, 0.12), 0.02, "metal", inner=1)
    part.pad((-0.05, 0.35, 1.40), (0.08, 0.16, 0.06), 0.012, "metal", steps=2, inner=1)
    for i in range(3):
        part.pad((-0.006, -0.33 + i * 0.33, 1.72), (0.025, 0.31, 0.34), 0.01, "bin", steps=2, inner=2)
        part.pad((-0.022, -0.33 + i * 0.33, 1.60), (0.014, 0.05, 0.05), 0.006, "belt", steps=2, inner=1)
    part.pad((-0.03, 0, 1.93), (0.05, 0.96, 0.02), 0.006, "glow", steps=1, inner=1)
    return part


def lavatory():
    """The door of a lavatory, looking backward (-X), 0.62 m wide."""
    part = Part("lavatory")
    part.pad((0.01, 0, 0.97), (0.04, 0.70, 1.94), 0.01, "trim", steps=2, inner=2)
    for side in (-1, 1):
        part.pad((-0.012, side * 0.151, 0.965), (0.02, 0.292, 1.84), 0.008, "bin", steps=2, inner=2)
    part.pad((-0.024, 0.0, 0.965), (0.012, 0.018, 1.84), 0.004, "trim", steps=1, inner=1)
    part.pad((-0.028, -0.055, 1.02), (0.02, 0.035, 0.16), 0.008, "metal", steps=2, inner=1)
    part.pad((-0.026, -0.055, 1.18), (0.012, 0.06, 0.03), 0.004, "accent", steps=1, inner=1)
    part.plate((-0.0235, 0.16, 1.52), 0.12, 0.12, "sign")
    for i in range(6):
        part.pad((-0.022, 0.151, 0.16 + i * 0.022), (0.012, 0.2, 0.008), 0.003, "trim", steps=1, inner=1)
    return part


SEATS = {"economy": economy, "recliner": recliner, "shellseat": shellseat, "pod": pod, "suite": suite}


def closed(y0, y1, x, h, name):
    """A wall across the end of the piece of cabin that is baked."""
    part = Part(name)
    part.grid([[(x, y, z) for y in np.linspace(y0, y1, 3)] for z in np.linspace(0, h, 3)], "wall", flip=x > 0)
    return part


def lit(shape, count):
    """The three groups of lamps for a piece of cabin of `count` panels."""
    f, long = shape.f, shape.long
    lamps, windows, mood = [], [], []
    _, _, top = shape.bins()
    edge, z = top[-1]
    for i in range(count):
        x = (i - (count - 1) / 2) * long
        for side in (1, -1):
            lamps.append(lamp((x, side * (edge + 0.02), z + 0.035), (long, 0.04), (0, -side * 0.75, 0.65), 9))
            mood.append(lamp((x, side * (shape.wall(shape.low) - 0.03), shape.low - 0.006), (long, 0.03), (0, side * 0.35, -1), 5))
            if shape.twin:
                lamps.append(lamp((x, side * (shape.twin - 0.0), 2.135), (long, 0.04), (0, side * 0.75, 0.65), 7))
            for cx in (-long / 4, long / 4):
                y = shape.wall(f["sill"]) + 0.12
                windows.append(lamp((x + cx, side * y, f["sill"]), (f["win"][0] * 0.95, f["win"][1] * 0.95), (0, -side, -0.12), 22 * f["win"][0] * f["win"][1] / 0.08))
    return [lamps, windows, mood]


def assemble(shape, count):
    """A piece of cabin. Returns the middle panels, which get baked, and puts copies around them."""
    long = shape.long
    window = side_wall(shape, "window", "window").make()
    parts = {"window": window, "floor": floor(shape).make(), "roof": roof(shape, "roof", False).make()}
    if shape.twin:
        parts["bins"] = roof(shape, "bins", True).make()
    window.data.materials  # Panes let the light through while baking: they are taken out below.
    copies = []
    for i in range(count):
        x = (i - (count - 1) // 2) * long
        for name in ("window", "floor", "bins" if shape.twin else "roof"):
            for side in ((1, -1) if name == "window" else (1,)):
                if x == 0 and side == 1:
                    continue
                copy = bpy.data.objects.new(f"copy", parts[name].data)
                copy.location.x = x
                copy.scale.y = side
                bpy.context.scene.collection.objects.link(copy)
                copies.append(copy)
    for sign in (-1, 1):
        closed(-shape.half, shape.half, sign * long * count / 2, shape.f["h"] + 0.1, "end").make()
    return parts, copies


def no_glass():
    """Glass would block the lamps behind it."""
    import solid
    glass = solid.material("pane")
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0


def shells(names):
    for name in names:
        clear()
        shape = Shape(name)
        no_glass()
        parts, copies = assemble(shape, 5)
        count = 5
        # Rows of seats, because they shade the floor and the wall.
        w = 0.5
        across = [0.0] if not shape.twin else [0.0]
        edge = shape.wall(0.6) - 0.08
        side = 2 if shape.half < 1.7 and name != "737" else 3 if shape.half < 1.9 or shape.half > 2.7 else 2
        seat = economy().make()
        spots = [s * (edge - w * (i + 0.5)) for i in range(side) for s in (1, -1)]
        if shape.twin:
            n = round(shape.twin * 2 / w)
            spots += [(i - (n - 1) / 2) * w for i in range(n)]
        for row in range(-3, 4):
            for y in spots:
                copy = bpy.data.objects.new("seat", seat.data)
                copy.location = (row * 0.79, y, 0)
                bpy.context.scene.collection.objects.link(copy)
        bpy.data.objects.remove(seat)
        lamps = lit(shape, count)
        order = ["window", "floor", "bins" if shape.twin else "roof"]
        # The other panels stand in the same place, one after the other.
        for swap in ("plain", "door"):
            parts[swap] = side_wall(shape, swap, swap).make()
        parts["shade"] = shade(shape).make()
        parts["shade"].location.z = shape.f["sill"] + shape.f["win"][1] / 2
        others = [name for name in parts if name not in order]
        unwrap(list(parts.values()))
        for name_ in others:
            parts[name_].hide_render = True
        images = pictures(2560)
        bake([parts[p] for p in order], lamps, images)
        for name_ in others:
            away = "bins" if name_ == "roof" else "window" if name_ in ("plain", "door") else None
            if away:
                parts[away].hide_render = True
            parts[name_].hide_render = False
            bake([parts[name_]], lamps, images)
            parts[name_].hide_render = True
            if away:
                parts[away].hide_render = False
        every = list(parts.values())
        keep(images, OUT / f"{name}-light.webp")
        export(every, OUT / f"{name}.glb")
        faces = {k: len(p.data.polygons) for k, p in parts.items()}
        print(f"DONE {name}: {faces}, {(OUT / f'{name}.glb').stat().st_size // 1024} KB", flush=True)
        profile(name, shape)


def profile(name, shape):
    """What the app has to know to put things in the right place."""
    path = Path(__file__).resolve().parents[2] / "src" / "cabin" / "shells.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    known[name] = {
        "width": shape.f["w"], "height": shape.f["h"], "panel": round(shape.long, 3), "sill": shape.f["sill"],
        "window": shape.f["win"], "twin": bool(shape.twin), "bins": shape.low,
        "wall": [[round(z, 2), round(shape.wall(z), 3)] for z in np.linspace(0, 2.4, 25)],
    }
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(dict(sorted(known.items())), separators=(",", ":")) + "\n")


def seats():
    """Every seat gets its light where it would stand in a 787, by the window."""
    clear()
    shape = Shape("787")
    no_glass()
    assemble(shape, 5)
    lamps = lit(shape, 5)
    edge = shape.wall(0.6) - 0.08
    made = []
    plan = {  # Name: place across, distance to the next.
        "economy": (edge - 0.75, 0.79), "recliner": (edge - 0.4, 0.97), "shellseat": (edge - 0.4, 1.5),
        "pod": (edge - 0.52, 1.17), "suite": (edge - 0.66, 2.12),
        "arm": (edge - 0.5, 9), "armwide": (edge - 1.0, 9), "galley": (0.9, 9), "lavatory": (0.9, 9),
    }
    build = {**SEATS, "arm": lambda: arm("arm", 0.055), "armwide": lambda: arm("armwide", 0.07), "galley": galley, "lavatory": lavatory}
    for name in plan:
        one = build[name]().make()
        one.hide_render = True
        made.append(one)
    unwrap(made)
    images = pictures(3584)
    for one, (name, (y, step)) in zip(made, plan.items()):
        one.hide_render = False
        one.location.y = y
        around = []
        if name in SEATS:
            for i in (-1, 0, 1):
                for j in ((-1, 0, 1) if name == "economy" else (0,)):
                    if i or j:
                        copy = bpy.data.objects.new("n", one.data)
                        copy.location = (i * step, y + j * 0.5, 0)
                        bpy.context.scene.collection.objects.link(copy)
                        around.append(copy)
        bake([one], lamps, images)
        for o in (one, *around):
            o.hide_render = True
        for o in around:
            bpy.data.objects.remove(o)
        print("baked", name, len(one.data.polygons), flush=True)
    keep(images, OUT / "seats-light.webp")
    far = [far_copy(o, 0.16) for o in made if o.name in SEATS]
    export([*made, *far], OUT / "seats.glb")
    print(f"DONE seats: {(OUT / 'seats.glb').stat().st_size // 1024} KB", flush=True)


wanted = sys.argv[sys.argv.index("--") + 1:]
if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("World")
bpy.context.scene.world.use_nodes = True
bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
OUT.mkdir(parents=True, exist_ok=True)
if wanted[0] == "seats":
    seats()
elif wanted[0] == "shell":
    shells(wanted[1:] or SHELLS)
