from PIL import Image,ImageDraw
import glob,os,sys
v=sys.argv[1]; cols=int(sys.argv[2]); only=sys.argv[3:]
f=sorted(glob.glob(f'.aircraft-source/look/*-{v}.png'))
if only: f=[x for x in f if os.path.basename(x)[:-len(v)-5] in only]
w=1980//cols; h=int(w*520/900)
o=Image.new('RGB',(cols*w,(len(f)+cols-1)//cols*h))
for i,n in enumerate(f):
    im=Image.open(n).convert('RGB').resize((w,h),Image.LANCZOS); ImageDraw.Draw(im).text((6,4),os.path.basename(n)[:-len(v)-5],fill='black'); o.paste(im,((i%cols)*w,(i//cols)*h))
o.save('.aircraft-source/look/sheet.png'); print(o.size,len(f))
