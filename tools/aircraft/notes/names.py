import sys; sys.path.insert(0,'tools/aircraft')
import bpy,re, numpy as np
from look import assemble,studio
studio()
for n in ('717-200','737 MAX 8','747-8I','747-400','767-300ER','787-9','A220-100','A330-200','A319-100','777-200LR'):
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
    L=[]
    for o in assemble(n):
        p=np.array([v.co for v in o.data.vertices])
        if not len(p): continue
        L.append((o['group'],o.name,len(o.data.polygons),p.min(0).round(1).tolist(),p.max(0).round(1).tolist()))
    print('X ==',n)
    for g in ('engine',): print('X ',g,[(a[1],a[2]) for a in L if a[0]==g])
    for a in L:
        if a[0]=='body' and (max(abs(a[3][1]),abs(a[4][1]))>5 or 'oor' in a[1] and a[2]>30): print('X  body',a[1:])
        if n[0:4] in('A220',) and a[0] in('wing','winglet'): print('X  w',a[1:])
