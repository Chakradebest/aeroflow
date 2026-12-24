"""Renders cabin parts for a look: blender -b --factory-startup -P tools/blender/preview_cabin.py -- shell out.png"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from solid import ready_cycles  # noqa: E402

shell, out = sys.argv[sys.argv.index("--") + 1:][:2]
place = Path(__file__).resolve().parents[2] / "public" / "cabin"
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
bpy.ops.import_scene.gltf(filepath=str(place / "seats.glb"))
bpy.ops.import_scene.gltf(filepath=str(place / f"{shell}.glb"))
things = {o.name: o for o in bpy.context.selected_objects} | {o.name: o for o in bpy.data.objects}
for o in bpy.data.objects:
    o.hide_render = True
for m in bpy.data.materials:
    node = m.node_tree.nodes.get("Principled BSDF")
    if m.name.startswith("glow") or m.name.startswith("accent"):
        node.inputs["Emission Color"].default_value = (1, 0.9, 0.75, 1)
        node.inputs["Emission Strength"].default_value = 3
    if m.name.startswith("pane"):
        node.inputs["Emission Color"].default_value = (0.5, 0.7, 1, 1)
        node.inputs["Emission Strength"].default_value = 3
    if m.name.startswith("screen"):
        node.inputs["Emission Color"].default_value = (0.1, 0.3, 0.6, 1)
        node.inputs["Emission Strength"].default_value = 0.6


def put(name, x, y, side=1, turned=0):
    copy = bpy.data.objects.new("c", things[name].data)
    copy.matrix_world = things[name].matrix_world
    copy.location, copy.scale.y = (x, y, 0), side
    copy.rotation_euler.z = turned
    bpy.context.scene.collection.objects.link(copy)


for i in range(-4, 5):
    long = 1.22 if shell == "787" else 1.066
    for side in (1, -1):
        put("window", i * long, 0, side)
    put("floor", i * long, 0)
    put("bins" if "bins" in things and i < 2 else "roof", i * long, 0)
seats = [("economy", -3.6, 0.79, 3), ("recliner", -0.4, 0.97, 1), ("pod", 1.2, 1.17, 1), ("suite", 3.6, 2.1, 1)]
for row in range(4):
    for j in range(3):
        put("economy", -4.4 + row * 0.79, 2.3 - j * 0.5)
        put("economy", -4.4 + row * 0.79, (j - 1) * 0.5)
for row in range(1):
    put("recliner", -0.9 + row, 2.2)
    put("recliner", -0.9 + row, 0.4)
put("shellseat", 0.2, 2.2)
put("shellseat", 0.2, 0.4)
put("pod", 1.9, 2.02)
put("pod", 1.9, 0.60, -1)
put("suite", 3.9, 1.9)
scene = bpy.context.scene
ready_cycles(96)
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "AgX"
scene.render.resolution_x, scene.render.resolution_y = 900, 560
camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
scene.collection.objects.link(camera)
scene.camera = camera
fill = bpy.data.objects.new("f", bpy.data.lights.new("f", "AREA"))
fill.data.size, fill.data.energy = 6, 60
fill.location = (0, -0.6, 2.2)
scene.collection.objects.link(fill)
views = [((-2.9, -1.2, 1.65), (-4.0, 1.9, 0.8), 20), ((-1.9, -1.25, 1.6), (-0.4, 1.6, 0.7), 22), ((0.6, -1.3, 1.9), (2.0, 1.5, 0.6), 22), ((2.2, -0.7, 1.9), (3.9, 1.9, 0.7), 20), ((-4.1, 1.8, 1.15), (-3.6, 2.7, 1.02), 18), ((-4.8, 1.25, 1.65), (3, 1.0, 1.2), 18)]
from pathlib import Path as P
for i, (eye, aim, lens) in enumerate(views):
    camera.location = eye
    camera.rotation_euler = (Vector(aim) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens, camera.data.clip_start = lens, 0.02
    scene.render.filepath = str(P(out).resolve().with_suffix("")) + f"{i}.png"
    bpy.ops.render.render(write_still=True)
