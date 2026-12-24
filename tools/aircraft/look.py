"""Pictures of models for judging: blender -b --factory-startup -P tools/aircraft/look.py -- out view [--gear] name=file.ac ..."""
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import ac3d  # noqa: E402

SKIP = re.compile(r"gear|wheel|tire|tyre|strut|nlg|mlg|bogie|light|strobe|beacon|contrail|shadow|jetway|pilot|seat|cockpit|panel|interior|tug|cone|chock|smoke|spray|ground|service|blur|spin.*fast|door.*open|bay", re.I)


def studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 900, 520
    scene.view_settings.view_transform = "Standard"
    world = scene.world or bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.63, 0.82, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8


def shoot(objects, view, out):
    scene = bpy.context.scene
    points = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    low = Vector([min(q[i] for q in points) for i in range(3)])
    high = Vector([max(q[i] for q in points) for i in range(3)])
    size, middle = high - low, (high + low) / 2
    s = max(size.x, size.y)
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    nose = Vector((high.x, 0, middle.z - size.z * 0.18))
    eye, aim, lens = {
        "quarter": (middle + Vector((0.95, 0.75, 0.22)) * s, middle, 50),
        "rear": (middle + Vector((-0.95, 0.75, 0.3)) * s, middle, 50),
        "nose": (nose + Vector((0.12, 0.19, 0.035)) * s, nose + Vector((-0.06, 0, 0.0)) * s, 38),
        "side": (middle + Vector((0, 1.5, 0)) * s, middle, 50),
        "top": (middle + Vector((0, 0, 1.5)) * s, middle, 50),
        "below": (middle + Vector((0.55, 0.75, -0.75)) * s, middle, 60),
        "root": (Vector((middle.x + s * 0.12, s * 0.3, middle.z - s * 0.1)), Vector((middle.x + s * 0.02, 0, middle.z)), 30),
        "tail": (Vector((low.x, 0, middle.z)) + Vector((-0.12, 0.3, 0.1)) * s, Vector((low.x + s * 0.08, 0, middle.z)), 38),
    }[view]
    camera.location = eye
    camera.rotation_euler = (aim - eye).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens, camera.data.clip_end = lens, 5000
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
    sun.data.energy, sun.data.angle = 3, 0.02
    sun.rotation_euler = (math.radians(40), 0, math.radians(125))
    scene.collection.objects.link(sun)
    scene.render.filepath = str(Path(out).resolve())
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(camera)
    bpy.data.objects.remove(sun)
    return size


GLASS = re.compile(r"^(?!.*(frame|shell)).*(window(?!s?\.?frame)|wind(sh(ield|eild)|screen)|glass|hublot)|^cockpitshell_0_0$", re.I)


def cut(thing, where, much, side):
    """Takes a slice out behind `where`, and closes the gap: in front of the wing the nose moves back, behind
    the wing the tail moves forward."""
    mesh = bmesh.new()
    mesh.from_mesh(thing.data)
    front = side == "nose"
    if much > 0:
        return lengthen(thing, mesh, where, much, front)
    low, high = (where + much, where) if front else (where, where - much)
    for x in (low, high):
        mesh_all = mesh.verts[:] + mesh.edges[:] + mesh.faces[:]
        bmesh.ops.bisect_plane(mesh, geom=mesh_all, plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-5)
    gone = [f for f in mesh.faces if low + 1e-4 < f.calc_center_median().x < high - 1e-4]
    bmesh.ops.delete(mesh, geom=gone, context="FACES")
    for v in mesh.verts:
        if front and v.co.x > high - 1e-4:
            v.co.x += much
        elif not front and v.co.x < low + 1e-4:
            v.co.x -= much
    bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if not v.link_faces], context="VERTS")
    mesh.to_mesh(thing.data)
    mesh.free()


def fit(thing, group, fits):
    """Moves and stretches a part as fit.py worked out from the maker's drawing."""
    if group == "engine" and "engine" in fits:
        # Inner and outer engines each have their own. Some parts hold those of both sides.
        for v in thing.data.vertices:
            if abs(v.co.y) > 1:
                one = min(fits["engine"], key=lambda e: abs(abs(v.co.y) - e["y"]))
                v.co += Vector((one["dx"], math.copysign(one["dy"], v.co.y), one.get("dz", 0)))
    group = "wing" if group == "winglet" else group
    if group in fits and group != "engine":
        f = fits[group]
        anchor = Vector((f["x"], 0, f.get("z", 0)))
        grow = Matrix.Diagonal((f["sx"], f.get("sy", 1), f.get("sz", 1), 1))
        thing.data.transform(Matrix.Translation(anchor + Vector((f["dx"], 0, 0))) @ grow @ Matrix.Translation(-anchor))


def lengthen(thing, mesh, where, much, front):
    """Puts in a copy of the slice next to `where`, with its windows, and moves the nose or the tail away."""
    low, high = (where - much, where) if front else (where, where + much)
    for x in (low, high):
        bmesh.ops.bisect_plane(mesh, geom=mesh.verts[:] + mesh.edges[:] + mesh.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-5)
    slice_ = [f for f in mesh.faces if low + 1e-4 < f.calc_center_median().x < high - 1e-4]
    copy = bmesh.ops.duplicate(mesh, geom=slice_)["geom"]
    new = {v for v in copy if isinstance(v, bmesh.types.BMVert)}
    outside = [f for f in mesh.faces if (f.calc_center_median().x > high - 1e-4 if front else f.calc_center_median().x < low + 1e-4)]
    # The part beyond gets points of its own, so that it can move away.
    if outside:
        bmesh.ops.split(mesh, geom=outside)
    outside = [f for f in mesh.faces if (f.calc_center_median().x > high - 1e-4 if front else f.calc_center_median().x < low + 1e-4)]
    far = {v for f in outside for v in f.verts}
    step = much if front else -much
    for v in new | far:
        v.co.x += step
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts[:], dist=0.001)
    bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if not v.link_faces], context="VERTS")
    mesh.to_mesh(thing.data)
    mesh.free()


