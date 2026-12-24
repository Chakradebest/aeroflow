import bpy,sys,math; sys.path.insert(0,'tools/aircraft')
from pathlib import Path
from look import studio, shoot
studio(); bpy.context.scene.cycles.samples=48
args=sys.argv[sys.argv.index('--')+1:]
for w in args[1:]:
    file,air=w.split('@'); air=air or 'plain'
    bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
    bpy.ops.import_scene.gltf(filepath=str(Path(f'public/aircraft/{file}.glb').resolve()))
    for m in bpy.data.materials:
        base=m.name.split('.')[0]
        if base in('hull','parts') and m.users:
            t=m.node_tree; n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(str(Path(f'public/aircraft/paint/{file}-{air}-{base}.webp').resolve())); t.links.new(n.outputs[0],t.nodes['Principled BSDF'].inputs['Base Color'])
    made=[o for o in bpy.context.scene.objects if o.type=='MESH']
    for v in args[0].split(','): shoot(made,v,f'.aircraft-source/look/{file}_{air}-{v}.png')
    print('SHOT',w,flush=True)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
