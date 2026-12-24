"""Makes the app's aircraft from the assembled open models.

    blender -b --factory-startup -P tools/aircraft/build.py -- type ...

For each type it cuts away what can't be seen, lays the fuselage and the other parts out on two pictures, and
saves the model (public/aircraft/<type>.glb) and what paint.py needs to paint it: for every point of both
pictures its place on the aircraft, its direction, the part it belongs to, the panel lines, windows and doors of
the source, and how much light reaches it.
"""

import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
from look import assemble, studio  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT, BAKED = ROOT / "public" / "aircraft", ROOT / ".aircraft-source" / "baked"
CLASSES = ["body", "wing", "hstab", "fin", "engine", "winglet", "glass", "fan", "nose"]
PARTS_SIZE = 2048
# What turns, or is dark metal, in an engine.
FAN = re.compile(r"^(fan(\d|\.cone|[lr]|2?_eng|disk|spin)|[lr]h?fan|eng\dfan|blades|n[12]\.(fan|cone$)|cone(_eng|\.|$)|pin_|[lr]diskfan|[lr]middlefan|[lr]fcone|[lr]?prop|pala)", re.I)


def gather(objects):
    """All triangles in one: points, corners' texture coordinates, normals, class and color source."""
    corners, uvs, normals, classes, sources, images = [], [], [], [], [], {}
    for thing in objects:
        mesh = thing.data
        mesh.calc_loop_triangles()
        n = len(mesh.loop_triangles)
        if not n:
            continue
        points = np.zeros(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", points)
        loops, faces, flat = np.zeros(n * 3, int), np.zeros(n, int), np.zeros(n * 3, int)
        mesh.loop_triangles.foreach_get("loops", loops)
        mesh.loop_triangles.foreach_get("vertices", flat)
        mesh.loop_triangles.foreach_get("material_index", faces)
        normal = np.zeros(len(mesh.loops) * 3)
        mesh.corner_normals.foreach_get("vector", normal)
        uv = np.zeros(len(mesh.loops) * 2)
        if mesh.uv_layers.active:
            mesh.uv_layers.active.uv.foreach_get("vector", uv)
        corners.append(points.reshape(-1, 3)[flat].reshape(-1, 3, 3))
        uvs.append(uv.reshape(-1, 2)[loops].reshape(-1, 3, 2))
        normals.append(normal.reshape(-1, 3)[loops].reshape(-1, 3, 3))
        group = thing["group"]
        if group == "engine" and FAN.search(thing.name):
            group = "fan"
        kind = np.full(n, CLASSES.index(group))
        source = np.zeros(n, int)
        for index, made in enumerate(mesh.materials):
            if made is None:
                continue
            if made.name not in images:
                node = next((k for k in made.node_tree.nodes if k.type == "TEX_IMAGE"), None) if made.use_nodes else None
                color = made.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3] if made.use_nodes else (0.8, 0.8, 0.8)
                images[made.name] = (len(images), node.image if node else None, color)
            source[faces == index] = images[made.name][0]
            if made.name.startswith("glass"):
                kind[faces == index] = CLASSES.index("glass")
        classes.append(kind)
        sources.append(source)
    pictures = []
    for _, image, color in images.values():
        if image is None:
            pictures.append(np.array(color, np.float32) ** (1 / 2.2))
            continue
        pixels = np.zeros(image.size[0] * image.size[1] * 4, np.float32)
        image.pixels.foreach_get(pixels)
        pictures.append(pixels.reshape(image.size[1], image.size[0], 4))
    return [np.concatenate(v) for v in (corners, uvs, normals, classes, sources)] + [pictures]


