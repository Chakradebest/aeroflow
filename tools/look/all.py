import sys
from PIL import Image,ImageDraw
v=(sys.argv[2] if len(sys.argv)>2 else 'front,rear,below').split(','); a,b=map(int,sys.argv[1].split('-'))
W,H=640,360; im=Image.new('RGB',(W*len(v),H*(b-a))); d=ImageDraw.Draw(im)
for i in range(a,b):
    for j,c in enumerate(v):
        p=Image.open(f'.smoke/all-{i}-{c}.png').convert('RGB'); w,h=p.size
        im.paste(p.crop((int(w*.06),int(h*.1),int(w*.94),int(h*.98))).resize((W,H)),(j*W,(i-a)*H))
    d.text((5,(i-a)*H+5),str(i),fill='yellow')
im.save(f'.smoke/all{a}.jpg',quality=88)
