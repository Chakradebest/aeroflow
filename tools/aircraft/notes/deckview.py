import bpy,sys,json,re,glob,math; sys.path.insert(0,'tools/aircraft')
import numpy as np
from pathlib import Path
from mathutils import Matrix,Vector
import ac3d
from flightgear import Scene
from decks import DECKS
from look import studio
P=json.load(open('tools/aircraft/sources.json'))['projects']
studio(); sc=bpy.context.scene; sc.cycles.samples=24; sc.render.resolution_x,sc.render.resolution_y=1100,700
w=sc.world.node_tree.nodes['Background']; w.inputs[0].default_value=(.8,.88,1,1); w.inputs[1].default_value=1.0
EYES={'a350':(-.525,2.36,-13.88),'atr':None,'717':None,'7478':None,'757':(-.55,1.56,2.275),'777':None}
for k in sys.argv[sys.argv.index('--')+1:]:
    d=DECKS[k]; base=(Path('.aircraft-source/flightgear')/P[d['project']]['repo'].replace('/','_')).resolve(); s=Scene(base,d.get('folder','')); s.load(base/d['root'])
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete(); n=0; allp=[]
    for f,t,sh in s.found:
        if f.suffix.lower()!='.ac': continue
        try: parts,colors=ac3d.read(f)
        except Exception as e: print('X bad',f.name,e); continue
        for p in parts:
            p.points=p.points@t.T+sh
            o=ac3d.place(f,p,colors); n+=len(p.faces); allp.append((f.name,p.name,p.points))
    print('X',k,n); eye=Vector(d['eye'])
    c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera=c; c.location=eye; c.data.lens=17; c.data.clip_start=.02
    c.rotation_euler=(Vector((math.cos(math.radians(14)),-.25,-math.sin(math.radians(14))))).to_track_quat('-Z','Y').to_euler()
    l=bpy.data.objects.new('l',bpy.data.lights.new('l','AREA')); l.data.energy=25; l.data.size=1.2; l.location=eye+Vector((-.2,-.3,.6)); sc.collection.objects.link(l)
    sc.render.filepath=str(Path(f'.aircraft-source/look/deck-{k}.png').resolve()); bpy.ops.render.render(write_still=True)
