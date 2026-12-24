"""Makes the flight decks of the app from the open ones: public/cabin/deck-<name>.glb with two pictures.

    blender -b --factory-startup -P tools/aircraft/cockpit.py -- [--look] name ...

Keeps what can be seen from the seats, lays it out on one picture with the most room for what is near the eyes,
and works out how much light arrives everywhere: from the windows, from the lamps, and from all sides.
"""

import json
import math
import re
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
import ac3d  # noqa: E402
from build import mesh_of, raster, sample, select, surface  # noqa: E402
from decks import CLICK, DECKS  # noqa: E402
from flightgear import Scene  # noqa: E402
from look import GLASS, studio  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT, LOOK = ROOT / "public" / "cabin", ROOT / ".aircraft-source" / "look"
SIZE, LIGHT = 4096, 2048
GONE = re.compile(CLICK, re.I)


def smooth(points, faces, crease):
    """Corner normals: smooth over edges that are flatter than `crease` degrees."""
    n = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    size = np.linalg.norm(n, axis=1, keepdims=True)
    unit = n / np.maximum(size, 1e-12)
    keys = np.unique(np.round(points, 5), axis=0, return_inverse=True)[1].ravel()[faces]
    order = np.argsort(keys.ravel(), kind="stable")
    flat = keys.ravel()[order]
    ends = np.flatnonzero(np.r_[True, flat[1:] != flat[:-1], True])
    out = np.repeat(unit[:, None], 3, 1)
    limit = math.cos(math.radians(max(crease, 25)))
    for a, b in zip(ends[:-1], ends[1:]):
        if b - a < 2 or b - a > 64:
            continue
        corner = order[a:b]
        own = corner // 3
        close = unit[own] @ unit[own].T > limit
        total = close.astype(float) @ n[own]
        out[own, corner % 3] = total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-12)
    return out