def raked_tips(made, edges):
    """Swept-back wing tips, joined to the end of the wing. `edges`: distance from the middle, and how far the
    front and rear edges lie behind the front edge of the wing where it ends."""
    points = np.concatenate([np.array([v.co for v in o.data.vertices]) for o in made if o["group"] == "wing" and len(o.data.vertices)])
    points[:, 1] = np.abs(points[:, 1])
    end = points[:, 1].max()
    last = points[points[:, 1] > end - 0.35]
    inner = points[np.abs(points[:, 1] - (end - 5)) < 0.6]
    rise = (last[:, 2].mean() - inner[:, 2].mean()) / 5
    front, back, middle = last[:, 0].max(), last[:, 0].min(), last[:, 2].mean()
    # The upper and lower side of a thin wing, from the front edge to the rear edge.
    along = np.array([0, 0.015, 0.06, 0.15, 0.3, 0.5, 0.75, 1])
    thick = 0.11 * 5 * (0.2969 * along**0.5 - 0.126 * along - 0.3516 * along**2 + 0.2843 * along**3 - 0.1015 * along**4)
    ring = [(a, h) for a, h in zip(along, thick)] + [(a, -h * 0.7) for a, h in list(zip(along, thick))[-2:0:-1]]
    out = []
    for side in (1, -1):
        rows = [(end - 0.05, front, back)] + [(y, front - a, front - b) for y, a, b in edges]
        vertices = [(a + (b - a) * u, side * y, middle + (y - end) * rise + h * (a - b)) for y, a, b in rows for u, h in ring]
        n = len(ring)
        faces = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(rows) - 1) for k in range(n)]
        faces.append(tuple((len(rows) - 1) * n + k for k in range(n)))
        mesh = bpy.data.meshes.new("rakedtip")
        mesh.from_pydata(vertices, [], [f[::side] for f in faces])
        mesh.shade_smooth()
        thing = bpy.data.objects.new("rakedtip", mesh)
        bpy.context.scene.collection.objects.link(thing)
        thing["group"] = "winglet"
        paint = bpy.data.materials.get("tip") or bpy.data.materials.new("tip")
        mesh.materials.append(paint)
        out.append(thing)
    return out


def assemble(name):
    """All parts of an aircraft, with unpainted textures. Returns the objects."""
    import json
    from recipes import RECIPES, SKIP, SKIP_TEXTURE, group_of
    fits = Path(__file__).parent / "fits.json"
    fits = json.loads(fits.read_text()).get(name, {}) if fits.exists() else {}
    root = Path(__file__).resolve().parents[2]
    projects = json.loads((Path(__file__).parent / "sources.json").read_text())["projects"]
    made = []
    for one in RECIPES[name]:
        if "raked" in one:
            made += raked_tips(made, one["raked"])
            continue
        path = root / ".aircraft-source" / "flightgear" / projects[one["project"]]["repo"].replace("/", "_") / one["file"]
        parts, colors = ac3d.read(path)
        skip = one["skip"] and re.compile(one["skip"], re.I if one["skip"].islower() else 0)
        for part in parts:
            if one["only"] and not re.search(one["only"], part.name):
                continue
            if (not one["only"] and SKIP.search(part.name)) or (skip and skip.search(part.name)):
                continue
            if SKIP_TEXTURE.search(Path(part.texture).stem):
                continue
            blank = one["blank"].get(Path(part.texture).stem) or (one["blank"].get("*") if part.texture else None)
            if blank:
                part.texture = str(root / ".aircraft-source" / "blank" / f"{blank}.png")
            if GLASS.search(part.name):
                part.texture = "glass"
            if one["clip"]:
                keep = [i for i, face in enumerate(part.faces) if one["clip"](*part.points[face].mean(axis=0))]
                part.faces, part.uvs, part.mats = [part.faces[i] for i in keep], [part.uvs[i] for i in keep], [part.mats[i] for i in keep]
                if not keep:
                    continue
            thing = ac3d.place(path, part, colors)
            engine_file = bool(re.search(r"CFM|trent|GEnx|GE_CF6|RB211|nacelle", one["file"]))
            thing["group"] = group = group_of(part.name, engine_file)
            for where, much, side in one["cuts"] if group not in ("wing", "winglet", "engine") else ():
                cut(thing, where, much, side)
            grown = Matrix.Diagonal((*one["scale"], 1))
            thing.data.transform(Matrix.Translation(Vector(one["at"])) @ Matrix.Rotation(math.radians(one["turn"]), 4, "Z") @ grown)
            fit(thing, group, fits)
            made.append(thing)
    return made


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    out, views = args[0], args[1].split(",")
    studio()
    for name in args[2:]:
        name = name.replace("_", " ")
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete()
        try:
            made = assemble(name)
        except Exception as error:
            print("FAILED", name, repr(error), flush=True)
            continue
        faces = sum(len(o.data.polygons) for o in made)
        for view in views:
            size = shoot(made, view, f"{out}/{name.replace(' ', '_')}-{view}.png")
        print("SIZE", name, [round(v, 1) for v in size], faces, len(made), flush=True)