def seen(corners):
    """Which triangles can be seen from outside, by looking out from each in many directions, and which of them
    are seen from behind: those were put in the wrong way round."""
    flat = corners.reshape(-1, 3)
    tree = BVHTree.FromPolygons([tuple(p) for p in flat], [(i, i + 1, i + 2) for i in range(0, len(flat), 3)])
    k = np.arange(56) + 0.5
    polar, turn = np.arccos(1 - 2 * k / 56), math.pi * (1 + 5**0.5) * k
    ways = np.column_stack([np.cos(turn) * np.sin(polar), np.sin(turn) * np.sin(polar), np.cos(polar)])
    vectors = [Vector(v) for v in ways]
    normals = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    ahead = normals @ ways.T > 0
    open_, behind = np.zeros(len(corners), bool), np.zeros(len(corners), bool)
    spots = [(1 / 3, 1 / 3, 1 / 3), (0.8, 0.1, 0.1), (0.1, 0.8, 0.1), (0.1, 0.1, 0.8)]
    for i, triangle in enumerate(corners):
        front = back = 0
        for spot in spots:
            start = Vector(np.dot(spot, triangle))
            for j in range(56):
                if tree.ray_cast(start + vectors[j] * 0.004, vectors[j], 200)[0] is None:
                    if ahead[i, j]:
                        front += 1
                    else:
                        back += 1
            if front + back:
                break
        open_[i], behind[i] = front + back > 0, back > front
    return open_, behind


def split_middle(corners, uvs, normals, classes, sources):
    """Cuts the fuselage's triangles along the middle, so that each side has its own half of the picture."""
    out = [[], [], [], [], []]
    for c, u, n, k, s in zip(corners, uvs, normals, classes, sources):
        y = c[:, 1]
        if k != 0 or y.min() > -1e-4 or y.max() < 1e-4:
            for box, value in zip(out, (c, u, n, k, s)):
                box.append(value)
            continue
        for side in (1, -1):
            ring = []
            for i in range(3):
                j = (i + 1) % 3
                a, b = y[i] * side, y[j] * side
                if a >= 0:
                    ring.append((c[i], u[i], n[i]))
                if a * b < 0:
                    t = a / (a - b)
                    ring.append(tuple(v[i] + (v[j] - v[i]) * t for v in (c, u, n)))
            for i in range(1, len(ring) - 1):
                three = [ring[0], ring[i], ring[i + 1]]
                for box, value in zip(out, [np.array([p[q] for p in three]) for q in range(3)] + [k, s]):
                    box.append(value)
    return [np.array(v) for v in out]


def profile(corners):
    """Middle height, half height and half width of the fuselage along its length, and the length of its line."""
    # Even samples over the surface: big triangles have few corners.
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    chance = np.random.default_rng(1)
    pick = chance.choice(len(corners), 600_000, p=area / area.sum())
    a, b = np.sort(chance.random((2, len(pick))), axis=0)
    points = corners[pick, 0] * a[:, None] + corners[pick, 1] * (b - a)[:, None] + corners[pick, 2] * (1 - b)[:, None]
    x0, x1 = points[:, 0].min(), points[:, 0].max()
    at = np.arange(x0, x1 + 0.2, 0.2)
    cell = np.clip(np.round((points[:, 0] - x0) / 0.2).astype(int), 0, len(at) - 1)
    order = np.argsort(cell)
    ends = np.searchsorted(cell[order], np.arange(len(at) + 1))
    top, low, wide = (np.full(len(at), np.nan) for _ in range(3))
    for i in range(len(at)):
        near = points[order[ends[max(i - 1, 0)]:ends[min(i + 2, len(at))]]]
        center = near[np.abs(near[:, 1]) < max(0.25, np.abs(near[:, 1]).max() * 0.15)] if len(near) else near
        if len(center) > 20:
            # Antennas stick out by a little of the surface only.
            top[i], low[i], wide[i] = np.percentile(center[:, 2], 96), np.percentile(center[:, 2], 4), np.percentile(np.abs(near[:, 1]), 99)
    good = ~np.isnan(top)
    top, low, wide = (np.interp(at, at[good], v[good]) for v in (top, low, wide))
    # The fairing under the wing and the fin are not part of the tube.
    far = (x1 - at) / (x1 - x0)
    keel = np.median(low[(far > 0.15) & (far < 0.28)])
    low = np.where((far > 0.15) & (far < 0.6), keel, np.maximum(low, keel - 0.02))
    top = np.where(far > 0.5, np.minimum(top, np.median(top[(far > 0.5) & (far < 0.62)]) + 0.02), top)
    half, middle = np.maximum((top - low) / 2, 0.15), (top + low) / 2
    kernel = np.ones(5) / 5
    half, middle = (np.convolve(np.pad(v, 2, "edge"), kernel, "valid") for v in (half, middle))
    line = np.concatenate([[0], np.cumsum(np.hypot(0.2, np.diff(half)))])
    return at, middle, half, np.minimum(wide, np.median(wide[(far > 0.15) & (far < 0.28)]) * 1.01), line


