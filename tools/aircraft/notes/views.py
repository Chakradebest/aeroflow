import sys; sys.path.insert(0,'tools/aircraft')
import numpy as np
from scipy.ndimage import label,binary_dilation
from compare import *
for n in sys.argv[1:]:
    f,u=DRAWINGS[n]; raw=np.load(SOURCE/'drawings'/'flat'/f'{f}.npy')*(u or 1)
    low=raw.reshape(-1,2).min(0)-1; px=4; size=tuple(np.ceil((raw.reshape(-1,2).max(0)+1-low)*px).astype(int)); ink=draw(raw,low,size,px)
    lab,k=label(binary_dilation(ink,iterations=2)); mid=(raw[:,:2]+raw[:,2:])/2; c=((mid-low)*px).astype(int); own=lab[np.clip(size[1]-1-c[:,1],0,size[1]-1),np.clip(c[:,0],0,size[0]-1)]
    print('==',n)
    for i in range(1,k+1):
        L=raw[own==i]
        if len(L)<15: continue
        p=L.reshape(-1,2); a,b=p.min(0),p.max(0); w,h=b-a
        if w<12 or h<4: continue
        s=''
        if min(w,h)>24: # from above
            ax=0 if abs(p[p[:,1]>b[1]-.4][:,0].mean()-(a[0]+b[0])/2)>1 or True else 1
            for along,span in ((0,1),(1,0)):
                m=(a[span]+b[span])/2; far=p[abs(p[:,span]-m)>(b[span]-a[span])/2-0.6]
                s+=f" [flight axis {along}: tips at {far[:,along].min()-a[along]:.2f}..{far[:,along].max()-a[along]:.2f} of {b[along]-a[along]:.2f}]"
        print(f"  part {i}: {w:.2f} x {h:.2f} at {a.round(1)} lines {len(L)}{s}")
