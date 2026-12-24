"""Shapes for interiors: rounded pads, panels, tubes. Everything ends up in one mesh per part."""

import math

import bpy
import numpy as np

# Color (as the light sees it while baking), metallic, roughness. The app gives the real colors.
MATERIALS = {
    "wall": ((0.80, 0.80, 0.79), 0, 0.5), "bin": ((0.84, 0.84, 0.84), 0, 0.35), "roof": ((0.86, 0.86, 0.86), 0, 0.6),
    "floor": ((0.10, 0.11, 0.14), 0, 0.95), "trim": ((0.45, 0.46, 0.48), 0, 0.45), "glow": ((1, 1, 1), 0, 0.5),
    "pane": ((0.9, 0.95, 1), 0, 0.03), "seat": ((0.16, 0.20, 0.30), 0, 0.85), "head": ((0.30, 0.32, 0.36), 0, 0.6),
    "hard": ((0.42, 0.43, 0.46), 0, 0.4), "metal": ((0.7, 0.7, 0.72), 0, 0.3), "screen": ((0.02, 0.02, 0.03), 0, 0.12),
    "dark": ((0.03, 0.03, 0.035), 0, 0.5), "wood": ((0.30, 0.19, 0.11), 0, 0.3), "belt": ((0.10, 0.11, 0.13), 0, 0.7),
    "sign": ((0.9, 0.9, 0.9), 0, 0.5), "dado": ((0.42, 0.41, 0.40), 0, 0.9), "shade": ((0.75, 0.75, 0.73), 0, 0.6), "accent": ((0.8, 0.8, 0.8), 0, 0.5),
}


def turn(axis, degrees):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return {
        "x": np.array([[1, 0, 0], [0, c, -s], [0, s, c]]),
        "y": np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]),
        "z": np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]),
    }[axis]


