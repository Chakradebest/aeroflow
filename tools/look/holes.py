import bpy, sys, math, glob, os
BELLY=os.environ.get('BELLY')
from mathutils import Vector
names=sys.argv[sys.argv.index('--')+1:] or sorted(os.path.basename(f)[:-4] for f in glob.glob('public/aircraft/*.glb'))
S=None
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f'public/aircraft/{n}.glb'))
    m=bpy.data.materials.new('x'); m.use_nodes=True; t=m.node_tree; t.nodes.clear()
    g=t.nodes.new('ShaderNodeNewGeometry'); d=t.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value=(.75,.78,.82,1)
    e=t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(1,0,0,1); x=t.nodes.new('ShaderNodeMixShader'); o=t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(g.outputs['Backfacing'],x.inputs[0]); t.links.new(d.outputs[0],x.inputs[1]); t.links.new(e.outputs[0],x.inputs[2]); t.links.new(x.outputs[0],o.inputs[0])
    pts=[]
    for ob in bpy.data.objects:
        if ob.type=='MESH':
            for i in range(len(ob.material_slots)): ob.material_slots[i].material=m
            if not ob.material_slots: ob.data.materials.append(m)
            pts+= [ob.matrix_world@Vector(c) for c in ob.bound_box]
    lo=Vector([min(p[i] for p in pts) for i in range(3)]); hi=Vector([max(p[i] for p in pts) for i in range(3)]); mid=(lo+hi)/2; L=max(hi-lo)
    sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.eevee.taa_render_samples=8
    sc.render.resolution_x=640; sc.render.resolution_y=420; sc.view_settings.view_transform='Standard'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.42,.5,1)
    l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); l.data.energy=2; l.rotation_euler=(.6,.5,0); sc.collection.objects.link(l)
    l2=bpy.data.objects.new('s2',bpy.data.lights.new('s2','SUN')); l2.data.energy=1.5; l2.rotation_euler=(2.6,.4,.5); sc.collection.objects.link(l2)
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); cam.data.type='ORTHO'; cam.data.clip_end=1000; sc.collection.objects.link(cam); sc.camera=cam
    for k,(dirv,scale,off) in enumerate([((.35,.55,-.8),.42,0),((-.5,-.6,-.6),.42,0),((-.7,.45,-.4),.35,-.3),((-.5,.4,.6),.4,0)] if BELLY else [((.55,.6,-.75),.95,0),((-.6,.5,-.7),.62,0),((.5,.7,.45),.95,0),((-.8,.45,.35),.62,0)]):
        v=Vector(dirv).normalized(); cam.location=mid+v*L*2+Vector((off*L if BELLY else 0,0,0)); cam.rotation_euler=(-v).to_track_quat('-Z','Y').to_euler(); cam.data.ortho_scale=L*scale
        sc.render.filepath=os.path.abspath(f'.smoke/holes/{n}-{k}.png'); bpy.ops.render.render(write_still=True)
    print('DONE',n,flush=True)
