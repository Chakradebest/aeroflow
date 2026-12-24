import bpy,sys,os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
for n in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f'.aircraft-source/open/{n}.glb'))
    P=[];F=[];K=[];comp=[]
    for t in bpy.data.objects:
        if t.type!='MESH': continue
        b=len(P); P+=[t.matrix_world@v.co for v in t.data.vertices]
        for p in t.data.polygons: F.append([b+v for v in p.vertices]); K.append(t.data.materials[p.material_index].name.split('.')[0])
    T=BVHTree.FromPolygons(P,F)
    print(n,'x',min(p.x for p in P),max(p.x for p in P))
    for x in np.arange(9,-10,-1.0):
        row=[]
        for y in (0,.8,1.4,1.7,2.0,2.4,3.0):
            h=T.ray_cast(Vector((x,y,-20)),Vector((0,0,1))); row.append('  -   ' if h[0] is None else f"{h[0].z:5.2f}{'r' if h[1].z>0 else ' '}")
        s=T.ray_cast(Vector((x,20,-1.2)),Vector((0,-1,0)))
        print(f'{x:5.1f}',' '.join(row))
    # loose components of parts near the belly
    key={};par={}
    def f(a):
        while par[a]!=a: par[a]=par[par[a]];a=par[a]
        return a
    ks=[tuple(round(c,2) for c in p) for p in P]
    for k in ks: par.setdefault(k,k)
    for fa in F:
        for v in fa[1:]: par[f(ks[v])]=f(ks[fa[0]])
    g={}
    for i,fa in enumerate(F): g.setdefault(f(ks[fa[0]]),[]).append(i)
    for r,l in g.items():
        q=np.array([ks[v] for i in l for v in F[i]]); lo,hi=q.min(0),q.max(0)
        if abs(q[:,1]).max()<6.5 and hi[2]<-1.6 and lo[0]>-24 and hi[0]<20: print('piece',len(l),K[l[0]],lo.round(2),hi.round(2))
