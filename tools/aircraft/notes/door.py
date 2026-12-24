import bpy,os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath('.aircraft-source/open/a220-300.glb'))
P=[];F=[];K=[]
for t in bpy.data.objects:
    if t.type!='MESH': continue
    b=len(P); P+=[t.matrix_world@v.co for v in t.data.vertices]
    for p in t.data.polygons: F.append([b+v for v in p.vertices]); K.append(t.name+' '+t.data.materials[p.material_index].name.split('.')[0])
T=BVHTree.FromPolygons(P,F)
for side in (1,-1):
  print('side',side)
  for z in (0,-.2,-.4,-.6,-.8,-1.0,-1.2,-1.4):
    r=[]
    for x in np.arange(12.4,-12.4,-.4):
        h=T.ray_cast(Vector((x,side*6,z)),Vector((0,-side,0)))
        r.append(' . ' if h[0] is None else f"{(np.hypot(h[0].y,h[0].z)-1.84)*100:3.0f}"+('' ))
    print(f'{z:4.1f}',' '.join(r))
bad={}
for f,k in zip(F,K):
    c=sum((P[v] for v in f),Vector())/len(f)
    if -12<c.x<12.4 and abs(c.x-0)>0 and c.z<.2 and c.z>-1.6 and np.hypot(c.y,c.z)>1.88 and np.hypot(c.y,c.z)<2.3 and (c.x>6.5 or c.x<-4): bad.setdefault((k,round(c.x)),[]).append(round(float(np.hypot(c.y,c.z)),2))
for k,v in sorted(bad.items()): print(k,len(v),min(v),max(v))
