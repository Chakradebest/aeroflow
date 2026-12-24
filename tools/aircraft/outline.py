"""Saves the edges of assembled models, to lay them over the makers' drawings: see compare.py."""
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from look import assemble, studio  # noqa: E402

out, *names = sys.argv[sys.argv.index("--") + 1:]
studio()
for name in names:
    name = name.replace("_", " ")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    faces, groups = [], []
    for o in assemble(name):
        o.data.calc_loop_triangles()
        points = np.array([v.co for v in o.data.vertices])
        faces += [points[list(t.vertices)] for t in o.data.loop_triangles]
        groups += [o["group"]] * len(o.data.loop_triangles)
    np.savez_compressed(f"{out}/{name.replace(' ', '_')}.npz", faces=np.array(faces, np.float32), groups=np.array(groups))
    print("SAVED", name, len(faces), flush=True)
