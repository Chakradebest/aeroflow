from PIL import Image
import sys
N=sys.argv[1:]; c=min(3,len(N)); w=1980//c
ims=[Image.open(f'look/compare/{n}.png') for n in N]
for im in ims: im.thumbnail((w-5,975))
rows=-(-len(N)//c); h=max(i.size[1] for i in ims)+6
o=Image.new('RGB',(1980,rows*h),'white')
for i,im in enumerate(ims): o.paste(im,((i%c)*w,(i//c)*h))
o.save('look/sheet.png')
