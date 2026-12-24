import sys,os
from PIL import Image
out,*ns=sys.argv[1:]
s=Image.new('RGB',(2720,1720))
for i,n in enumerate(ns):
    if os.path.exists(f'.smoke/{n}.png'): s.paste(Image.open(f'.smoke/{n}.png').convert('RGB').resize((1360,860)),((i%2)*1360,(i//2)*860))
s.save(f'.smoke/{out}.jpg',quality=88)
