import sys,types,json,re
sys.modules['bpy']=types.ModuleType('bpy'); sys.path.insert(0,'tools/aircraft')
import ac3d, numpy as np
s=json.load(open('tools/aircraft/sources.json')); seen=set()
for n,t in s['types'].items():
    if len(sys.argv)>1 and n not in sys.argv[1:]: continue
    for p in t['parts']:
        f='.aircraft-source/flightgear/'+s['projects'][p['project']]['repo'].replace('/','_')+'/'+p['file']
        if f in seen: continue
        seen.add(f); parts,_=ac3d.read(f)
        print('=====',n,p['file'],len(parts),sum(len(x.faces) for x in parts))
        for x in sorted(parts,key=lambda x:-len(x.faces))[:70 if len(sys.argv)>1 else 34]:
            a,b=x.points.min(0),x.points.max(0)
            print(f"{x.name[:26]:26}{len(x.faces):6} {x.texture.split('/')[-1][:18]:18} x{a[0]:6.1f}..{b[0]:5.1f} y{a[1]:6.1f}..{b[1]:5.1f} z{a[2]:5.1f}..{b[2]:5.1f}")
