import sys; sys.path.insert(0,'tools/aircraft')
import bpy, numpy as np
from look import assemble, studio
studio()
for n in ('777-200ER','777-200LR'):
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
    for o in assemble(n):
        p=np.array([v.co for v in o.data.vertices])
        if len(p) and p[:,2].max()>3.5: 
            q=p[p[:,2]>8]; print('X',n,o['group'],o.name,len(o.data.polygons),p.min(0).round(2),p.max(0).round(2),'high', q.min(0).round(2) if len(q) else '')