def gather(name):
    deck = DECKS[name]
    projects = json.loads((Path(__file__).parent / "sources.json").read_text())["projects"]
    base = ROOT / ".aircraft-source" / "flightgear" / projects[deck["project"]]["repo"].replace("/", "_")
    scene = Scene(base, deck.get("folder", ""))
    scene.load(base / deck["root"])
    eye = np.array(deck["eye"])
    drop = re.compile(deck["drop"], re.I) if deck.get("drop") else None
    own_files = re.compile(deck["files"], re.I) if deck.get("files") else None
    corners, uvs, normals, sources, solid, screens, pictures, known = [], [], [], [], [], [], [], {}
    found = [(file, turn, shift, None) for file, turn, shift in scene.found]
    found += [(base / file, np.eye(3), np.array([move[0], 0, move[1]]), (re.compile(only), plain, begin)) for file, only, move, plain, begin in deck.get("shell", [])]
    for file, turn, shift, shell in found:
        if file.suffix.lower() != ".ac":
            continue
        try:
            parts, colors = ac3d.read(file)
        except Exception as error:  # A few files of the sources are damaged.
            print("  skipped", file.name, error)
            continue
        for part in parts:
            label = f"{file.stem}:{part.name}"
            if shell:
                only, plain, begin = shell
                if not only.search(part.name):
                    continue
                if plain:
                    keep = [i for i, face in enumerate(part.faces) if part.points[face][:, 0].min() > begin]
                    part.faces, part.uvs, part.mats = [part.faces[i] for i in keep], [part.uvs[i] for i in keep], [0] * len(keep)
                    part.texture = ""
                    colors = [(list(plain), 0, 0)]
            points = part.points @ turn.T + shift - eye
            shown = False
            for pattern, what, *move in deck["screens"]:
                if re.search(pattern, label):
                    shown = True
                    step = np.array(move[0] if move else (0.0, 0.0, 0.0), float)
                    if points[:, 1].mean() > -0.53:
                        step[1] *= -1
                    place = points + step
                    middle = place.mean(axis=0)
                    # Too small for a screen, or the same one once more.
                    if np.ptp(place, axis=0)[1] < 0.085:
                        continue
                    size = np.linalg.norm(np.ptp(place, axis=0))
                    same = [i for i, (q, _) in enumerate(screens) if np.linalg.norm(middle - q.mean(axis=0)) < 0.07]
                    if not same:
                        screens.append((place, what))
                    elif size > np.linalg.norm(np.ptp(screens[same[0]][0], axis=0)):
                        screens[same[0]] = (place, what)
            if shown or (GONE.search(part.name) and not shell) or (drop and drop.search(label)) or (own_files and own_files.search(file.as_posix())):
                continue
            if points[:, 0].max() < -2.2 or points[:, 0].min() > 4:
                continue
            faces, uv, index = [], [], []
            for f, u, m in zip(part.faces, part.uvs, part.mats):
                for i in range(1, len(f) - 1):
                    faces.append((f[0], f[i], f[i + 1])), uv.append((u[0], u[i], u[i + 1])), index.append(m)
            if not faces:
                continue
            faces = np.array(faces)
            corners.append(points[faces]), uvs.append(np.array(uv)), normals.append(smooth(points, faces, part.crease or 30))
            image = ac3d.find_texture(file, part.texture)
            glass = bool(GLASS.search(part.name)) and "frame" not in part.name.lower()
            for m in set(index):
                color, _, clear = colors[m] if m < len(colors) else ([0.6] * 3, 0, 0)
                key = (str(image), tuple(color), clear)
                if key not in known:
                    known[key] = len(pictures)
                    if image and image.exists():
                        try:
                            loaded = bpy.data.images.load(str(image.resolve()), check_existing=True)
                            pixels = np.zeros(loaded.size[0] * loaded.size[1] * 4, np.float32)
                            loaded.pixels.foreach_get(pixels)
                            picture = pixels.reshape(loaded.size[1], loaded.size[0], 4)
                            # FlightGear colors a picture by its material.
                            picture = picture * np.array([*np.minimum(np.array(color) * (1 if max(color) > 0.35 else 1.6), 1), 1 - clear], np.float32)
                        except RuntimeError:
                            picture = np.array([[[*color, 1 - clear]]], np.float32)
                    else:
                        picture = np.array([[[*color, 1 - clear]]], np.float32)
                    pictures.append(picture)
            source = np.array([known[(str(image), tuple((colors[m] if m < len(colors) else ([0.6] * 3, 0, 0))[0]), (colors[m] if m < len(colors) else (0, 0, 0))[2])] for m in index])
            sources.append(source)
            seen_through = glass or all(pictures[s][..., 3].mean() < 0.35 and pictures[s].size == 4 for s in set(source))
            solid.append(np.full(len(faces), not seen_through))
    return [np.concatenate(v) for v in (corners, uvs, normals, sources, solid)] + [pictures, screens]


def visible(corners, solid, eyes):
    """What can be seen from any of the places."""
    flat = corners[solid].reshape(-1, 3)
    tree = BVHTree.FromPolygons([tuple(p) for p in flat], [(i, i + 1, i + 2) for i in range(0, len(flat), 3)])
    spots = [(1 / 3, 1 / 3, 1 / 3), (0.8, 0.1, 0.1), (0.1, 0.8, 0.1), (0.1, 0.1, 0.8)]
    eyes = [Vector(e) for e in eyes]
    out = np.zeros(len(corners), bool)
    # Large triangles may be seen in one corner only.
    grid = [(a / 9, b / 9, 1 - (a + b) / 9) for a in range(9) for b in range(9 - a)]
    size = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    for i, triangle in enumerate(corners):
        for spot in spots + grid if size[i] > 0.0008 else spots:
            p = Vector(np.dot(spot, triangle))
            for k, e in enumerate(eyes):
                way = e - p
                far = way.length
                if far < 1e-3:
                    continue
                way /= far
                if tree.ray_cast(p + way * 0.0025, way, far - 0.0025)[0] is None:
                    out[i] = True
                    if k:
                        eyes[0], eyes[k] = eyes[k], eyes[0]
                    break
            if out[i]:
                break
    return out


