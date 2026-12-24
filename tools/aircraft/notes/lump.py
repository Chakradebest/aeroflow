import bpy,os
import numpy as np
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath('.aircraft-source/open/767-400er.glb'))
hull=[];rows={}
for t in bpy.data.objects:
    if t.type!='MESH': continue
    pts=[t.matrix_world@v.co for v in t.data.vertices]
    if t.name.startswith('hull'): hull=np.array([p[:] for p in pts])
R=np.abs(hull[:,1]).max(); mid=(hull[:,2].max()+hull[:,2].min())/2; print('R',R,'mid',mid, hull[:,2].min())
for t in bpy.data.objects:
    if t.type!='MESH': continue
    for f in t.data.polygons:
        c=t.matrix_world@f.center; r=np.hypot(c.y,c.z-mid)
        if r>R+.12 and abs(c.y)<4.6 and c.z<mid+.8 and -24<c.x<20:
            rows.setdefault((t.name,int(round(c.x))),[]).append((round(c.y,1),round(c.z,1)))
for k in sorted(rows): v=np.array(rows[k]); print(k,len(v),'y',np.abs(v[:,0]).min(),np.abs(v[:,0]).max(),'z',v[:,1].min(),v[:,1].max())
