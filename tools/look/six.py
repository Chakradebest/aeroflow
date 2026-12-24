import sys
from PIL import Image
tag, views, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
cols=int(sys.argv[4]) if len(sys.argv)>4 else 2
W,H=960,540; rows=-(-len(views)//cols)
im=Image.new('RGB',(W*cols,H*rows))
for i,v in enumerate(views):
    n=v if '-' in v else f'{tag}-{v}'
    im.paste(Image.open(f'.smoke/{n}.png').convert('RGB').resize((W,H)),((i%cols)*W,(i//cols)*H))
im.save(f'.smoke/{out}.jpg',quality=88)
