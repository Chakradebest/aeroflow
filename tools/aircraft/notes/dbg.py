import sys; sys.path.insert(0,'tools/aircraft'); sys.argv=['x','--']
import numpy as np, build
from look import assemble,studio
studio(); o=assemble('A350-900'); c,u,n,k,s,p=build.gather(o); b=c[k==0]; at,mid,half,wide,line=build.profile(b)
for i in range(0,len(at),12): print('X',round(at[-1]-at[i],1),mid[i].round(2),half[i].round(2),wide[i].round(2))
sp=b.mean(1); m=np.abs(sp[:,0]-(at[-1]-32))<6; print('X',m.sum(),np.histogram(np.hypot(np.abs(sp[m,1])/3.0,(sp[m,2]-1.54)/3.05),bins=8))