def raster(uv, values, order, width, height):
    """Draws triangles into a picture. `values`: per corner. Later ones win."""
    out = np.full((height, width, values.shape[2]), np.nan, np.float32)
    owner = np.full((height, width), -1, np.int32)
    spots = uv * (width, height)
    for i in order:
        a, b, c = spots[i]
        low = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int)
        high = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
        low, high = np.maximum(low, 0), np.minimum(high, (width, height))
        if (high <= low).any():
            continue
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0]) + 0.5, np.arange(low[1], high[1]) + 0.5)
        wb = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        wc = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        wa = 1 - wb - wc
        # Half a point over the edge, so that no gaps stay between neighbors.
        edge = 0.5 * max(np.hypot(*(b - a)), np.hypot(*(c - b)), np.hypot(*(a - c))) / abs(area)
        inside = (wa > -edge) & (wb > -edge) & (wc > -edge)
        if not inside.any():
            continue
        weights = np.stack([wa[inside], wb[inside], wc[inside]], 1)
        rows, cols = np.nonzero(inside)
        out[rows + low[1], cols + low[0]] = weights @ values[i]
        owner[rows + low[1], cols + low[0]] = i
    return out, owner


def sample(pictures, sources, owner, uv):
    """The source's color at each point, and how solid it is there."""
    color = np.ones((*owner.shape, 4), np.float32)
    own = np.where(owner >= 0, sources[np.maximum(owner, 0)], -1)
    for index, picture in enumerate(pictures):
        here = own == index
        if not here.any():
            continue
        if picture.ndim == 1:
            color[here, :3] = picture
            continue
        h, w = picture.shape[:2]
        x, y = uv[here][:, 0] % 1 * w - 0.5, uv[here][:, 1] % 1 * h - 0.5
        x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = (x - x0)[:, None], (y - y0)[:, None]
        at = lambda i, j: picture[j % h, i % w]
        color[here] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
    return color


def mesh_of(name, corners, normals, uv, materials):
    mesh = bpy.data.meshes.new(name)
    flat = corners.reshape(-1, 3)
    keys, back = np.unique(np.round(flat, 4), axis=0, return_inverse=True)
    faces = back.reshape(-1, 3)
    mesh.from_pydata(keys.tolist(), [], faces.tolist())
    mesh.uv_layers.new(name="UVMap").uv.foreach_set("vector", uv.reshape(-1).astype(np.float32))
    for made in materials[0]:
        mesh.materials.append(made)
    mesh.polygons.foreach_set("material_index", materials[1])
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    mesh.normals_split_custom_set([tuple(v) for v in normals.reshape(-1, 3)])
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    return made


def surface(name, color, metallic, rough):
    made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    made.use_nodes = True
    node = made.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Metallic"].default_value, node.inputs["Roughness"].default_value = metallic, rough
    made.use_backface_culling = False
    return made


def select(thing):
    bpy.ops.object.select_all(action="DESELECT")
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing


