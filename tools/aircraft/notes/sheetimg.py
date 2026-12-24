from PIL import Image,ImageDraw
import sys
import glob
F=[g for a in sys.argv[2:] for g in (sorted(glob.glob(a)) or [print('MISSING',a)] if '*' in a else [a]) if g]; cols=int(sys.argv[1]); w=1980//cols
o=Image.new('RGB',(cols*w,-(-len(F)//cols)*(w+14)),'#446')
for i,f in enumerate(F):
    im=Image.open(f).convert('RGBA'); bg=Image.new('RGBA',im.size,'#cfd6e0'); bg.alpha_composite(im); im=bg.convert('RGB'); im.thumbnail((w-4,w-4)); x,y=(i%cols)*w,(i//cols)*(w+14); o.paste(im,(x,y+14)); ImageDraw.Draw(o).text((x+4,y+1),f.replace('\\','/').replace('flightgear/','')[-46:],fill='white')
o.save('look/sheet.png'); print(o.size)
