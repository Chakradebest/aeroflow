"""Finds engines, wing tips and tail of every model, for src/aircraft/skin.ts and lights.ts.

    blender -b --factory-startup -P tools/aircraft/spots.py
"""
import json
from pathlib import Path
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
found = {}
for file in sorted((ROOT / "public" / "aircraft").glob("*.glb")):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(file))
    points = {}
    for thing in bpy.data.objects:
        if thing.type != "MESH":
            continue
        mesh = thing.data
        # In the coordinates of the mesh, which is what a shader sees. `shift` leads to those of the file.
        at = np.array([v.co for v in mesh.vertices])
        shift = [round(float(v), 3) for v in (thing.location[0], thing.location[2], -thing.location[1])]
        at = np.stack([at[:, 0], at[:, 2], -at[:, 1]], 1)  # as in the file: forward, up, right
        for face in mesh.polygons:
            name = mesh.materials[face.material_index].name.split(".")[0]
            points.setdefault(name, set()).update(face.vertices)
        for name in list(points):
            if isinstance(points[name], set):
                points[name] = at[sorted(points[name])] if points[name] else np.zeros((0, 3))
        kept = found.setdefault("_", {})
        for name, value in points.items():
            kept[name] = np.concatenate([kept[name], value]) if name in kept else value
        points = {}
    parts, hull, fan = (found["_"].get(k, np.zeros((0, 3))) for k in ("parts", "hull", "fan"))
    del found["_"]
    engines = []
    left = fan.copy()
    while len(left):
        # The point furthest forward belongs to a spinner, on the axis of its engine.
        seed = left[np.argmax(left[:, 0])]
        near = np.hypot(left[:, 1] - seed[1], left[:, 2] - seed[2]) < 2.1
        mine = left[near]
        left = left[~near]
        if len(mine) < 24:
            continue
        y, z = (mine[:, 1].min() + mine[:, 1].max()) / 2, (mine[:, 2].min() + mine[:, 2].max()) / 2
        radius = float(np.percentile(np.hypot(mine[:, 1] - y, mine[:, 2] - z), 98))
        if radius < 0.35 or radius > 2.4:
            continue
        around = parts[np.hypot(parts[:, 1] - y, parts[:, 2] - z) < radius * 1.5]
        front = float(mine[:, 0].max())
        lips = around[(around[:, 0] < front + 3) & (around[:, 0] > front - 2)]
        lip = float(np.percentile(lips[:, 0], 99.7)) if len(lips) else front
        engines.append([round(float(v), 2) for v in (lip, y, z, radius, float(mine[:, 0].min()))])
    own = bool(engines) and min(e[3] for e in engines) >= 0.7
    if file.stem.startswith("atr"):
        engines = []
    elif not engines or min(e[3] for e in engines) < 0.7:
        # No fan of its own: the rings around the openings, which lie furthest forward below the wing.
        engines = []
        ahead = parts[(parts[:, 1] + shift[1] < 0.2) & (np.abs(parts[:, 2]) > 3.6) & (np.abs(parts[:, 2]) < 27)]
        while len(ahead) and len(engines) < 4:
            low = ahead[np.argmin(ahead[:, 1])]
            mine = ahead[(np.abs(ahead[:, 2] - low[2]) < 1.9)]
            ahead = ahead[(np.abs(ahead[:, 2] - low[2]) >= 3.2)]
            lip = float(np.percentile(mine[:, 0], 99.7))
            ring = mine[mine[:, 0] > lip - 0.25]
            if len(ring) < 8 or low[1] + shift[1] > -1.2:
                continue
            y, z = (ring[:, 1].min() + ring[:, 1].max()) / 2, (ring[:, 2].min() + ring[:, 2].max()) / 2
            radius = (ring[:, 1].max() - ring[:, 1].min()) / 2 * 0.92
            engines.append([round(float(v), 2) for v in (lip, y, z, radius, lip - radius)])
    engines.sort(key=lambda e: e[2])
    # The open models of these have only a loose cone behind the cowl. livery.ts adds the pipe around it.
    for engine in engines:
        lip, y, z, radius = engine[:4]
        off = np.hypot(parts[:, 1] - y, parts[:, 2] - z)
        cowl = parts[(off > radius * 0.98) & (off < radius * 1.2) & (parts[:, 1] < y - 0.3 * off) & (parts[:, 0] < lip) & (parts[:, 0] > lip - radius * 5)]
        del engine[4:]
        engine += [round(float(cowl[:, 0].min()), 2) if len(cowl) else round(lip - radius * 3, 2), int(file.stem not in ("a330-900", "a350-900", "a350-1000")), int(own)]
    both = np.concatenate([parts, hull])
    tip = parts[np.argmax(np.abs(parts[:, 2]))]
    # Of the fuselage. A fin is among the parts.
    center, half = (hull[:, 0].max() + hull[:, 0].min()) / 2, (hull[:, 0].max() - hull[:, 0].min()) / 2
    mid = hull[np.abs(hull[:, 0] - center) < half * 0.35]
    if len(mid) < 40:
        mid = hull[np.abs(hull[:, 0] - center) < half * 0.7]
    found[file.stem] = {
        "engines": engines[:4],
        "tip": [round(float(v), 2) for v in (tip[0], tip[1], abs(tip[2]))],
        "tail": [round(float(v), 2) for v in hull[np.argmin(hull[:, 0])]],
        "shift": shift,
        "nose": round(float(hull[:, 0].max()), 2),
        "top": round(float(mid[:, 1].max()), 2),
        "belly": round(float(mid[:, 1].min()), 2),
        "wide": round(float(np.percentile(np.abs(hull[:, 2]), 99)), 2),
    }
    print(file.stem, found[file.stem])
(ROOT / "src" / "aircraft" / "spots.json").write_text(json.dumps(found, separators=(",", ":")).replace('},"', '},\n"') + "\n")
