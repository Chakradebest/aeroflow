import sys,struct,zlib
from pathlib import Path
from gimpformats.gimpXcfDocument import GimpDocument
for f in sys.argv[1:]:
    d=GimpDocument(f); print(f,d.width,d.height)
    for l in d._layers: print('   ',l.name[:40],l.width,l.height,'vis' if l.visible else '-',l.opacity if hasattr(l,'opacity') else '')
    import os,re
    out=f'kits/{Path(f).stem}'; os.makedirs(out,exist_ok=True)
    for i,l in enumerate(d._layers):
        try:
            im=l.image.convert('RGBA'); 
            from PIL import Image
            full=Image.new('RGBA',(d.width,d.height),(0,0,0,0)); full.paste(im,(getattr(l,'x_offset',getattr(l,'xOffset',0)) or 0,getattr(l,'y_offset',getattr(l,'yOffset',0)) or 0)); full.save(f"{out}/{i:02}-{re.sub(r'[^A-Za-z0-9]+','_',l.name)[:30]}.png")
        except Exception as e: print('     x',l.name,repr(e)[:80])
