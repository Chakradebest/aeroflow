import numpy as np,sys
from PIL import Image,ImageDraw
N=sys.argv[2:]; H=118; o=Image.new('RGB',(1980,H*len(N)),'white'); dr=ImageDraw.Draw(o)
for r,n in enumerate(N):
    d=np.load(f'.aircraft-source/baked/{n}-hull.npz'); at=d['axis'][0]; rz=d['about'][2]; az=d['about'][1]
    h=d['kind'].shape[0]//2; P=d['place'][:h]; C=d['color'][:h,:,:3].mean(-1)*(0.5+0.5*d['shade'][:h]/255.); k=d['kind'][:h]; C[k==255]=150; C[k==6]=0
    s=at[-1]-P[...,0]; t=(P[...,2]-az)/rz; L=at[-1]-at[0]; m=(k!=255)
    X=(s/L*1960+10); lo,hi=-0.75,0.98; Y=(hi-t)/(hi-lo)*(H-22)
    im=np.full((H-20,1980),255.); ok=m&(t>lo)&(t<hi); xi=np.clip(X[ok].astype(int),0,1979); yi=np.clip(Y[ok].astype(int),0,H-21)
    np.minimum.at(im,(yi,xi),C[ok]); o.paste(Image.fromarray(im.astype('uint8')).convert('RGB'),(0,r*H))
    for q in range(0,int(L)+1):
        x=10+q/L*1960; dr.line((x,r*H+H-20,x,r*H+H-(8 if q%5==0 else 15)),fill='red')
        if q%5==0: dr.text((x+2,r*H+H-13),str(q),fill='red')
    dr.text((900,r*H+2),n+f' {L:.1f} m',fill='blue')
o.save(sys.argv[1])
