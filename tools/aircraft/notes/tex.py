import sys,types,json,re
sys.modules['bpy']=types.ModuleType('bpy'); sys.path.insert(0,'tools/aircraft')
import ac3d, numpy as np
from pathlib import Path
from recipes import RECIPES,SKIP
P=json.load(open('tools/aircraft/sources.json'))['projects']
for n in sys.argv[1:]:
    for one in RECIPES[n]:
        f='.aircraft-source/flightgear/'+P[one['project']]['repo'].replace('/','_')+'/'+one['file']; parts,mats=ac3d.read(f); g={}
        sk=one['skip'] and re.compile(one['skip'],re.I if one['skip'].islower() else 0)
        for x in parts:
            if SKIP.search(x.name) or (sk and sk.search(x.name)): continue
            g.setdefault(x.texture,[]).append(x)
        print('==',n,one['file'].split('/')[-1])
        for t,l in g.items():
            print('  [',t,']',' '.join(sorted({f"{x.name}" for x in l}))[:420])
