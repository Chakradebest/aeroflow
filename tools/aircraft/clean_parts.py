"""Takes out what hangs loose below the 767: leftovers of landing gear that the open model is flown with.

    blender -b --factory-startup -P tools/aircraft/clean_parts.py
Run it after build.py.
"""
from pathlib import Path
import bpy
import bmesh
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public" / "aircraft"
for file in ("767-300er", "767-400er"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(OUT / f"{file}.glb"))
    thing = bpy.data.objects["parts"]
    mesh = bmesh.new()
    mesh.from_mesh(thing.data)
    # Seams split points, so what touches is found by place.
    place, group = {}, {}
    def find(key):
        while group[key] != key:
            group[key] = group[group[key]]
            key = group[key]
        return key
    for face in mesh.faces:
        keys = [tuple(round(c, 2) for c in v.co) for v in face.verts]
        for key in keys:
            group.setdefault(key, key)
        for key in keys[1:]:
            group[find(key)] = find(keys[0])
    sets = {}
    for key in group:
        sets.setdefault(find(key), []).append(key)
    every = np.array(list(group))
    loose = set()
    for keys in sets.values():
        points = np.array(keys)
        small = len(points) <= 24 and points[:, 2].max() < -3.3
        leg = points[:, 2].max() < -3.0 and np.abs(points[:, 1]).max() < 7
        # Nothing of a flying 767 but its engines reaches below the belly.
        if points[:, 2].max() < -4.6 and np.abs(points[:, 1]).max() < 5.5:
            loose |= set(keys)
            continue
        if not small and not leg:
            continue
        mine = set(keys)
        rest = np.array([k for k in map(tuple, every) if k not in mine])
        if min(np.sqrt(((rest - p) ** 2).sum(1)).min() for p in points) > (0.45 if small else 1.0):
            loose |= mine
    gone = [f for f in mesh.faces if tuple(round(c, 2) for c in f.verts[0].co) in loose]
    print("CLEAN", file, len(gone), "triangles taken out")
    bmesh.ops.delete(mesh, geom=gone, context="FACES")
    mesh.to_mesh(thing.data)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{file}.glb"), export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_normals=True, export_tangents=False, export_vertex_color="NONE", export_animations=False, export_skins=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=15,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=14,
    )
