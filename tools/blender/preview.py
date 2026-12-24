"""Renders finished models for a look: blender -b --factory-startup -P tools/blender/preview.py -- name view out.png"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

name, view, out = sys.argv[sys.argv.index("--") + 1:][:3]
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
bpy.ops.import_scene.gltf(filepath=str(Path(__file__).resolve().parents[2] / "public" / "aircraft" / f"{name}.glb"))
made = bpy.context.selected_objects[0]
size = made.dimensions.length
scene = bpy.context.scene
camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
scene.collection.objects.link(camera)
views = {
    "front": ((0.62, 0.52, 0.17), (0.08, 0, 0), 0.62), "side": ((0, 1.1, 0.03), (0, 0, 0.02), 1.0),
    "rear": ((-0.55, 0.45, 0.25), (0, 0, 0), 0.7), "nose": ((0.46, 0.17, 0.035), (0.29, 0, 0.0), 0.5),
    "engine": ((0.33, 0.36, 0.0), (0.06, 0.13, -0.02), 0.5), "below": ((0.35, 0.35, -0.4), (0, 0, 0), 0.8),
}
where, target, _ = views[view]
camera.location = Vector(where) * size
aim = Vector(target) * size
camera.rotation_euler = (aim - camera.location).to_track_quat("-Z", "Y").to_euler()
camera.data.lens = 42
camera.data.clip_end = 1000
scene.camera = camera
sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
sun.data.energy, sun.data.angle = 4, 0.02
sun.rotation_euler = (math.radians(48), 0, math.radians(120))
scene.collection.objects.link(sun)
world = scene.world or bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.58, 0.85, 1)
scene.render.engine = "CYCLES"
p = bpy.context.preferences.addons["cycles"].preferences
p.compute_device_type = "OPTIX"
p.get_devices()
for d in p.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = 48
scene.view_settings.view_transform = "AgX"
scene.render.resolution_x, scene.render.resolution_y = 1000, 640
scene.render.filepath = str(Path(out).resolve())
bpy.ops.render.render(write_still=True)
