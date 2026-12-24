import sys,json; sys.path.insert(0,'tools/aircraft')
import numpy as np, compare as C
from pathlib import Path
names=sys.argv[1:] or list(C.DRAWINGS)
units={}
for name in names:
    o=C.SOURCE/'outline'/f"{name.replace(' ','_')}.npz"
    if not o.exists(): print(name,'no outline'); continue
    faces=np.load(o)['faces']
    try:
        C.find(name,faces,'top',units); got=C.find(name,faces,'side',units)
    except Exception as e: print(name,'ERR',e); continue
    if got is None: print(name,'no side'); continue
    L=np.asarray(got[0],float).reshape(-1,2,2)
    z=faces[...,2]; belly=z.min()
    # connected polylines -> circles
    key=lambda p:(round(p[0]/.03),round(p[1]/.03))
    par={}
    def f(a):
        while par[a]!=a: par[a]=par[par[a]]; a=par[a]
        return a
    for a,b in L:
        a,b=key(a),key(b); par.setdefault(a,a); par.setdefault(b,b); par[f(a)]=f(b)
    g={}
    for a,b in L: g.setdefault(f(key(a)),[]).extend([a,b])
    out=set()
    for pts in g.values():
        p=np.array(pts)
        if len(p)<16: continue
        A=np.c_[2*p,np.ones(len(p))]; s,*_=np.linalg.lstsq(A,(p**2).sum(1),rcond=None)
        r=np.sqrt(max(0,s[2]+s[0]**2+s[1]**2)); e=np.abs(np.hypot(*(p-s[:2]).T)-r).max()
        ang=np.sort(np.arctan2(*(p-s[:2]).T)); 
        if .18<r<.9 and e<.07*r and np.diff(ang).max()<1.2 and s[1]<faces[...,2].mean(): out.add(tuple(float(round(v,2)) for v in (s[0],s[1],r)))
    nose=faces[...,0].max(); 
    sg=1 if np.median(L[...,0])*np.median(faces[...,0])>=0 else -1
    pl=L.reshape(-1,2); print(name,'x',round(pl[:,0].min(),2),round(pl[:,0].max(),2),'faces',round(faces[...,0].min(),2),round(faces[...,0].max(),2),'nose',round(nose,2),'low line',round(L[...,1].min(),2),'wheels',sorted(out,reverse=True)[:14],flush=True)
