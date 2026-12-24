"""Works out where the landing gear of every type stands, for src/aircraft/gear.ts.

    blender -b --factory-startup -P tools/aircraft/gear.py

Wheels were measured in the side views of the makers' drawings (see compare.py): how far behind the nose, how
large, and how high the ground is below the top of the fin. Those of the A220 and the ATR come from the wheels of
the open models. How far apart the legs stand is the wheel track that the makers publish for planning airports.
"""
import json
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
# Top above the ground; nose wheels: behind the nose, radius; then legs: (axles behind the nose), side, radius, wheels per axle.
GEAR = {
    "a318-100": (11.70, (5.07, .38), [((15.32,), 3.80, .58, 2)]),
    "a319-100": (11.67, (5.07, .38), [((16.11,), 3.80, .58, 2)]),
    "a320-200": (11.96, (5.07, .38), [((17.72,), 3.80, .59, 2)]),
    "a321-200": (11.69, (5.08, .38), [((21.99,), 3.80, .59, 2)]),
    "a220-100": (11.61, (3.41, .33), [((18.50,), 3.37, .535, 2)]),
    "a220-300": (11.61, (3.41, .33), [((20.48,), 3.37, .535, 2)]),
    "a330-200": (16.78, (6.67, .53), [((27.92, 29.90), 5.34, .70, 2)]),
    "a330-300": (16.24, (6.67, .53), [((31.06, 33.04), 5.34, .70, 2)]),
    "a330-900": (16.33, (6.67, .53), [((31.06, 33.04), 5.34, .70, 2)]),
    "a340-300": (16.21, (6.67, .53), [((31.12, 33.10), 5.34, .70, 2), ((32.11,), 0, .62, 2)]),
    "a350-900": (17.40, (4.62, .53), [((32.36, 34.38), 5.30, .68, 2)]),
    "a350-1000": (17.47, (4.64, .53), [((35.64, 37.10, 38.55), 5.37, .68, 2)]),
    "a380-800": (24.20, (4.97, .63), [((32.72, 34.42), 6.23, .70, 2), ((35.15, 36.85, 38.55), 2.63, .70, 2)]),
    "717-200": (8.71, (2.29, .33), [((20.06,), 2.44, .53, 2)]),
    "737-700": (12.18, (4.18, .34), [((16.78,), 2.86, .565, 2)]),
    "737-800": (12.06, (4.15, .34), [((19.74,), 2.86, .565, 2)]),
    "737-900": (12.05, (4.06, .34), [((21.23,), 2.86, .565, 2)]),
    "737-max-8": (12.35, (4.09, .34), [((19.68,), 2.86, .57, 2)]),
    "737-max-9": (12.35, (4.13, .34), [((21.30,), 2.86, .57, 2)]),
    "747-400": (19.35, (7.75, .62), [((31.08, 32.55), 5.50, .62, 2), ((34.15, 35.63), 1.92, .62, 2)]),
    "747-8i": (19.13, (7.60, .64), [((35.08, 36.52), 5.50, .66, 2), ((38.16, 39.60), 1.92, .66, 2)]),
    "757-200": (13.55, (4.98, .39), [((22.71, 23.86), 3.66, .51, 2)]),
    "757-300": (13.30, (4.97, .39), [((26.72, 27.94), 3.66, .51, 2)]),
    "767-300er": (15.80, (4.91, .47), [((26.79, 28.15), 4.65, .63, 2)]),
    "767-400er": (16.29, (4.46, .47), [((29.93, 31.30), 4.65, .64, 2)]),
    "777-200er": (17.87, (5.90, .53), [((30.31, 31.77, 33.25), 5.49, .67, 2)]),
    "777-200lr": (17.91, (5.90, .53), [((30.31, 31.77, 33.25), 5.49, .67, 2)]),
    "777-300er": (18.14, (5.90, .53), [((35.64, 37.10, 38.58), 5.49, .67, 2)]),
    "787-8": (16.96, (5.41, .51), [((27.46, 28.93), 4.90, .69, 2)]),
    "787-9": (16.58, (5.32, .51), [((30.38, 31.89), 4.90, .70, 2)]),
    "787-10": (16.66, (5.32, .51), [((33.44, 34.95), 4.90, .71, 2)]),
    "atr-72-600": (7.65, (2.45, .25), [((13.22,), 2.05, .42, 2)]),
}
GEAR["a320neo"], GEAR["a321neo"] = GEAR["a320-200"], GEAR["a321-200"]

made = {}
for file, (high, (nose_at, nose_r), legs) in sorted(GEAR.items()):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "public" / "aircraft" / f"{file}.glb"))
    points, faces, hull = [], [], []
    for thing in bpy.data.objects:
        if thing.type != "MESH":
            continue
        first = len(points)
        points += [thing.matrix_world @ v.co for v in thing.data.vertices]
        faces += [[first + v for v in p.vertices] for p in thing.data.polygons]
    tree = BVHTree.FromPolygons(points, faces)
    front, top = max(p.x for p in points), max(p.z for p in points)
    ground = top - high

    def leg(axles, side, r, wheels):
        x = front - sum(axles) / len(axles)
        hit = tree.ray_cast(Vector((x, side, ground)), Vector((0, 0, 1)))[0]
        return dict(x=round(x, 2), side=round(side, 2), radius=r, wheels=wheels, axles=[round(front - a - x, 2) for a in axles], top=round(hit.z + 0.12 if hit else ground + 3, 2))

    all_ = [leg((nose_at,), 0, nose_r, 2)]
    for axles, side, r, wheels in legs:
        all_ += [leg(axles, s, r, wheels) for s in ((side, -side) if side else (0,))]
    # Where small things are fixed to the skin, as src/aircraft/gear.ts wants them.
    rear = min(p.x for p in points)
    long = front - rear

    def skin(x, way, y=0.0):
        hit = tree.ray_cast(Vector((x, y, way * 40)), Vector((0, 0, -way)))[0]
        return round(hit.z, 3) if hit else None

    roof = [[round(front - long * f, 2), skin(front - long * f, 1)] for f in (0.24, 0.42, 0.56)]
    below = [[round(front - long * f, 2), skin(front - long * f, -1)] for f in (0.19, 0.47, 0.64)]
    axis = (roof[0][1] + skin(front - long * 0.24, -1)) / 2
    radius = roof[0][1] - axis
    probes = []
    for back, high in ((0.055, -0.05), (0.062, -0.2)):
        x, z = front - long * back, axis + radius * high
        # Between two points of the mesh a ray may slip through, so a few are sent.
        hit = next((h for d in (0, 0.02, -0.03, 0.05) if (h := tree.ray_cast(Vector((x + d, 20, z + d)), Vector((0, -1, 0)))[0])), None)
        if hit:
            probes.append([round(x, 2), round(hit.y, 3), round(z, 2)])
    made[file] = dict(ground=round(ground, 2), legs=all_, roof=roof, below=below, probes=probes)
    print("GEAR", file, round(ground, 2), [round(l["top"] - ground, 2) for l in all_], flush=True)
(ROOT / "src" / "aircraft" / "gear.json").write_text(json.dumps(made, separators=(",", ":")).replace('},"', '},\n"') + "\n", encoding="utf8", newline="\n")
