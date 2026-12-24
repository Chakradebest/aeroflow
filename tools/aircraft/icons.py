"""Draws the icons of the aircraft: each model from above, nose up, in white.

    blender -b --factory-startup -P tools/aircraft/icons.py [-- type ...]
"""

import math
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
AIRCRAFT = ROOT / "public" / "aircraft"
wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [p.stem for p in sorted(AIRCRAFT.glob("*.glb"))]

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"

for name in wanted:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    bpy.ops.import_scene.gltf(filepath=str(AIRCRAFT / f"{name}.glb"))
    for made in bpy.data.materials:
        label = made.name.split(".")[0]
        if label in ("hull", "parts") and made.users:
            node = made.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(str(AIRCRAFT / "paint" / f"{name}-plain-{label}.webp"))
            made.node_tree.links.new(node.outputs[0], made.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    corners = [o.matrix_world @ v.co for o in scene.objects if o.type == "MESH" for v in o.data.vertices]
    low, high = [min(c[i] for c in corners) for i in (0, 1)], [max(c[i] for c in corners) for i in (0, 1)]
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.type, camera.data.clip_end = "ORTHO", 500
    camera.data.ortho_scale = max(high[0] - low[0], high[1] - low[1]) * 1.04
    camera.location = ((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, 100)
    camera.rotation_euler = (0, 0, math.radians(-90))
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 3.0, 0.5
    sun.rotation_euler = (math.radians(38), math.radians(-28), 0)
    scene.collection.objects.link(sun)
    scene.camera = camera
    scene.render.filepath = str(AIRCRAFT / f"{name}.png")
    bpy.ops.render.render(write_still=True)
    for made in list(bpy.data.materials):
        bpy.data.materials.remove(made)
    print("ICON", name, flush=True)