def unwrap(corners):
    """Lays everything out on a square, bigger the nearer it is to the eyes."""
    mesh = bpy.data.meshes.new("flat")
    keys, back = np.unique(np.round(corners.reshape(-1, 3), 4), axis=0, return_inverse=True)
    mesh.from_pydata(keys.tolist(), [], back.reshape(-1, 3).tolist())
    thing = bpy.data.objects.new("flat", mesh)
    bpy.context.scene.collection.objects.link(thing)
    select(thing)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, scale_to_bounds=False, correct_aspect=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    layer = mesh.uv_layers.active
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    layer.uv.foreach_get("vector", uv)
    uv = uv.reshape(-1, 3, 2)
    # Islands: triangles that share an edge with the same place in the picture.
    parent = np.arange(len(uv))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    joined = {}
    whole = np.concatenate([back.reshape(-1, 3)[..., None], np.round(uv * 1e5).astype(int)], -1)
    for i in range(len(uv)):
        for a, b in ((0, 1), (1, 2), (2, 0)):
            key = tuple(sorted((tuple(whole[i, a]), tuple(whole[i, b]))))
            other = joined.setdefault(key, i)
            if other != i:
                parent[root(i)] = root(other)
    island = np.array([root(i) for i in range(len(uv))])
    _, island = np.unique(island, return_inverse=True)
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    flat = np.abs(np.cross(uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0])) / 2
    far = np.minimum(np.linalg.norm(corners.mean(1) - (0, 0, 0), axis=1), np.linalg.norm(corners.mean(1) - (0, -1.06, 0), axis=1))
    count = island.max() + 1
    real, drawn = np.bincount(island, area, count), np.bincount(island, flat, count)
    near = np.bincount(island, far * area, count) / np.maximum(real, 1e-12)
    # Behind the pilots, less detail will do.
    middle = np.bincount(island, corners.mean(1)[:, 0] * area, count) / np.maximum(real, 1e-12)
    want = np.sqrt(real / np.maximum(drawn, 1e-14)) / np.clip(near, 0.45, 3) * np.where(middle < -0.1, 0.4, 1)
    uv = uv * want[island][:, None, None] * 0.05
    layer.uv.foreach_set("vector", uv.reshape(-1).astype(np.float32))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, scale=True, margin_method="FRACTION", margin=0.0006, shape_method="CONCAVE" if count < 6000 else "AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers.active.uv.foreach_get("vector", uv)
    bpy.data.objects.remove(thing)
    return uv.reshape(-1, 3, 2)


def quad(points, what):
    """The corners of a screen seen from the seats: bottom left, bottom right, top right, top left."""
    middle = points.mean(axis=0)
    normal = np.linalg.svd(points - middle)[2][2]
    if normal[0] > 0:
        normal = -normal
    right = np.cross((0, 0, 1), normal)
    right /= np.linalg.norm(right)
    if right[1] > 0:
        right = -right
    up = np.cross(normal, right)
    if up[2] < 0:
        up = -up
    a, b = (points - middle) @ right, (points - middle) @ up
    corner = lambda x, y: middle + right * x + up * y + normal * 0.004
    out = []
    shares = [what] if isinstance(what, str) else what
    if what == "wide":
        shares = ["pfd", "nav"] if middle[1] > -0.35 else ["nav", "pfd"] if middle[1] < -0.72 else ["engine", "system"]
        if middle[1] > 0.12 or middle[1] < -1.2:
            shares = ["computer"]
    edges = np.linspace(a.min(), a.max(), len(shares) + 1)
    for name, x0, x1 in zip(shares, edges[:-1], edges[1:]):
        out.append((name, np.array([corner(x0, b.min()), corner(x1, b.min()), corner(x1, b.max()), corner(x0, b.max())])))
    return out


