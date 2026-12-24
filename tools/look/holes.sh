"/c/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup -P tools/look/holes.py -- "$@" 2>&1 | grep -cE "^DONE"
python - <<'P'
import glob,os
from PIL import Image,ImageDraw
n=sorted(os.path.basename(f)[:-4] for f in glob.glob('public/aircraft/*.glb'))
for s in range(0,len(n),9):
    im=Image.new('RGB',(4*480,9*315)); d=ImageDraw.Draw(im)
    for i,a in enumerate(n[s:s+9]):
        for k in range(4): im.paste(Image.open(f'.smoke/holes/{a}-{k}.png').convert('RGB').resize((480,315)),(k*480,i*315))
        d.text((6,i*315+4),a,fill='white')
    im.save(f'.smoke/holes{s//9}.jpg',quality=88)
P
