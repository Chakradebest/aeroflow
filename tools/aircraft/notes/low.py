import sys; sys.path.insert(0,'tools/aircraft')
import bpy, numpy as np
from look import assemble,studio
studio()
for n in open('.aircraft-source/types.txt').read().split():
    n=n.replace('_',' '); bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
    made=assemble(n); L=[]
    for o in made:
        p=np.array([v.co for v in o.data.vertices]); 
        if len(p): L.append((o.name,o['group'],p))
    B=np.concatenate([p for a,g,p in L if g=='body']); x1,x0=B[:,0].max(),B[:,0].min(); f=B[(B[:,0]<x1-.15*(x1-x0))&(B[:,0]>x1-.25*(x1-x0))&(abs(B[:,1])<1)]; keel=np.percentile(f[:,2],2)
    print('X',n,round(keel,2),[(a,g,(p[:,2].min()-keel).round(1),len(p),p[:,0].mean().round(1),abs(p[:,1]).max().round(1)) for a,g,p in L if g in('body','wing') and p[:,2].min()<keel-.55])
