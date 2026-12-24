"""Closes the wheel bays and other openings of the models, which are flown with their gear up.

    blender -b --factory-startup -P tools/aircraft/close.py -- [type ...]

The open models have doors that are drawn open, or none. Here every model is looked at from below, above, both
sides and in between. Where the inside of a surface shows, or a deep box in the belly, the skin around it is continued across.
Run it after build.py and clean_parts.py, on what they made: it is kept in .aircraft-source/open.
"""
import json
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

ROOT = Path(__file__).resolve().parents[2]
OUT, OPEN = ROOT / "public" / "aircraft", ROOT / ".aircraft-source" / "open"
CELL = 0.07
SPOTS = json.loads((ROOT / "src" / "aircraft" / "spots.json").read_text())


def grown(mask, by=1):
    for _ in range(by):
        out = mask.copy()
        out[1:] |= mask[:-1]; out[:-1] |= mask[1:]; out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
        mask = out
    return mask


def slide(a, size, axis, best):
    """Largest or smallest value within `size` cells, along one axis."""
    pad = [(0, 0), (0, 0)]
    pad[axis] = (size // 2, size // 2)
    view = np.lib.stride_tricks.sliding_window_view(np.pad(a, pad, mode="edge"), size // 2 * 2 + 1, axis=axis)
    return best(view, axis=-1)


def labels(mask):
    """Numbers the connected pieces."""
    number = np.where(mask, np.arange(1, mask.size + 1).reshape(mask.shape), 0)
    while True:
        before = number
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            near = np.roll(number, shift, axis)
            edge = [slice(None)] * 2
            edge[axis] = 0 if shift == 1 else -1
            near[tuple(edge)] = 0
            number = np.where(mask, np.maximum(number, near), 0)
        # Long pieces: jump to what the own number was given.
        flat = np.concatenate([[0], number.ravel()])
        number = np.where(mask, np.maximum(number, flat[number]), 0)
        if (number == before).all():
            return number


# Doors of landing gear that hang open, by where they are: from, to, how far aside, and below what height.
LEFT_OVER = {"767-400er": [(-10.5, -2.6, 2.6, -0.9)]}

# The open A220 has no fairing under its wing roots, only the bare tube. Where it goes from and to, seen from the
# main gear, how wide it is under the wings and how low it reaches, all in meters.
# Last, the radius of the tube.
FAIRINGS = {"a220-100": (8.0, -4.0, 2.05, -2.14, 1.84), "a220-300": (8.0, -4.4, 2.05, -2.14, 1.84)}

# Skin that is torn or missing, made anew: from and to along the aircraft, from and to around it in degrees above
# the horizontal, and where the fuselage is whole in front of it and behind it.
SLEEVES = {"atr-72-600": [(-6.35, -7.6, -38, 38, -6.2, -7.7)], "767-400er": [(-2.75, -10.6, -90, -6, 9.6, -10.9)]}


def fairing(file, thing):
    front, rear, wide, low, tube = FAIRINGS[file]
    k = tube / 1.84
    wide, low = wide / k, low / k
    gear = json.loads((ROOT / "src" / "aircraft" / "gear.json").read_text())[file]["legs"][1]["x"]
    root = 6.3 if file.startswith("a220") else 99
    mesh, along, across = thing.data, 48, 28
    points, quads = [], []
    for i in range(along + 1):
        x = gear + front + (rear - front) * i / along
        away = min(x - gear - rear, gear + front - x)
        full = np.clip(away / 3.1, 0, 1)
        full = full * full * (3 - 2 * full)
        # At its ends it dips into the tube. The figures are for one with a radius of 1.84 m.
        # Only below the wing it is wider than the tube. Elsewhere it ends on the tube's side.
        under = np.clip(min(x - gear - 0.9, gear + 7.7 - x) / 1.0, 0, 1)
        under = under * under * (3 - 2 * under)
        front_ = max(0, 1 - ((x - gear - root) / 1.1) ** 2)
        w, d = 1.0 + 0.66 * full + (wide - 1.66) * under + 0.42 * front_, 1.70 + (-low - 1.70) * full
        # Its upper edge hides in the wing, and rises in front of it to meet the root of the leading edge.
        edge = 0.62 + 0.52 * under * np.clip((gear + 5.6 - x) / 0.8, 0, 1)
        for j in range(across + 1):
            turn = np.pi * j / across
            c, s = np.cos(turn), np.sin(turn)
            points.append((x, k * w * np.sign(c) * abs(c) ** 0.55, -k * (edge + (d - edge) * abs(s) ** 0.62)))
    for i in range(along):
        for j in range(across):
            a = i * (across + 1) + j
            quads.append((a, a + across + 1, a + across + 2, a + 1))
    # Painted like the belly in front of it.
    uv, best = mesh.uv_layers.active, None
    for polygon in mesh.polygons:
        middle = thing.matrix_world @ polygon.center
        if mesh.materials[polygon.material_index].name.startswith("hull") and abs(middle.x - gear - front - 1.5) < 2 and abs(middle.y) < 0.5 and middle.z < -1.6 * k:
            best = tuple(np.mean([uv.data[l].uv[k] for l in polygon.loop_indices]) for k in (0, 1))
            break
    made = bpy.data.meshes.new("fairing")
    back = thing.matrix_world.inverted()
    made.from_pydata([back @ Vector(p) for p in points], [], quads)
    layer = made.uv_layers.new(name=uv.name)
    for loop in layer.data:
        loop.uv = best
    made.materials.append(next(m for m in mesh.materials if m.name.startswith("hull")))
    made.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
    patch = bpy.data.objects.new("fairing", made)
    patch.matrix_world = thing.matrix_world
    bpy.context.scene.collection.objects.link(patch)
    bpy.context.view_layer.update()
    normal = made.polygons[len(quads) // 2].normal
    if normal.z > 0:
        made.flip_normals()
    bpy.ops.object.select_all(action="DESELECT")
    patch.select_set(True)
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.object.join()


def smooth(thing):
    """Doors were given light of their own where the fuselage was made longer, and look dented. Here all of the tube
    is lit as round as it is."""
    mesh = thing.data
    normals = [Vector(n.vector) for n in mesh.corner_normals]
    turn = thing.matrix_world.to_3x3().inverted()
    for polygon in mesh.polygons:
        for loop in polygon.loop_indices:
            p = thing.matrix_world @ mesh.vertices[mesh.loops[loop].vertex_index].co
            far = np.hypot(p.y, p.z)
            if -7.5 < p.x < 12 and 1.70 < far < 1.86 and abs(p.y) > 0.3:
                normals[loop] = turn @ Vector((0, p.y / far, p.z / far))
    mesh.normals_split_custom_set(normals)


def sleeve(things, x0, x1, low, high, front, rear):
    hull = next(t for t in things if t.name.startswith("hull"))
    at = np.array([(hull.matrix_world @ v.co)[:] for v in hull.data.vertices])
    clean = at[(at[:, 0] > min(front, rear) - 4) & (at[:, 0] < max(front, rear) + 4)]
    middle = (np.percentile(clean[:, 2], 99.5) + np.percentile(clean[:, 2], 0.5)) / 2
    mesh, uv = hull.data, hull.data.uv_layers.active
    tree = BVHTree.FromPolygons([hull.matrix_world @ v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])

    def look(x, side, turn):
        """Radius of the skin there, and its place in the painting."""
        ray = Vector((0, side * np.cos(turn), np.sin(turn)))
        place, _, index, _ = tree.ray_cast(Vector((x, 0, middle)) + ray * 8, -ray)
        polygon = mesh.polygons[index]
        corners = [hull.matrix_world @ mesh.vertices[v].co for v in polygon.vertices]
        spots = [Vector((*uv.data[l].uv, 0)) for l in polygon.loop_indices]
        spot = barycentric_transform(place, *corners[:3], *spots[:3])
        return (place - Vector((x, 0, middle))).length, spot.x, spot.y

    turns, steps = np.radians(np.linspace(low, high, 24)), np.linspace(0, 1, 14)
    sheets = []
    for side in (1, -1):
        ends = [[look(x, side, min(turn, np.radians(89.0)) if turn > np.radians(-89) else np.radians(-89)) for turn in turns] for x in (front, rear)]
        points, spots = [], []
        for t in steps:
            x = x0 + (x1 - x0) * t
            # Between the two places where it is whole.
            share = (x - front) / (rear - front)
            for turn, a, b in zip(turns, *ends):
                far = a[0] + (b[0] - a[0]) * share + 0.004
                points.append((x, side * np.cos(turn) * far, middle + np.sin(turn) * far))
                spots.append((a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share))
        n = len(turns)
        quads = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(steps) - 1) for j in range(n - 1)]
        sheets.append((side, points, spots, quads))
    # Out with whatever is there now.
    gone = 0
    for thing in things:
        loose = bmesh.new()
        loose.from_mesh(thing.data)
        faces = []
        for f in loose.faces:
            c = thing.matrix_world @ f.calc_center_median()
            turn = np.degrees(np.arctan2(c.z - middle, abs(c.y)))
            far = np.hypot(c.y, c.z - middle)
            if x1 + 0.1 < c.x < x0 - 0.1 and low + 2 < turn < high - 2 and far < np.interp(turn, np.degrees(turns), [e[0] for e in ends[1]]) + 0.75 or (low == -90 and x1 < c.x < x0 and (turn < -80 or c.z < middle - 1.8 and abs(c.y) < 4)):
                # Long triangles reach far beyond the damage and are whole.
                if max((thing.matrix_world @ v.co).x for v in f.verts) - min((thing.matrix_world @ v.co).x for v in f.verts) < 3:
                    faces.append(f)
        gone += len(faces)
        bmesh.ops.delete(loose, geom=faces, context="FACES")
        loose.to_mesh(thing.data)
        loose.free()
    print("  sleeve in place of", gone, flush=True)
    back = hull.matrix_world.inverted()
    for side, points, spots, quads in sheets:
        made = bpy.data.meshes.new("sleeve")
        made.from_pydata([back @ Vector(p) for p in points], [], quads if side < 0 else [q[::-1] for q in quads])
        layer = made.uv_layers.new(name=uv.name)
        for loop in made.loops:
            layer.data[loop.index].uv = spots[loop.vertex_index]
        made.materials.append(next(m for m in hull.data.materials if m.name.startswith("hull")))
        made.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
        patch = bpy.data.objects.new("sleeve", made)
        patch.matrix_world = hull.matrix_world
        bpy.context.scene.collection.objects.link(patch)
        bpy.context.view_layer.update()
        outward = back.to_3x3() @ Vector((0, points[7][1], points[7][2] - middle))
        if made.polygons[3].normal.dot(outward) < 0:
            made.flip_normals()
        bpy.ops.object.select_all(action="DESELECT")
        patch.select_set(True)
        hull.select_set(True)
        bpy.context.view_layer.objects.active = hull
        bpy.ops.object.join()


def save(file):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{file}.glb"), export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_normals=True, export_tangents=False, export_vertex_color="NONE", export_animations=False, export_skins=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=15,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=14,
    )
    print("CLOSED", file, flush=True)