def unwrap(corners):
    """Lays the parts other than the fuselage out on a square."""
    mesh = bpy.data.meshes.new("flat")
    keys, back = np.unique(np.round(corners.reshape(-1, 3), 4), axis=0, return_inverse=True)
    mesh.from_pydata(keys.tolist(), [], back.reshape(-1, 3).tolist())
    if len(mesh.polygons) != len(corners):
        raise ValueError("faces were lost")
    thing = bpy.data.objects.new("flat", mesh)
    bpy.context.scene.collection.objects.link(thing)
    select(thing)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0015, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers.active.uv.foreach_get("vector", uv)
    bpy.data.objects.remove(thing)
    return uv.reshape(-1, 3, 2)


def shade(thing, width, height):
    """How much of the sky each point sees."""
    image = bpy.data.images.new("shade", width, height, float_buffer=True)
    for slot in thing.data.materials:
        tree = slot.node_tree
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.nodes.active = node
    select(thing)
    scene = bpy.context.scene
    scene.cycles.samples = 48
    scene.world.light_settings.distance = 6
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type="AO")
    pixels = np.zeros(width * height * 4, np.float32)
    image.pixels.foreach_get(pixels)
    for slot in thing.data.materials:
        for node in [n for n in slot.node_tree.nodes if n.type == "TEX_IMAGE"]:
            slot.node_tree.nodes.remove(node)
    bpy.data.images.remove(image)
    return pixels.reshape(height, width, 4)[..., 0]


def windshield(corners, classes):
    """Glass for the windows of the cockpit, where the open model has only holes for them."""
    nose = corners[..., 0].max()
    near = classes != CLASSES.index("glass")
    near &= corners[..., 0].min(1) > nose - 7
    flat = np.round(corners[near].reshape(-1, 3), 3)
    points, back = np.unique(flat, axis=0, return_inverse=True)
    mesh = bmesh.new()
    vertices = [mesh.verts.new(p) for p in points]
    for face in back.reshape(-1, 3):
        if len(set(face)) == 3:
            try:
                mesh.faces.new([vertices[i] for i in face])
            except ValueError:
                pass  # The same triangle twice.
    before = set(mesh.faces)
    bmesh.ops.holes_fill(mesh, edges=[e for e in mesh.edges if e.is_boundary], sides=60)
    new = [f for f in mesh.faces if f not in before and 0.04 < f.calc_area() < 2.5 and f.calc_center_median().x > nose - 6]
    keep = bmesh.ops.triangulate(mesh, faces=new)["faces"]
    out = np.array([[v.co[:] for v in f.verts] for f in keep if len(f.verts) == 3]).reshape(-1, 3, 3)
    mesh.free()
    return out


