"/c/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup -P tools/aircraft/close.py -- "$@" 2>&1 | grep -E "closed|Error|line "
bash tools/look/holes.sh "$@" >/dev/null
python - "$@" <<'P'
import sys
from PIL import Image
n=sys.argv[1:]
im=Image.new('RGB',(2560,420*len(n)))
for i,a in enumerate(n):
    for k in range(4): im.paste(Image.open(f'.smoke/holes/{a}-{k}.png').convert('RGB'),(k*640,i*420))
im.save('.smoke/h3.jpg',quality=90)
P
