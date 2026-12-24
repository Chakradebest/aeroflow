import sys; sys.path.insert(0,'tools/aircraft')
import bpy, numpy as np
from look import assemble, studio
studio()
name,pat=sys.argv[sys.argv.index('--')+1:]
import re
for o in assemble(name.replace('_',' ')):
    if re.search(pat,o['group']):
        p=np.array([v.co for v in o.data.vertices]); print('X',o['group'],o.name,len(o.data.polygons),p.min(0).round(2),p.max(0).round(2))
