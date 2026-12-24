import sys,glob,re
from PIL import Image
tag=sys.argv[1]; ids=sorted({int(re.search(r'-(\d+)-a',f).group(1)) for f in glob.glob(f'.smoke/{tag}-*-a.png')}); per=int(sys.argv[2]) if len(sys.argv)>2 else 12
for s in range(0,len(ids),per):
    part=ids[s:s+per]; W,H=600,372; rows=(len(part)+1)//2
    im=Image.new('RGB',(W*4,H*rows))
    for k,i in enumerate(part):
        for j,c in enumerate('ab'): im.paste(Image.open(f'.smoke/{tag}-{i}-{c}.png').convert('RGB').crop((120,60,1080,655)).resize((W,H)),((k%2*2+j)*W,(k//2)*H))
    im.save(f'.smoke/{tag}-sheet{s//per}.jpg',quality=88)