class Part:
    def __init__(self, name):
        self.name = name
        self.points, self.faces, self.kinds, self.uvs = [], [], [], []
        self.moves = [(np.eye(3), np.zeros(3))]
        # For rooms: a function that gives a spot inside for every point. Surfaces then face that way.
        self.inside = None

    # Placing what comes next.
    def at(self, move=(0, 0, 0), rotation=None):
        r, t = self.moves[-1]
        r2 = np.eye(3) if rotation is None else rotation
        self.moves.append((r @ r2, r @ np.array(move, float) + t))
        return self

    def back(self):
        self.moves.pop()
        return self

    def add(self, points, faces, kind, uvs=None):
        r, t = self.moves[-1]
        start = len(self.points)
        self.points.extend(map(tuple, np.asarray(points, float) @ r.T + t))
        for index, face in enumerate(faces):
            self.faces.append([start + i for i in face])
            self.kinds.append(kind)
            self.uvs.append(uvs[index] if uvs else None)

    def grid(self, rows, kind, flip=False, uv=False, close=False):
        rows = [np.asarray(r, float) for r in rows]
        if self.inside and not close:
            i, j = len(rows) // 2 - 1, len(rows[0]) // 2 - 1
            a, b, d = rows[i][j], rows[i][j + 1], rows[i + 1][j]
            out = np.cross(b - a, d - a)
            flip = bool(np.dot(out, np.asarray(self.inside(*a), float) - a) < 0)
        n, m = len(rows), len(rows[0])
        faces, uvs = [], []
        for i in range(n - 1):
            for j in range(m if close else m - 1):
                k = (j + 1) % m
                face = [i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j]
                where = [(j / (m - 1), i / (n - 1)), (k / (m - 1), i / (n - 1)),
                         (k / (m - 1), (i + 1) / (n - 1)), (j / (m - 1), (i + 1) / (n - 1))]
                faces.append(face[::-1] if flip else face)
                uvs.append(where[::-1] if flip else where)
        self.add(np.concatenate(rows), faces, kind, uvs if uv else None)

    def pad(self, middle, size, r, kind, steps=3, inner=3, puff=0.0, shape=None, rotation=None):
        """A box with rounded edges. `puff` swells it like a cushion, `shape` bends it."""
        half = np.array(size, float) / 2
        r = min(r, *(half * 0.999))
        corner = [math.tan(a * math.pi / 4 / steps) for a in range(steps, 0, -1)]
        axis = [(-1, -c) for c in corner] + [(k, 0) for k in np.linspace(-1, 1, inner + 1)] + [(1, c) for c in corner[::-1]]
        points, faces = [], []
        for d in range(3):
            u, v = (d + 1) % 3, (d + 2) % 3
            for side in (-1, 1):
                start = len(points)
                for ku, ou in axis:
                    for kv, ov in axis:
                        off = np.zeros(3)
                        off[d], off[u], off[v] = side, ou, ov
                        core = np.zeros(3)
                        core[d], core[u], core[v] = side * (half[d] - r), ku * (half[u] - r), kv * (half[v] - r)
                        p = core + off / np.linalg.norm(off) * r
                        if puff:
                            # Zero along the edge, where the next side begins, or it would tear open.
                            k = r * math.sqrt(0.5)
                            a = (core[u] + ou * k) / (half[u] - r + k)
                            b = (core[v] + ov * k) / (half[v] - r + k)
                            p[d] += side * puff * max(0, 1 - a * a) * max(0, 1 - b * b)
                        points.append(p)
                n = len(axis)
                for i in range(n - 1):
                    for j in range(n - 1):
                        f = [start + i * n + j, start + (i + 1) * n + j, start + (i + 1) * n + j + 1, start + i * n + j + 1]
                        faces.append(f if side > 0 else f[::-1])
        points = np.array(points)
        if shape:
            points = np.array([shape(*p) for p in points])
        if rotation is not None:
            points = points @ rotation.T
        self.add(points + np.array(middle, float), faces, kind)

    def tube(self, path, r, kind, turns=10):
        path = np.asarray(path, float)
        rows = []
        for i, p in enumerate(path):
            ahead = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            ahead /= np.linalg.norm(ahead)
            side = np.cross(ahead, [0, 0, 1] if abs(ahead[2]) < 0.9 else [1, 0, 0])
            side /= np.linalg.norm(side)
            up = np.cross(side, ahead)
            rows.append([p + r * (math.cos(a) * side + math.sin(a) * up) for a in np.linspace(0, 2 * math.pi, turns, False)])
        self.grid(rows, kind, close=True, flip=True)
        for row, flip in ((rows[0], False), (rows[-1], True)):
            f = list(range(turns))
            self.add(row, [f[::-1] if flip else f], kind)

    def disc(self, middle, r, depth, kind, axis="z", turns=20, bevel=0.15):
        """A flat round button or knob, standing on its place."""
        rows = []
        for radius, h in ((r, 0), (r, depth * (1 - bevel)), (r * (1 - bevel), depth), (0.0001, depth)):
            rows.append([(radius * math.cos(a), radius * math.sin(a), h) for a in np.linspace(0, 2 * math.pi, turns, False)])
        rotation = {"z": np.eye(3), "x": turn("y", 90), "-x": turn("y", -90), "y": turn("x", -90), "-y": turn("x", 90)}[axis]
        self.at(middle, rotation).grid(rows, kind, close=True)
        self.back()

    def plate(self, middle, width, height, kind, axis="-x", tilt=0):
        """A flat picture with the whole image on it, like a screen. Seen from where `axis` points."""
        rotation = {"-x": np.eye(3), "x": turn("z", 180), "y": turn("z", -90), "-y": turn("z", 90), "z": turn("y", 90)}[axis]
        w, h = width / 2, height / 2
        self.at(middle, rotation @ turn("y", tilt))
        self.add([(0, w, -h), (0, -w, -h), (0, -w, h), (0, w, h)], [(0, 1, 2, 3)], kind, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
        self.back()

    def fence(self, path, low, high, thick, kind, top=None):
        """An upright panel along a line on the floor, rounded on top. `high` may be a function of the distance."""
        path = np.asarray(path, float)
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        t = thick / 2
        rows = []
        for i, p in enumerate(path):
            ahead = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            n = np.array([-ahead[1], ahead[0]]) / np.linalg.norm(ahead)
            h = high(far[i] / far[-1]) if callable(high) else high
            shape = [(-t, low), (-t, low + (h - low) * 0.5), (-t, h - t)]
            shape += [(-t * math.cos(a), h - t + t * math.sin(a)) for a in np.linspace(0.4, math.pi - 0.4, 5)]
            shape += [(t, h - t), (t, low + (h - low) * 0.5), (t, low)]
            rows.append([(*(p + n * o), z) for o, z in shape])
        self.grid(rows, kind, flip=True)
        for row, flip in ((rows[0], False), (rows[-1], True)):
            f = list(range(len(row)))
            self.add(row, [f if flip else f[::-1]], kind)

    def make(self, mirror=False):
        """The object in Blender, with smooth faces, materials and a UV in meters."""
        points = np.array(self.points)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(points.tolist(), [], self.faces)
        kinds = sorted(set(self.kinds))
        for kind in kinds:
            mesh.materials.append(material(kind))
        mesh.polygons.foreach_set("material_index", [kinds.index(k) for k in self.kinds])
        mesh.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        layer = mesh.uv_layers.new(name="UVMap")
        uv = np.zeros((len(mesh.loops), 2), np.float32)
        for polygon, known in zip(mesh.polygons, self.uvs):
            loops = range(polygon.loop_start, polygon.loop_start + polygon.loop_total)
            if known:
                for loop, where in zip(loops, known):
                    uv[loop] = where
            else:
                axis = int(np.argmax(np.abs(polygon.normal)))
                a, b = [(1, 2), (0, 2), (1, 0)][axis]
                for loop in loops:
                    p = points[mesh.loops[loop].vertex_index]
                    uv[loop] = (p[a], p[b])
        layer.data.foreach_set("uv", uv.ravel())
        made = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(made)
        bpy.context.view_layer.objects.active = made
        bpy.ops.object.select_all(action="DESELECT")
        made.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0002)
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
        return made


_made = {}


