import bpy,os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath('.aircraft-source/open/atr-72-600.glb'))
P=[];F=[]
for t in bpy.data.objects:
    if t.type!='MESH': continue
    b=len(P);P+=[t.matrix_world@v.co for v in t.data.vertices];F+=[[b+v for v in p.vertices] for p in t.data.polygons]
T=BVHTree.FromPolygons(P,F); print('x',min(p.x for p in P),max(p.x for p in P))
h=[T.ray_cast(Vector((5,0,20)),Vector((0,0,-1)))[0].z,T.ray_cast(Vector((5,0,-20)),Vector((0,0,1)))[0].z]; m=sum(h)/2; print('mid',m,h)
for th in (40,20,0,-20,-40,-60):
  for s in (1,-1):
    a=np.radians(th);d=Vector((0,s*np.cos(a),np.sin(a)));r=[]
    for x in np.arange(-4,-12,-.25):
        q=T.ray_cast(Vector((x,0,m))+d*6,-d); r.append(' .. ' if q[0] is None else f"{(q[0]-Vector((x,0,m))).length:4.2f}"+('r' if q[1].dot(d)<0 else ''))
    print(th,s,' '.join(r))