def light(things, atlas, lamps):
    """Three pictures in one: light from the windows, from the lamps, and how open each place is."""
    scene = bpy.context.scene
    scene.cycles.samples = 256
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 6, 5
    out = np.zeros((LIGHT, LIGHT, 3), np.float32)
    world = scene.world.node_tree
    background = world.nodes["Background"]
    # The sky comes in through the windows only: from ahead and the sides, not through walls that the open model lacks.
    where = world.nodes.new("ShaderNodeTexCoord")
    split = world.nodes.new("ShaderNodeSeparateXYZ")
    ramp = world.nodes.new("ShaderNodeMath")
    ramp.operation, ramp.use_clamp = "MULTIPLY_ADD", True
    ramp.inputs[1].default_value, ramp.inputs[2].default_value = 4.0, 0.6
    world.links.new(where.outputs["Generated"], split.inputs[0])
    world.links.new(split.outputs["X"], ramp.inputs[0])
    image = bpy.data.images.new("light", LIGHT, LIGHT, float_buffer=True)
    for slot in {s for t in things for s in t.data.materials}:
        tree = slot.node_tree
        shader = tree.nodes["Principled BSDF"]
        if slot.name == "deck":
            color = tree.nodes.new("ShaderNodeTexImage")
            color.image = atlas
            tree.links.new(color.outputs[0], shader.inputs["Base Color"])
        shader.inputs["Roughness"].default_value = 0.8
        shader.inputs["Metallic"].default_value = 0
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.nodes.active = node
    scene.render.bake.use_pass_direct = scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.margin = 8
    for layer in range(3):
        for link in list(background.inputs[1].links):
            world.links.remove(link)
        background.inputs[0].default_value = (1, 1, 1, 1)
        background.inputs[1].default_value = 0
        if layer == 0:
            world.links.new(ramp.outputs[0], background.inputs[1])
        for lamp in lamps:
            lamp.hide_render = layer != 1
        bpy.ops.object.select_all(action="DESELECT")
        for thing in things:
            thing.select_set(True)
        bpy.context.view_layer.objects.active = things[0]
        if layer < 2:
            bpy.ops.object.bake(type="DIFFUSE")
        else:
            scene.world.light_settings.distance = 0.5
            bpy.ops.object.bake(type="AO")
        pixels = np.zeros(LIGHT * LIGHT * 4, np.float32)
        image.pixels.foreach_get(pixels)
        value = pixels.reshape(LIGHT, LIGHT, 4)[..., :3].mean(-1)
        # Takes out the grain of the ray tracing, within each piece only.
        weight = (value > 0).astype(np.float32)
        for _ in range(3):
            total, count = value * weight, weight.copy()
            for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
                near, own = np.roll(value, step, axis), np.roll(weight, step, axis)
                like = own * (np.abs(near - value) < 0.35 * value + 0.01)
                total += near * like
                count += like
            value = np.where(count > 0, total / np.maximum(count, 1), value)
        out[..., layer] = value
    return out