def material(kind):
    if kind in _made:
        return _made[kind]
    color, metallic, rough = MATERIALS[kind]
    made = bpy.data.materials.new(kind)
    made.use_nodes = True
    made.use_backface_culling = True
    node = made.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Metallic"].default_value = metallic
    node.inputs["Roughness"].default_value = rough
    _made[kind] = made
    return made


def ready_cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL"):
        try:
            p.compute_device_type = kind
        except TypeError:
            continue
        p.get_devices()
        if any(d.type == kind for d in p.devices):
            for d in p.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 8
    scene.cycles.sample_clamp_indirect = 4


def lamp(middle, size, facing, power):
    """A light with a surface. `facing` is where it shines."""
    from mathutils import Vector
    data = bpy.data.lights.new("lamp", "AREA")
    data.shape, data.size, data.size_y = "RECTANGLE", size[0], size[1]
    data.energy = power
    made = bpy.data.objects.new("lamp", data)
    made.location = middle
    made.rotation_euler = Vector(facing).to_track_quat("-Z", "X").to_euler()
    bpy.context.scene.collection.objects.link(made)
    return made


# How bright "1" is in each layer. The same for every part, so that they match. As LIGHT in src/cabin.
SCALES = (1.0, 10.0, 0.6)




def unwrap(objects):
    """Gives every spot of these objects a place of its own in one picture, where its light is kept."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        layer = o.data.uv_layers.new(name="Light")
        o.data.uv_layers.active = layer
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, scale_to_bounds=False, correct_aspect=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0011, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def pictures(size):
    """One picture for each group of lamps."""
    return [bpy.data.images.new(f"light{k}", size, size, float_buffer=True, is_data=True) for k in range(3)]


def bake(objects, layers, images, samples=320):
    """Lights these objects with each group of lamps on its own, into the picture of that group."""
    ready_cycles(samples)
    scene = bpy.context.scene
    scene.cycles.use_denoising = True
    scene.render.bake.margin = 5
    scene.render.bake.use_clear = False
    for lamps, image in zip(layers, images):
        for other in layers:
            for one in other:
                one.hide_render = other is not lamps
        for made in _made.values():
            tree = made.node_tree
            node = tree.nodes.get("Light") or tree.nodes.new("ShaderNodeTexImage")
            node.name, node.image = "Light", image
            tree.nodes.active = node
        bpy.ops.object.select_all(action="DESELECT")
        for o in objects:
            o.data.uv_layers.active = o.data.uv_layers["Light"]
            o.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})


def keep(images, path):
    """All three in one picture: red, green and blue. Stored as the square root, which keeps dark corners smooth in 8 bits."""
    size = images[0].size[0]
    out = np.ones((size, size, 4), np.float32)
    for channel, (image, scale) in enumerate(zip(images, SCALES)):
        pixels = np.zeros(size * size * 4, np.float32)
        image.pixels.foreach_get(pixels)
        value = pixels.reshape(size, size, 4)[..., :3].mean(-1)
        # Takes out the grain of the ray tracing, within each piece only.
        weight = (value > 0).astype(np.float32)
        for turn_ in range(40):
            total, count = value * weight, weight.copy()
            for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
                near, own = np.roll(value, step, axis), np.roll(weight, step, axis)
                like = own * (np.abs(near - value) < (0.12 if turn_ > 5 else 0.30) * value + 0.002)
                total += near * like
                count += like
            value = np.where(count > 0, total / np.maximum(count, 1), value)
        # What lies inside another part got no light at all. Seen at its edge it would be a black line.
        weight[value < np.percentile(value[weight > 0], 50) * 0.012] = 0
        # Empty places take after their neighbors, or edges would be dark from afar.
        for _ in range(24):
            empty = weight == 0
            if not empty.any():
                break
            total, count = np.zeros_like(value), np.zeros_like(value)
            for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
                near, own = np.roll(value, step, axis), np.roll(weight, step, axis)
                total += near * own
                count += own
            grown = empty & (count > 0)
            value[grown] = (total / np.maximum(count, 1))[grown]
            weight[grown] = 1
        out[..., channel] = np.sqrt(np.clip(value / scale, 0, 1))
    made = bpy.data.images.new("both", size, size, is_data=True)
    made.pixels.foreach_set(out.ravel())
    made.filepath_raw, made.file_format = str(path), "WEBP"
    made.save(quality=82)


def export(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
        o.hide_set(False)
        o.location = (0, 0, 0)
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), use_selection=True, export_apply=True, export_animations=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_texcoord_quantization=14,
        export_vertex_color="NONE",
    )


def far_copy(made, share):
    """The same thing with fewer faces, for further away."""
    copy = made.copy()
    copy.data = made.data.copy()
    copy.name = f"{made.name}_far"
    bpy.context.scene.collection.objects.link(copy)
    fewer = copy.modifiers.new("fewer", "DECIMATE")
    fewer.ratio = share
    return copy


def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for store in (bpy.data.meshes, bpy.data.lights, bpy.data.materials, bpy.data.images):
        for item in list(store):
            store.remove(item)
    _made.clear()
