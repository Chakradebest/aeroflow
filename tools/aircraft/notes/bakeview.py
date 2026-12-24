import numpy as np,sys
from PIL import Image
for n in sys.argv[1:]:
    for l in('hull','parts'):
        d=np.load(f'.aircraft-source/baked/{n}-{l}.npz'); c=d['color'][...,:3]*(d['shade'][...,None]/255.); c[d['kind']==255]=(255,0,255); Image.fromarray(c.astype('uint8')).save(f'.aircraft-source/look/{n}-{l}.png'); print(n,l,c.shape)
