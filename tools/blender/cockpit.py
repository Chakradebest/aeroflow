"""Builds two flight decks: with sidesticks, as Airbus has, and with yokes, as Boeing has.

    blender -b --factory-startup -P tools/blender/cockpit.py

Not one type in particular: the arrangement follows each maker's recent aircraft. APPROXIMATE. The middle of
the instrument panel is at X = 1.5, forward is +X, left +Y, the floor is at Z = 0.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from solid import Part, bake, clear, export, keep, lamp, turn  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "public" / "cabin"
WIDE = 1.45  # Half the width of the room.


def chair(part, y):
    part.at((0.45, y, 0))
    part.pad((0, 0, 0.50), (0.48, 0.46, 0.12), 0.05, "seat", puff=0.012, inner=6)
    part.pad((0, 0, 0.36), (0.42, 0.42, 0.18), 0.03, "trim", inner=1)
    part.pad((0, 0, 0.14), (0.26, 0.24, 0.28), 0.03, "metal", inner=1)
    part.at((-0.22, 0, 0.52), turn("y", -10))
    bend = lambda x, y, z: (x + 0.02 * math.sin(z * 5) + 0.4 * y * y, y, z)
    part.pad((0, 0, 0.33), (0.11, 0.47, 0.66), 0.045, "seat", puff=0.014, inner=8, shape=bend)
    part.pad((0.01, 0, 0.77), (0.09, 0.27, 0.17), 0.04, "head", inner=4, puff=0.006)
    part.pad((-0.06, 0, 0.35), (0.03, 0.44, 0.64), 0.014, "hard", inner=4, shape=lambda x, y, z: (x + 0.3 * y * y, y, z))
    for s in (-1, 1):
        part.pad((0.075, s * 0.11, 0.36), (0.014, 0.045, 0.62), 0.004, "belt", steps=1, inner=8, shape=lambda x, y, z: (x + 0.02 * math.sin(z * 5), y, z))
    part.back()
    for s in (-1, 1):
        part.pad((-0.02, s * 0.285, 0.74), (0.34, 0.055, 0.05), 0.02, "hard", inner=4)
        part.pad((-0.18, s * 0.285, 0.62), (0.05, 0.04, 0.24), 0.014, "trim", steps=2, inner=1)
    part.pad((0.06, 0, 0.575), (0.07, 0.07, 0.03), 0.012, "metal", steps=2, inner=1)
    part.back()


def knob(part, y, z, r=0.014, kind="hard"):
    part.disc((0, y, z), r, 0.02, kind, axis="-x", bevel=0.25, turns=16)


def display(part, x, y, z, w, h, tilt, name):
    part.at((x, y, z), turn("y", tilt))
    part.pad((0.012, 0, 0), (0.03, w + 0.03, h + 0.03), 0.01, "dark", steps=2, inner=1)
    part.plate((-0.004, 0, 0), w, h, name)
    for i in (-1, 1):
        part.pad((-0.004, i * (w / 2 + 0.007), -h * 0.38), (0.008, 0.008, 0.012), 0.002, "trim", steps=1, inner=1)
    part.back()


def switches(part, rows, cols, wide, deep, seed, guard=0.12):
    """A field of buttons, knobs and guarded switches on a flat panel looking down (-Z)."""
    chance = np.random.default_rng(seed)
    part.pad((0, 0, 0.006), (deep, wide, 0.014), 0.004, "trim", steps=1, inner=1)
    for i in range(rows):
        for j in range(cols):
            x, y = (i + 0.5) / rows * deep - deep / 2, (j + 0.5) / cols * wide - wide / 2
            kind = chance.random()
            if kind < 0.55:
                part.pad((x, y, -0.004), (deep / rows * 0.55, wide / cols * 0.55, 0.012), 0.002, "dark", steps=1, inner=1)
                if chance.random() < 0.3:
                    part.pad((x, y, -0.0105), (0.004, wide / cols * 0.36, 0.002), 0.0008, "accent", steps=1, inner=1)
            elif kind < 0.8:
                part.at((x, y, 0), turn("x", 180))
                part.disc((0, 0, 0), min(deep / rows, wide / cols) * 0.3, 0.022, "hard", turns=14, bevel=0.3)
                part.back()
            elif kind < 1 - guard:
                part.tube([(x, y, 0), (x + 0.008, y, -0.026)], 0.0035, "metal", turns=6)
            else:
                part.pad((x, y, -0.012), (deep / rows * 0.6, wide / cols * 0.6, 0.024), 0.004, "sign", steps=1, inner=1)


def room(part, style):
    """Floor, side walls, the wall behind, and the frames of the windows."""
    part.inside = lambda x, y, z: (0.3, 0, 1.2)
    part.grid([[(x, y, 0) for y in np.linspace(-WIDE, WIDE, 24)] for x in np.linspace(-1.5, 2.2, 28)], "floor")
    # Half the outline of the room from above: from the middle of the nose around to the door.
    plan = np.array([(2.02, 0.0), (1.98, 0.32), (1.86, 0.66), (1.58, 0.98), (1.18, 1.22), (0.60, 1.37), (-0.1, WIDE), (-1.5, WIDE)])
    lean = lambda z: 1 - 0.30 * max(0, z - 1.02) ** 1.15  # The windows lean back.

    def at(p, z, side):
        x = p[0] - (0.55 * max(0, z - 1.0) * max(0, (p[0] - 0.2) / 1.8))
        return (x, side * p[1] * lean(z), z)

    sill, top = 1.03, 1.58
    for side in (1, -1):
        dense = np.concatenate([np.linspace(a, b, 9)[:-1] for a, b in zip(plan[:-1], plan[1:])] + [plan[-1:]])
        for low, high, kind, n in ((0, 0.72, "hard", 10), (0.72, sill, "trim", 6), (top, 1.80, "trim", 5)):
            part.grid([[at(p, z, side) for p in dense] for z in np.linspace(low, high, n)], kind, flip=side > 0)
        # Behind the side windows there is wall.
        back = dense[dense[:, 0] < 0.02]
        part.grid([[at(p, z, side) for p in back] for z in np.linspace(sill, top, 10)], "wall", flip=side > 0)
        # Posts between the panes: middle, two at the front, one at the side, and the last one.
        for i, thick in ((0, 0.035), (2, 0.05), (4, 0.055), (6, 0.06)):
            p = plan[i]
            line = [at(p, z, side) for z in np.linspace(sill - 0.02, top + 0.02, 7)]
            part.tube(line, thick * 0.72, "trim", turns=12)
        for z in (sill, top):
            part.tube([at(p, z, side) for p in dense[dense[:, 0] > -0.12]], 0.028, "trim", turns=10)
        part.grid([[at(p, z, side) for p in dense[dense[:, 0] > -0.1]] for z in (sill, (sill + top) / 2, top)], "pane", flip=side > 0)
        # A shelf along the side, with charts and a lamp.
        part.pad((0.45, side * 1.16, 0.66), (1.25, 0.36, 0.06), 0.02, "trim", inner=3)
        part.pad((0.45, side * 1.2, 0.34), (1.2, 0.26, 0.6), 0.03, "hard", inner=2)
        part.pad((0.35, side * 1.17, 0.695), (0.30, 0.2, 0.012), 0.004, "sign", steps=1, inner=1)
        part.tube([(0.86, side * 1.2, 1.6), (0.95, side * 1.12, 1.52), (0.98, side * 1.05, 1.46)], 0.008, "metal")
        part.disc((0.98, side * 1.05, 1.42), 0.022, 0.05, "dark")
    # The ceiling closes the room.
    ring = [[at(p, 1.80, side) for p in np.concatenate([np.linspace(a, b, 7)[:-1] for a, b in zip(plan[:-1], plan[1:])] + [plan[-1:]])] for side in (1, -1)]
    rows = []
    for t in np.linspace(0, 1, 15):
        rows.append([(a[0], a[1] * (1 - t) + b[1] * t, 1.80 + 0.16 * math.sin(math.pi * t) * min(1, (1.9 - a[0]) / 0.6)) for a, b in zip(*ring)])
    part.grid(rows, "roof")
    # The wall behind, with its door.
    part.grid([[(-1.5, y, z) for y in np.linspace(-WIDE, WIDE, 24)] for z in np.linspace(0, 2.0, 18)], "wall", flip=True)
    part.pad((-1.485, 0, 0.95), (0.04, 0.68, 1.88), 0.012, "bin", steps=2, inner=2)
    part.pad((-1.455, -0.26, 0.98), (0.03, 0.05, 0.16), 0.01, "metal", steps=2, inner=1)
    part.disc((-1.462, 0, 1.5), 0.02, 0.01, "dark", axis="x")
    for side in (1, -1):
        part.pad((-1.40, side * 0.95, 1.0), (0.2, 0.86, 1.95), 0.02, "hard", inner=2)
        for i in range(6):
            part.at((-1.298, side * 0.95, 0.35 + i * 0.27), turn("y", 90))
            switches(part, 4, 12, 0.72, 0.2, 40 + i + (side > 0) * 9)
            part.back()


def flightdeck(style):
    part = Part(f"cockpit_{style}")
    airbus = style == "sidestick"
    room(part, style)
    part.inside = None
    for y in (0.55, -0.55):
        chair(part, y)
    # The panel with its displays, and the glare shield above it.
    lean = -14
    part.pad((1.52, 0, 0.80), (0.05, 2.02, 0.50), 0.02, "trim", inner=4, rotation=turn("y", lean))
    shield = lambda x, y, z: (x - 0.10 * (y / 1.1) ** 2, y, z - 0.05 * max(0, abs(y) - 0.45) ** 2)
    part.pad((1.50, 0, 1.085), (0.62, 2.14, 0.045), 0.02, "dark", inner=14, shape=shield)
    # Autopilot panel on the edge of the shield.
    part.pad((1.205, 0, 1.10), (0.09, 0.96, 0.095), 0.012, "trim", steps=2, inner=2)
    for i, y in enumerate(np.linspace(0.40, -0.40, 5)):
        part.pad((1.158, y, 1.122), (0.008, 0.085, 0.026), 0.002, "dark", steps=1, inner=1)
        part.plate((1.1535, y, 1.122), 0.072, 0.019, f"readout{i}")
        part.at((1.16, 0, 0))
        knob(part, y, 1.083, 0.013)
        part.back()
        part.pad((1.158, y - 0.05 if i < 4 else y + 0.05, 1.083), (0.008, 0.024, 0.02), 0.002, "accent" if i in (1, 2) else "dark", steps=1, inner=1)
    if airbus:
        big = [(0.80, "pfd"), (0.48, "nav"), (0.0, "engine"), (-0.48, "nav"), (-0.80, "pfd")]
        for y, name in big:
            display(part, 1.475, y, 0.86, 0.25, 0.25, lean, name)
        display(part, 1.40, 0, 0.555, 0.25, 0.22, lean - 24, "system")
    else:
        for y, name in ((0.72, "pfd"), (0.33, "nav"), (-0.33, "nav"), (-0.72, "pfd")):
            display(part, 1.475, y, 0.86, 0.34, 0.25, lean, name)
        display(part, 1.40, 0, 0.555, 0.34, 0.24, lean - 24, "engine")
    # Standby instrument, gear lever and clocks.
    part.at((1.475, 0, 0), turn("y", 0))
    part.pad((0.01, -0.20 if airbus else 0.0, 0.93), (0.03, 0.085, 0.085), 0.01, "dark", steps=2, inner=1)
    part.plate((-0.0065, -0.20 if airbus else 0.0, 0.93), 0.066, 0.066, "pfd")
    part.tube([(-0.0, -0.21, 0.80), (-0.05, -0.21, 0.79), (-0.055, -0.21, 0.74)], 0.008, "metal")
    part.disc((-0.055, -0.21, 0.715), 0.026, 0.018, "sign")
    part.back()
    # Between the pilots: thrust levers, flaps, radios, printer.
    part.pad((0.72, 0, 0.31), (1.30, 0.42, 0.60), 0.03, "hard", inner=3)
    part.pad((0.72, 0, 0.625), (1.28, 0.43, 0.03), 0.01, "trim", steps=2, inner=3)
    for y in ((0.045, -0.045)):
        path = [(1.02, y, 0.64), (1.04, y, 0.73), (1.045, y, 0.78)]
        part.tube(path, 0.011, "metal")
        part.pad((1.04, y, 0.80), (0.05, 0.075, 0.045), 0.016, "hard", inner=2)
    for x, y in ((1.02, 0.15), (1.02, -0.15)):
        part.disc((x, y, 0.64), 0.055, 0.02, "dark", turns=26)
        part.tube([(x, y, 0.66), (x - 0.04, y, 0.71)], 0.008, "metal")
        part.pad((x - 0.045, y, 0.72), (0.035, 0.05, 0.025), 0.01, "sign", steps=2, inner=1)
    for i, x in enumerate((0.80, 0.60, 0.40, 0.22)):
        for side in (1, -1):
            part.at((x, side * 0.105, 0.643), turn("x", 180))
            switches(part, 3, 5, 0.18, 0.16, 7 + i * 2 + (side > 0))
            part.back()
    for side in (1, -1):
        display(part, 1.235, side * 0.115, 0.665, 0.15, 0.12, -68, "computer")
        # Pedals.
        for y in (0.44, 0.66):
            part.pad((1.42, side * y, 0.20), (0.03, 0.10, 0.18), 0.012, "metal", steps=2, inner=1, rotation=turn("y", -25))
        if airbus:
            part.disc((0.80, side * 1.05, 0.69), 0.05, 0.03, "dark", turns=24)
            part.tube([(0.80, side * 1.05, 0.72), (0.805, side * 1.05, 0.79)], 0.014, "dark")
            part.pad((0.81, side * 1.045, 0.84), (0.05, 0.045, 0.12), 0.02, "dark", inner=3, rotation=turn("y", 12))
            part.pad((1.24, side * 0.60, 0.66), (0.26, 0.42, 0.018), 0.006, "trim", steps=2, inner=2)
        else:
            y = side * 0.55
            part.tube(smooth_line([(1.30, y, 0.02), (1.26, y, 0.35), (1.18, y, 0.62), (1.08, y, 0.735)]), 0.028, "dark", turns=14)
            for s in (-1, 1):
                part.tube(smooth_line([(1.075, y, 0.74), (1.065, y + s * 0.09, 0.735), (1.05, y + s * 0.15, 0.77), (1.045, y + s * 0.155, 0.87)]), 0.017, "dark", turns=12)
            part.pad((1.06, y, 0.75), (0.035, 0.11, 0.07), 0.014, "hard", inner=2)
    # Overhead.
    for i, (x, z, tilt) in enumerate(((0.98, 1.755, -14), (0.62, 1.835, -8), (0.26, 1.87, -2))):
        for y in (0.255, 0, -0.255):
            part.at((x, y, z), turn("y", -tilt))
            switches(part, 6, 6, 0.235, 0.32, 60 + i * 3 + int(y * 10))
            part.back()
    part.pad((0.62, 0, 1.86), (1.15, 0.80, 0.03), 0.01, "trim", steps=2, inner=2, rotation=turn("y", 8))
    return part


def smooth_line(points):
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 6, False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, p[-2]]


def register():
    """Displays are materials of their own, so that the app can draw on each."""
    import solid
    for name in ("pfd", "nav", "engine", "system", "computer", *(f"readout{i}" for i in range(5))):
        solid.MATERIALS[name] = solid.MATERIALS["screen"]


register()
if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("World")
bpy.context.scene.world.use_nodes = True
bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
for style in ("sidestick", "yoke"):
    clear()
    import solid
    solid.material("pane").node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0
    made = flightdeck(style).make()
    lamps = [
        [lamp((0.3, 0, 1.93), (0.5, 1.0), (0, 0, -1), 14), lamp((-1.0, 0, 1.93), (0.4, 0.8), (0, 0, -1), 8)],
        [lamp((2.6, 0, 1.45), (1.6, 0.9), (-1, 0, -0.15), 150)] + [lamp((1.0, s * 1.75, 1.42), (1.3, 0.7), (-0.25, -s, -0.2), 70) for s in (1, -1)],
        [lamp((1.36, y, 1.055), (0.03, 0.7), (0.35, 0, -1), 2.0) for y in (0.55, -0.55)] + [lamp((0.5, 0, 1.78), (0.5, 0.3), (0, 0, -1), 1.2)],
    ]
    keep([made], bake([made], lamps))
    export([made], OUT / f"cockpit-{style}.glb")
    print(f"DONE {style}: {len(made.data.polygons)} faces, {(OUT / f'cockpit-{style}.glb').stat().st_size // 1024} KB", flush=True)