def build(name, look):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for made in list(bpy.data.materials):
        bpy.data.materials.remove(made)
    for made in list(bpy.data.images):
        bpy.data.images.remove(made)
    corners, uvs, normals, sources, solid, pictures, screens = gather(name)
    total = len(corners)
    # A plain wall, floor and ceiling behind the seats, for decks whose source leaves the back open.
    low, high = np.percentile(corners[..., 2], 0.5), min(np.percentile(corners[..., 2], 99.5), 0.95)
    box = [np.array([(x, -0.53 + y * 1.8, low if z else high + 0.05) for x, y, z in side]) for side in (
        ((-2.0, -1, 1), (-2.0, 1, 1), (-2.0, 1, 0), (-2.0, -1, 0)), ((-2.0, 1, 1), (-0.45, 1, 1), (-0.45, 1, 0), (-2.0, 1, 0)),
        ((-2.0, -1, 1), (-0.45, -1, 1), (-0.45, -1, 0), (-2.0, -1, 0)), ((-2.0, -1, 0), (-0.45, -1, 0), (-0.45, 1, 0), (-2.0, 1, 0)),
        ((-2.0, -1, 1), (1.6, -1, 1), (1.6, 1, 1), (-2.0, 1, 1)))]
    wall = np.array([side[[a, b, c]] for side in box for a, b, c in ((0, 1, 2), (0, 2, 3))])
    n = np.cross(wall[:, 1] - wall[:, 0], wall[:, 2] - wall[:, 0])
    corners, uvs = np.concatenate([corners, wall]), np.concatenate([uvs, np.zeros((len(wall), 3, 2))])
    normals = np.concatenate([normals, np.repeat((n / np.linalg.norm(n, axis=1, keepdims=True))[:, None], 3, 1)])
    sources, solid = np.concatenate([sources, np.full(len(wall), len(pictures))]), np.concatenate([solid, np.ones(len(wall), bool)])
    pictures.append(np.array([[[0.42, 0.43, 0.44, 1]]], np.float32))
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    keep = (area > 1e-9) & (corners[..., 0].max(1) > -2.4) & (np.abs(corners[..., 1] + 0.53).min(1) < 2.6)
    corners, uvs, normals, sources, solid = (v[keep] for v in (corners, uvs, normals, sources, solid))
    # The captain, the other pilot, and someone standing behind them; each may move their head a little.
    eyes = [(x + dx, y + dy, z + dz) for x, y, z in ((0, 0, 0), (0, -1.06, 0), (-0.8, -0.53, 0.12)) for dx, dy, dz in ((0, 0, 0), (0.15, 0.12, 0.05), (0.05, -0.12, -0.12))]
    keep = solid & visible(corners, solid, eyes)
    corners, uvs, normals, sources = (np.round(corners[keep], 4), uvs[keep], normals[keep], sources[keep])
    good = np.all([np.abs(corners[:, i] - corners[:, (i + 1) % 3]).max(1) > 1e-5 for i in range(3)], axis=0)
    alike = np.sort(np.unique(corners.reshape(-1, 3), axis=0, return_inverse=True)[1].reshape(-1, 3), axis=1)
    first = np.zeros(len(corners), bool)
    first[np.unique(alike, axis=0, return_index=True)[1]] = True
    corners, uvs, normals, sources = (v[good & first] for v in (corners, uvs, normals, sources))
    # Everything here is seen, so everything faces one of the seats.
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    away = (face * (np.array([-0.2, -0.53, 0]) - corners.mean(1))).sum(-1) < 0
    for v in (corners, uvs, normals):
        v[away] = v[away][:, ::-1]
    face[away] *= -1
    normals[(normals * face[:, None]).sum(-1) < 0] *= -1
    print(f"{name}: {total} triangles, {len(corners)} seen, {len(pictures)} pictures, {len(screens)} screens", flush=True)

    laid = unwrap(corners)
    drawn, owner = raster(laid, np.concatenate([uvs], -1), np.arange(len(corners)), SIZE, SIZE)
    color = sample(pictures, sources, owner, drawn[..., :2])
    empty = owner < 0
    color = np.clip(color, 0, 1)
    color[empty] = 0
    # Colors run on over the edges of each piece, or seams would show.
    filled = ~empty
    for _ in range(6):
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            moved, there = np.roll(color, step, axis), np.roll(filled, step, axis)
            new = there & ~filled
            color[new] = moved[new]
            filled |= new
    # Letters on clear film: their triangles are cut out where the picture is clear.
    alpha = np.bincount(owner[~empty], color[~empty][:, 3] < 0.6, len(corners)) / np.maximum(np.bincount(owner[~empty], minlength=len(corners)), 1)
    clear = alpha > 0.03

    atlas = bpy.data.images.new("atlas", SIZE, SIZE, alpha=True)
    atlas.pixels.foreach_set(color.astype(np.float32).ravel())
    skins = [surface(n, (0.5, 0.5, 0.5), 0, 0.6) for n in ("deck", "film")]
    for skin in skins:
        skin.use_backface_culling = False
    thing = mesh_of("deck", corners, normals, laid, (skins, clear.astype(int)))
    quads = [q for points, what in screens for q in quad(points, what)]
    lamps = []
    for x, y, z, size, power in ((-0.35, -0.53, 0.42, 0.5, 9), (0.55, 0.0, 0.02, 0.3, 1.2), (0.55, -1.06, 0.02, 0.3, 1.2)):
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
        lamp.data.size, lamp.data.energy, lamp.location = size, power, (x, y, z)
        bpy.context.scene.collection.objects.link(lamp)
        lamps.append(lamp)
    # The film lets light through; for the light it is left out.
    lit = mesh_of("lit", corners[~clear], normals[~clear], laid[~clear], ([skins[0]], np.zeros((~clear).sum(), int)))
    film = mesh_of("film", corners[clear], normals[clear], laid[clear], ([skins[0]], np.zeros(clear.sum(), int))) if clear.any() else None
    thing.hide_render = True
    layers = light([t for t in (lit, film) if t], atlas, lamps)
    for t in (lit, film, *lamps):
        if t:
            bpy.data.objects.remove(t)

    OUT.mkdir(exist_ok=True)
    scale = np.array([np.percentile(layers[..., i][layers[..., i] > 0], 99) for i in range(3)])
    # Square roots, which keep the dark steps apart. The app squares them again. deck_pictures.py goes on from here.
    np.savez(ROOT / ".aircraft-source" / "baked" / f"deck-{name}.npz", color=(color[::-1] * 255).astype(np.uint8), film=clear.any(),
             light=(np.sqrt(np.clip(layers / scale, 0, 1))[::-1] * 255).astype(np.uint8))

    made = [thing]
    for i, (what, points) in enumerate(quads):
        c = np.array([points[[0, 1, 2]], points[[0, 2, 3]]])
        n = np.repeat(np.cross(points[1] - points[0], points[3] - points[0])[None], 3, 0)
        n = np.repeat((n / np.linalg.norm(n[0]))[None], 2, 0)
        u = np.array([[(0, 0), (1, 0), (1, 1)], [(0, 0), (1, 1), (0, 1)]], float)
        made.append(mesh_of(f"screen{i}", c, n, u, ([surface(what, (0.01, 0.01, 0.01), 0, 0.2)], np.zeros(2, int))))
    thing.hide_render = False
    for slot in skins:
        for node in [k for k in slot.node_tree.nodes if k.type == "TEX_IMAGE"]:
            slot.node_tree.nodes.remove(node)
    bpy.ops.object.select_all(action="DESELECT")
    for t in made:
        t.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"deck-{name}.glb"), export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_normals=True, export_vertex_color="NONE", export_animations=False, export_skins=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=15,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=14,
    )
    size = (OUT / f"deck-{name}.glb").stat().st_size / 1e6
    print(f"DECK {name}: {len(corners)} triangles, {len(quads)} screens, light {scale.round(3).tolist()}, {size:.2f} MB", flush=True)

    if look:
        scene = bpy.context.scene
        tree = skins[0].node_tree
        baked = bpy.data.images.new("both", LIGHT, LIGHT)
        small = color[::2, ::2, :3]
        up = (layers[..., 0] * 1.0 + layers[..., 1] * 0.15)[..., None]
        both = np.concatenate([np.clip((small ** 2.2 * up / scale[0] * 1.6) ** (1 / 2.2), 0, 1), color[::2, ::2, 3:]], -1)
        baked.pixels.foreach_set(both.astype(np.float32).ravel())
        for skin in skins:
            tree = skin.node_tree
            tree.nodes.clear()
            node, glow, out = tree.nodes.new("ShaderNodeTexImage"), tree.nodes.new("ShaderNodeEmission"), tree.nodes.new("ShaderNodeOutputMaterial")
            node.image = baked
            tree.links.new(node.outputs[0], glow.inputs[0])
            if skin.name == "film":
                blend, through = tree.nodes.new("ShaderNodeMixShader"), tree.nodes.new("ShaderNodeBsdfTransparent")
                tree.links.new(node.outputs[1], blend.inputs[0]), tree.links.new(through.outputs[0], blend.inputs[1]), tree.links.new(glow.outputs[0], blend.inputs[2])
                tree.links.new(blend.outputs[0], out.inputs[0])
            else:
                tree.links.new(glow.outputs[0], out.inputs[0])
        colors = {"pfd": (0.05, 0.3, 0.9), "nav": (0.1, 0.6, 0.2), "engine": (0.7, 0.5, 0.05), "system": (0.5, 0.1, 0.5), "computer": (0.6, 0.6, 0.6)}
        for what, tone in colors.items():
            if bpy.data.materials.get(what):
                node = bpy.data.materials[what].node_tree.nodes["Principled BSDF"]
                node.inputs["Emission Color"].default_value, node.inputs["Emission Strength"].default_value = (*tone, 1), 1
        scene.cycles.samples = 16
        scene.render.resolution_x, scene.render.resolution_y = 1320, 800
        background = scene.world.node_tree.nodes["Background"]
        for link in list(background.inputs[1].links):
            scene.world.node_tree.links.remove(link)
        background.inputs[0].default_value, background.inputs[1].default_value = (0.45, 0.65, 0.95, 1), 1
        camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
        scene.collection.objects.link(camera)
        scene.camera = camera
        camera.data.lens, camera.data.clip_start = 17, 0.02
        for view, at, to in (("captain", (0, 0, 0), (1, -0.28, -0.24)), ("middle", (-0.75, -0.53, 0.12), (1, 0, -0.2)), ("up", (0, 0, 0), (1, -0.5, 0.75))):
            camera.location = at
            camera.rotation_euler = Vector(to).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = str(LOOK / f"deck-{name}-{view}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    studio()
    for wanted in [a for a in args if a != "--look"] or DECKS:
        build(wanted, "--look" in args)
