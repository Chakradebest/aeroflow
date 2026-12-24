import sys; sys.path.insert(0,'tools/aircraft')
import bpy, numpy as np
from look import assemble, studio
studio()
for n in ('737-700',):
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
    for o in assemble(n):
        p=np.array([v.co for v in o.data.vertices]); 
        if len(p) and (p[:,0].max()>16.85 or p[:,0].min()<-17): print('X',o.name,len(p),len(o.data.polygons),p.min(0).round(2),p.max(0).round(2))