def build(name):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    file = name.lower().replace(" ", "-")
    objects = assemble(name)
    corners, uvs, normals, classes, sources, pictures = gather(objects)
    for thing in objects:
        bpy.data.objects.remove(thing)
    if name.startswith(("777", "747-8")):
        panes = windshield(corners, classes)
        n = np.cross(panes[:, 1] - panes[:, 0], panes[:, 2] - panes[:, 0])
        corners, uvs = np.concatenate([corners, panes]), np.concatenate([uvs, np.zeros((len(panes), 3, 2))])
        normals = np.concatenate([normals, np.repeat((n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))[:, None], 3, 1)])
        classes, sources = np.concatenate([classes, np.full(len(panes), CLASSES.index("glass"))]), np.concatenate([sources, np.zeros(len(panes), int)])
        print(f"{name}: {len(panes)} panes seen", flush=True)
    # Triangles without a surface would only be in the way.
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    keep = area > 1e-7
    can, wrong = seen(corners[keep])
    turn = np.zeros(len(corners), bool)
    turn[keep], keep[keep] = wrong, can
    for v in (corners, uvs, normals):
        v[turn] = v[turn][:, ::-1]
    # Normals to the side that is seen.
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    normals[(normals * face[:, None]).sum(-1) < 0] *= -1
    print(f"{name}: {len(corners)} triangles, {keep.sum()} seen", flush=True)
    corners, uvs, normals, classes, sources = (v[keep] for v in (corners, uvs, normals, classes, sources))
    corners, uvs, normals, classes, sources = split_middle(corners, uvs, normals, classes, sources)
    # Slivers whose corners fall together, and copies of the same triangle, make Blender stumble.
    corners = np.round(corners, 4)
    keep = np.all([np.abs(corners[:, i] - corners[:, (i + 1) % 3]).max(1) > 1e-5 for i in range(3)], axis=0)
    alike = np.sort(np.unique(corners.reshape(-1, 3), axis=0, return_inverse=True)[1].reshape(-1, 3), axis=1)
    first = np.zeros(len(corners), bool)
    first[np.unique(alike, axis=0, return_index=True)[1]] = True
    corners, uvs, normals, classes, sources = (v[keep & first] for v in (corners, uvs, normals, classes, sources))

    # Some models have the fin and the tailplane in one piece with the fuselage.
    spots = corners.mean(axis=1)
    body = classes == 0
    long = np.ptp(spots[body, 0])
    behind = spots[:, 0] < spots[body, 0].min() + long * 0.3
    front = body & (np.abs(spots[:, 0] - (spots[body, 0].max() - long * 0.3)) < long * 0.08)
    roof, broad = np.percentile(corners[front][..., 2], 97), np.percentile(np.abs(corners[front][..., 1]), 99)
    classes[body & behind & (spots[:, 2] > roof + 0.12)] = CLASSES.index("fin")
    classes[body & behind & (np.abs(spots[:, 1]) > broad * 1.03)] = CLASSES.index("hstab")
    classes[body & ~behind & (np.abs(spots[:, 1]) > broad * 1.7)] = CLASSES.index("wing")

    body = classes == 0
    points = corners[body].reshape(-1, 3)
    # The origin of the app's models is halfway the fuselage.
    middle_x = (points[:, 0].min() + points[:, 0].max()) / 2
    at, middle, half, wide, line = profile(corners[body])
    main = (at > np.percentile(at, 72)) & (at < np.percentile(at, 85))
    axis_z, radius_z, radius_y = np.median(middle[main]), np.median(half[main]), np.median(wide[main])

    size = 3072 if line[-1] > 50 else 2048
    pixels = (size - 8) / line[-1]
    strip = int(math.pi * (radius_y + radius_z) / 2 * pixels) + 8
    height = strip * 2
    # Gear doors, fairings and domes stand off the fuselage and would share its place in the picture. They go
    # with the other parts.
    spots = corners.mean(axis=1)
    away = np.hypot(np.abs(spots[:, 1]) / np.interp(spots[:, 0], at, np.maximum(wide, 0.15)), (spots[:, 2] - np.interp(spots[:, 0], at, middle)) / np.interp(spots[:, 0], at, half))
    ends = (spots[:, 0] > at[-1] - 3) | (spots[:, 0] < at[0] + 6)
    on_hull = body & (ends | ((away < 1.1) & (away > 0.88)))

    def lay_out(c):
        half_z, half_y, zc = (np.interp(c[..., 0], at, v) for v in (half, np.maximum(np.minimum(wide, half * radius_y / radius_z * 1.1), 0.1), middle))
        # A triangle belongs to the side that its middle is on.
        side = np.where(c[..., 1].mean(1) >= 0, 1, -1)[:, None]
        angle = np.arctan2(np.maximum(c[..., 1] * side, 0) / half_y, (c[..., 2] - zc) / half_z) / math.pi
        u = (4 + np.interp(c[..., 0], at, line) * pixels) / size
        v = (np.where(side > 0, 0, strip) + 4 + angle * (strip - 8)) / height
        return np.stack([u, v], -1)

    def outward(c):
        return np.argsort(np.hypot(c[..., 1].mean(1), c[..., 2].mean(1) - np.interp(c[..., 0].mean(1), at, middle)))

    # What lies mostly under something else goes with the other parts too, or both would get the same paint.
    for _ in range(2):
        which = np.nonzero(on_hull)[0]
        uv = lay_out(corners[which])
        _, owner = raster(uv, corners[which][..., :1], outward(corners[which]), size, height)
        shown = np.bincount(owner[owner >= 0], minlength=len(which))
        e1, e2 = (uv[:, 1] - uv[:, 0]) * (size, height), (uv[:, 2] - uv[:, 0]) * (size, height)
        full = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
        on_hull[which[(full > 6) & (shown < full * 0.4)]] = False
    hull_uv = lay_out(corners[on_hull])
    rest = ~on_hull
    rest_uv = unwrap(corners[rest])

    report = {}
    for label, chosen, uv, w, h in (("hull", on_hull, hull_uv, size, height), ("parts", rest, rest_uv, PARTS_SIZE, PARTS_SIZE)):
        cs, ns = corners[chosen], normals[chosen]
        values = np.concatenate([cs, ns, uvs[chosen]], -1)
        if label == "hull":
            order = outward(cs)
        else:
            order = np.arange(len(cs))
        drawn, owner = raster(uv, values, order, w, h)
        color = sample(pictures, sources[chosen], owner, drawn[..., 6:8])
        report[label] = dict(owner=owner, drawn=drawn, color=color, kind=np.where(owner >= 0, classes[chosen][np.maximum(owner, 0)], 255).astype(np.uint8))

    skin = [surface("hull", (0.8, 0.8, 0.8), 0, 0.32), surface("parts", (0.8, 0.8, 0.8), 0, 0.36), surface("glass", (0.012, 0.014, 0.018), 0.1, 0.08), surface("fan", (0.09, 0.09, 0.1), 0.7, 0.4)]
    made = []
    for label, chosen, uv in (("hull", on_hull, hull_uv), ("parts", rest, rest_uv)):
        kind = classes[chosen]
        index = np.where(kind == CLASSES.index("glass"), 2, np.where(kind == CLASSES.index("fan"), 3, 0 if label == "hull" else 1))
        made.append(mesh_of(label, corners[chosen], normals[chosen], uv, (skin, index)))
    for label, thing in zip(("hull", "parts"), made):
        h, w = report[label]["owner"].shape
        report[label]["shade"] = shade(thing, w, h)
    BAKED.mkdir(exist_ok=True)
    for label, r in report.items():
        np.savez_compressed(
            BAKED / f"{file}-{label}.npz", place=r["drawn"][..., :3].astype(np.float32), normal=r["drawn"][..., 3:6].astype(np.float16),
            kind=r["kind"], color=(np.clip(r["color"], 0, 1) * 255).astype(np.uint8), shade=(np.clip(r["shade"], 0, 1) * 255).astype(np.uint8),
            axis=np.array([at, middle, half, wide]), about=np.array([middle_x, axis_z, radius_z, radius_y]),
        )
    for thing in made:
        thing.location = (-middle_x, 0, -axis_z)
    bpy.ops.object.select_all(action="DESELECT")
    for thing in made:
        thing.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{file}.glb"), export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_normals=True, export_tangents=False, export_vertex_color="NONE", export_animations=False, export_skins=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=15,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=14,
    )
    print(f"BUILT {name}: {len(corners)} triangles, hull {size}x{height}, {(OUT / f'{file}.glb').stat().st_size / 1e6:.2f} MB, axis at {axis_z:.2f}, radius {radius_y:.2f}x{radius_z:.2f}", flush=True)


if __name__ == "__main__":
    studio()
    for wanted in sys.argv[sys.argv.index("--") + 1:]:
        build(wanted.replace("_", " "))