def close(file):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(OPEN / f"{file}.glb"))
    things = [t for t in bpy.data.objects if t.type == "MESH"]
    if file.startswith("a220"):
        smooth(next(t for t in things if t.name.startswith("hull")))
        fairing(file, next(t for t in things if t.name.startswith("hull")))
        return save(file)
    for from_, to, side, below in LEFT_OVER.get(file, []):
        mesh = next(t for t in things if t.name.startswith("parts"))
        loose = bmesh.new()
        loose.from_mesh(mesh.data)
        gone = [f for f in loose.faces if from_ < (c := mesh.matrix_world @ f.calc_center_median()).x < to and abs(c.y) < side and c.z < below]
        bmesh.ops.delete(loose, geom=gone, context="FACES")
        loose.to_mesh(mesh.data)
        print("  taken out", len(gone), flush=True)
    points, faces, kinds, uvs, owners = [], [], [], [], []
    first = 0
    for thing in things:
        mesh = thing.data
        mesh.calc_loop_triangles()
        uv = mesh.uv_layers.active
        at = [thing.matrix_world @ v.co for v in mesh.vertices]
        points += at
        for t in mesh.loop_triangles:
            faces.append(tuple(first + v for v in t.vertices))
            kinds.append(mesh.materials[t.material_index].name.split(".")[0])
            uvs.append(tuple(uv.data[l].uv[:] for l in t.loops) if uv else None)
            owners.append(thing.name)
        first += len(at)
    flat_points = np.array([p[:] for p in points])
    hull = np.array([points[v][:] for f, k in zip(faces, kinds) if k == "hull" for v in f])
    middle = (hull[:, 2].max() + hull[:, 2].min()) / 2
    radius = np.abs(hull[:, 1]).max()
    engines = SPOTS[file]["engines"]
    made = {}
    # Each time the aircraft is turned about its length, so that every look is one from below.
    for round_, turn in enumerate((0, 45, -45, 90, -90, 135, -135, 180, 0, 22, -22, 67, -67, 112, -112, 157, -157, 0, 45, -45, 135, -135)):
        c, n = np.cos(np.radians(turn)), np.sin(np.radians(turn))
        around = np.array([[1, 0, 0], [0, c, -n], [0, n, c]])
        home = around.T
        about = np.array([0, 0, middle])
        turned = (flat_points - about) @ around.T
        tree = BVHTree.FromPolygons([Vector(p) for p in turned], faces)
        low, high = turned.min(0) - CELL * 3, turned.max(0) + CELL * 3
        xs, ys = np.arange(low[0], high[0], CELL), np.arange(low[1], high[1], CELL)
        shape = (len(xs), len(ys))
        out = np.full(shape, np.nan)
        hole, solid = np.zeros(shape, bool), np.zeros(shape, bool)
        face_at = np.full(shape, -1)
        ray = Vector((0, 0, 1))
        for i, x in enumerate(xs):
            for j, y in enumerate(ys):
                place, normal, index, _ = tree.ray_cast(Vector((x, y, low[2] - 1)), ray)
                if place is None:
                    continue
                out[i, j] = -place[2]
                # Glass and fans say nothing about the skin.
                if kinds[index] in ("glass", "fan"):
                    solid[i, j] = kinds[index] == "glass"
                    continue
                face_at[i, j] = index
                back = normal.dot(ray) > 0.02
                hole[i, j], solid[i, j] = back, not back
        flat = np.where(np.isnan(out), -1e3, out)
        # Where a hit is on the aircraft itself.
        grid = np.stack(np.broadcast_arrays(xs[:, None], ys[None, :], -flat), -1)
        real = grid @ home.T + about
        for lip, up, side, r, end, *_ in engines:
            # Shift of the model against its file, as in spots.py.
            sx, sy, sz = SPOTS[file]["shift"]
            off = np.hypot(real[..., 2] - up - sy, -real[..., 1] - side - sz)
            behind = lip + sx - real[..., 0]
            # The inside of a cowl, seen through its rear, is meant to be seen.
            pylon = (abs(turn) > 90) & (np.abs(-real[..., 1] - side - sz) < r * 0.6) & (behind > r * 1.2)
            hole &= ~((off < r * 1.32) & (behind > -1) & (behind < r * 6) & ~pylon)
        # Curved wing tips are one sheet seen from both sides, not holes.
        hole &= np.abs(real[..., 1]) < np.abs(flat_points[:, 1]).max() * 0.9
        if turn == 0:
            # Boxes in the belly and the roots of the wings. A real one is nowhere hollow there.
            def shut(size, axis):
                wide = int(size / CELL)
                room = [(0, 0), (0, 0)]
                room[axis] = (wide * 2, wide * 2)
                bigger = np.pad(flat, room, constant_values=-1e3)
                shut_ = slide(slide(bigger, wide, axis, np.max), wide, axis, np.min)
                return shut_[wide * 2:-wide * 2] if axis == 0 else shut_[:, wide * 2:-wide * 2]
            reach = min([abs(e[2]) - e[3] * 1.35 for e in engines] or [radius * 1.6])
            level_ = np.where(np.abs(ys)[None, :] < radius * 1.08, shut(5.4, 0), shut(3.8, 0))
            deep = (level_ - flat > 0.12) & (flat > -900) & (np.abs(ys)[None, :] < max(reach, radius * 1.08))
            hole |= deep
        elif abs(turn) == 90:
            # From the side only the fuselage counts. Wings and engines are in front of it.
            belongs = np.zeros(shape, bool)
            seen = face_at >= 0
            belongs[seen] = [kinds[f] == "hull" for f in face_at[seen]]
            hole &= belongs
        hole &= grown(grown(~grown(~hole)), 2)
        if not hole.any():
            continue
        numbers = labels(grown(hole))
        pieces, new_points, new_faces = 0, [], []
        for number in np.unique(numbers[numbers > 0]):
            whole = numbers == number
            inside = whole & hole
            if inside.sum() < 14:
                continue
            i0, i1 = np.nonzero(whole.any(1))[0][[0, -1]]
            j0, j1 = np.nonzero(whole.any(0))[0][[0, -1]]
            i0, j0, i1, j1 = max(i0 - 9, 0), max(j0 - 9, 0), i1 + 10, j1 + 10
            cut = (slice(i0, i1), slice(j0, j1))
            gap, height = grown(inside[cut]), flat[cut].copy()
            rim = grown(gap) & ~gap & solid[cut] & ~hole[cut]
            if rim.sum() < 6:
                continue
            level = np.median(height[rim])
            # An edge that lies much deeper or higher belongs to something else behind or in front.
            spread = max(0.9, np.percentile(np.abs(height[rim] - level), 60) * 2.5)
            long = gap.any(1).sum() * CELL
            belly = turn == 0 and long > 6 and gap.any(0).sum() * CELL > 3
            if belly:
                spread = 6
            rim &= np.abs(height - level) < spread
            if rim.sum() < 6:
                continue
            fixed = rim.copy()
            value = np.where(rim, height, level)
            if belly:
                # A missing belly: the fuselage goes on from its front end to its rear end, inside a fairing.
                for b in range(gap.shape[1]):
                    here = np.nonzero(gap[:, b])[0]
                    if len(here) < 3:
                        continue
                    f, l = here[0] - 1, here[-1] + 1
                    if f < 0 or l >= gap.shape[0] or not (solid[cut][f, b] and solid[cut][l, b]) or abs(ys[j0 + b]) > radius * 0.97:
                        continue
                    t = np.linspace(0, 1, l - f + 1)
                    away = np.minimum(t, 1 - t) * (l - f) * CELL
                    fair = 0.55 * np.clip(away / 2.6, 0, 1) ** 2 * (3 - 2 * np.clip(away / 2.6, 0, 1))
                    line = height[f, b] + (height[l, b] - height[f, b]) * t + fair * (1 + 0.9 * (ys[j0 + b] / radius) ** 4)
                    value[f:l + 1, b] = line
                    fixed[f + 1:l, b] = gap[f + 1:l, b]
            along = 6.0 if long > 4 and abs(turn) != 90 else 1.0
            ok = (gap | rim).astype(float)
            keep = value.copy()
            for _ in range(6000 if gap.sum() > 4000 else 1500):
                total, weight = np.zeros_like(value), np.zeros_like(value)
                for shift, ax, w in ((1, 0, along), (-1, 0, along), (1, 1, 1.0), (-1, 1, 1.0)):
                    near, v = np.roll(ok, shift, ax) * w, np.roll(value, shift, ax)
                    total += near * v
                    weight += near
                value = np.where(gap & ~fixed & (weight > 0), total / np.maximum(weight, 1e-9), keep)
            if not belly:
                # Seen at a slant, an opening is closed badly. From another side it is seen better.
                slope = [np.abs(np.diff(value, axis=k))[(gap[1:] & gap[:-1]) if k == 0 else (gap[:, 1:] & gap[:, :-1])] / CELL for k in (0, 1)]
                steep = max((np.percentile(v, 80) if len(v) else 0) for v in slope)
                edge = np.percentile(height[rim], [4, 96])
                loose = 1 if round_ < 17 else 2.4
                if steep > 0.9 * loose or np.ptp(edge) > (0.45 + 0.6 * np.sqrt(gap.sum()) * CELL) * loose:
                    continue
            # Paint: a clean spot of the skin beside it, at the same height.
            ring = grown(gap, 6) & ~grown(gap, 3) & solid[cut] & (face_at[cut] >= 0) & (np.abs(height - level) < spread)
            if not ring.any():
                ring = rim & (face_at[cut] >= 0)
            if not ring.any():
                continue
            spots = np.argwhere(ring)
            want = value[gap].mean()
            order = np.argsort([abs(height[a, b] - want) for a, b in spots])
            counts = [kinds[face_at[cut][a, b]] for a, b in spots]
            kind = "hull" if abs(turn) == 90 or belly or counts.count("hull") * 2 > len(counts) else "parts"
            choice = next((face_at[cut][tuple(spots[k])] for k in order if counts[k] == kind), face_at[cut][tuple(spots[order[0]])])
            kind = kinds[choice]
            spot = tuple(np.mean([c_[k] for c_ in uvs[choice]]) for k in (0, 1))
            ahead = home @ np.array([xs[i0:i1][gap.any(1)].mean(), ys[j0:j1][gap.any(0)].mean(), -value[gap].mean()]) + about
            if ahead[0] > hull[:, 0].max() - 6 and ahead[2] > middle + radius * 0.12 and "hull" in kinds:
                # An opening in front of the pilots is their windshield.
                kind = "glass"
            area = gap | rim
            store = made.setdefault((owners[choice], kind), ([], [], []))
            index = np.full(area.shape, -1)
            base = len(flat_points) + len(new_points)
            for a, b in np.argwhere(area):
                index[a, b] = len(store[0])
                # The rim slips under the skin, so that no line shows.
                h = value[a, b] - (0.03 if rim[a, b] else 0.0)
                at = home @ np.array([xs[i0 + a], ys[j0 + b], -h]) + about
                store[0].append(tuple(at))
                new_points.append(at)
            offset = base - int(index[area].min())
            for a, b in np.argwhere(area[:-1, :-1] & area[1:, :-1] & area[:-1, 1:] & area[1:, 1:]):
                quad = [index[a, b], index[a, b + 1], index[a + 1, b + 1], index[a + 1, b]]
                store[1].append(quad)
                store[2].append(spot)
                q = [k + offset for k in quad]
                for tri in ((q[0], q[1], q[2]), (q[0], q[2], q[3])):
                    new_faces.append(tri)
                    kinds.append(kind), uvs.append((spot, spot, spot)), owners.append(owners[choice])
            pieces += 1
        if new_points:
            flat_points = np.concatenate([flat_points, np.array(new_points)])
            faces += new_faces
        print(f"  {file} {turn}: {pieces} closed", flush=True)
    for (owner, kind), (at, quads, spots) in made.items():
        thing = bpy.data.objects[owner]
        mesh = bpy.data.meshes.new("patch")
        back = thing.matrix_world.inverted()
        mesh.from_pydata([back @ Vector(p) for p in at], [], quads)
        layer = mesh.uv_layers.new(name=thing.data.uv_layers.active.name)
        for polygon, spot in zip(mesh.polygons, spots):
            for loop in polygon.loop_indices:
                layer.data[loop].uv = spot
        known = [m for m in bpy.data.materials if m.name.split(".")[0] == kind]
        mesh.materials.append(known[0] if known else bpy.data.materials.new(kind))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
        patch = bpy.data.objects.new("patch", mesh)
        patch.matrix_world = thing.matrix_world
        bpy.context.scene.collection.objects.link(patch)
        bpy.ops.object.select_all(action="DESELECT")
        patch.select_set(True)
        bpy.context.view_layer.objects.active = patch
        # Flat areas don't need a point every few centimeters.
        less = patch.modifiers.new("less", "DECIMATE")
        less.decimate_type, less.ratio = "COLLAPSE", min(1, max(0.06, 160 / max(1, len(quads))))
        bpy.ops.object.modifier_apply(modifier="less")
        thing.select_set(True)
        bpy.context.view_layer.objects.active = thing
        bpy.ops.object.join()
    for one in SLEEVES.get(file, []):
        sleeve([t for t in bpy.data.objects if t.type == "MESH"], *one)
    save(file)


if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for file in wanted or sorted(f.stem for f in OPEN.glob("*.glb")):
        close(file)
