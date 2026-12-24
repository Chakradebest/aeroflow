"""Reads AC3D files, the format of FlightGear's models, into Blender.

AC3D has its nose to -X and up to +Y. Here the nose is +X, the left wing +Y, and up +Z.
"""

import math
import shlex
from pathlib import Path

import bpy
import numpy as np

TURN = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float)


class Part:
    def __init__(self, name, points, faces, uvs, mats, texture, crease):
        self.name, self.points, self.faces, self.uvs = name, points, faces, uvs
        self.mats, self.texture, self.crease = mats, texture, crease


def read(path):
    """All parts of a file in its own place, and the colors that they use."""
    lines = iter(Path(path).read_text("latin1").splitlines())
    materials, parts = [], []

    def words(line):
        try:
            return shlex.split(line)
        except ValueError:
            return line.replace('"', " ").split()

    def thing(turn, move, inherited):
        name, texture, crease = "", inherited, 61.0
        points, faces, uvs, mats = np.zeros((0, 3)), [], [], []
        rot, loc = np.eye(3), np.zeros(3)
        repeat, offset = np.ones(2), np.zeros(2)
        for line in lines:
            w = words(line)
            if not w:
                continue
            key = w[0]
            if key == "name":
                name = w[1] if len(w) > 1 else ""
            elif key == "data":
                left = int(w[1])
                while left > 0:
                    left -= len(next(lines)) + 1
            elif key == "texture":
                texture = w[1] if len(w) > 1 else ""
            elif key == "texrep":
                repeat = np.array([float(w[1]), float(w[2])])
            elif key == "texoff":
                offset = np.array([float(w[1]), float(w[2])])
            elif key == "rot":
                rot = np.array([float(v) for v in w[1:10]]).reshape(3, 3).T
            elif key == "loc":
                loc = np.array([float(v) for v in w[1:4]])
            elif key == "crease":
                crease = float(w[1])
            elif key == "numvert":
                points = np.array([[float(v) for v in next(lines).split()[:3]] for _ in range(int(w[1]))]).reshape(-1, 3)
            elif key == "numsurf":
                for _ in range(int(w[1])):
                    flags = int(next(lines).split()[1], 16)
                    mat = 0
                    row = next(lines).split()
                    if row[0] == "mat":
                        mat = int(row[1])
                        row = next(lines).split()
                    refs = [next(lines).split() for _ in range(int(row[1]))]
                    if flags & 0xF or len(refs) < 3:
                        continue  # Lines, not surfaces.
                    faces.append([int(r[0]) for r in refs])
                    uvs.append([(float(r[1]), float(r[2])) for r in refs])
                    mats.append(mat)
            elif key == "kids":
                turn2, move2 = turn @ rot, turn @ loc + move
                if faces:
                    placed = (points @ turn2.T + move2) @ TURN.T
                    uv = [[(u * repeat[0] + offset[0], v * repeat[1] + offset[1]) for u, v in face] for face in uvs]
                    parts.append(Part(name, placed, faces, uv, mats, texture, crease))
                for _ in range(int(w[1])):
                    kind = next(lines)
                    while not kind.startswith("OBJECT"):
                        kind = next(lines)
                    thing(turn2, move2, "")
                return

    for line in lines:
        if line.startswith("MATERIAL"):
            # Names may hold anything, also the words that follow them.
            _, _, rest = line.partition(" rgb ")
            w = rest.split()
            color = [float(v) for v in w[:3]]
            shine = float(w[w.index("shi") + 1]) if "shi" in w else 0
            clear = float(w[w.index("trans") + 1]) if "trans" in w else 0
            materials.append((color, shine, clear))
        elif line.startswith("OBJECT"):
            thing(np.eye(3), np.zeros(3), "")
            break
    return parts, materials


def find_texture(path, name):
    """Next to the model, or anywhere in its project."""
    if not name:
        return None
    if Path(name).is_absolute():
        return Path(name)
    near = Path(path).parent / name
    if near.exists():
        return near
    root = Path(path)
    while root.parent.name != "flightgear" and root.parent != root:
        root = root.parent
    hits = [p for p in root.rglob("*") if p.name.lower() == Path(name.replace("\\", "/")).name.lower()]
    return min(hits, key=lambda p: len(str(p))) if hits else None


_images = {}


def material(path, part, index, colors):
    color, shine, clear = colors[index] if index < len(colors) else ([0.8] * 3, 0, 0)
    if part.texture == "glass":
        color, clear, image = [0.09, 0.1, 0.12], 0, None
    else:
        image = find_texture(path, part.texture)
    key = (str(image), tuple(np.round(color, 3)), round(clear, 2))
    if key in _images:
        try:
            _images[key].name
            return _images[key]
        except ReferenceError:
            pass
    made = bpy.data.materials.new("glass" if part.texture == "glass" else image.stem if image else "plain")
    made.use_nodes = True
    tree = made.node_tree
    node = tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (*[c ** 2.2 for c in color], 1)
    node.inputs["Roughness"].default_value = 0.35
    node.inputs["Alpha"].default_value = 1 - clear
    if image:
        picture = tree.nodes.new("ShaderNodeTexImage")
        picture.image = bpy.data.images.load(str(image.resolve()), check_existing=True)
        tree.links.new(picture.outputs["Color"], node.inputs["Base Color"])
        tree.links.new(picture.outputs["Alpha"], node.inputs["Alpha"])
    _images[key] = made
    return made


def place(path, part, colors):
    mesh = bpy.data.meshes.new(part.name or "part")
    mesh.from_pydata(part.points.tolist(), [], part.faces)
    used = sorted(set(part.mats))
    for index in used:
        mesh.materials.append(material(path, part, index, colors))
    layer = mesh.uv_layers.new(name="UVMap")
    if len(mesh.polygons) == len(part.faces):
        for polygon, uv, mat in zip(mesh.polygons, part.uvs, part.mats):
            polygon.material_index = used.index(mat)
            for loop, where in zip(polygon.loop_indices, uv):
                layer.data[loop].uv = where
    made = bpy.data.objects.new(part.name or "part", mesh)
    bpy.context.scene.collection.objects.link(made)
    mesh.shade_smooth()
    bpy.context.view_layer.objects.active = made
    bpy.ops.object.select_all(action="DESELECT")
    made.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(min(max(part.crease, 20), 60)))
    return made
