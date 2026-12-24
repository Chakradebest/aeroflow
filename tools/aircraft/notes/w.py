import re,sys
def objs(f):
    stack=[];out=[]
    L=open(f,encoding='latin1').read().split('\n');i=0;offs=[(0,0,0)];kids=[1e9]
    name='';loc=(0,0,0)
    while i<len(L):
        l=L[i]
        if l.startswith('OBJECT'): name='';loc=(0,0,0)
        elif l.startswith('name'): name=l[6:-1]
        elif l.startswith('loc'): loc=tuple(map(float,l.split()[1:4]))
        elif l.startswith('numvert'):
            n=int(l.split()[1]); v=[tuple(map(float,x.split()[:3])) for x in L[i+1:i+1+n]]; i+=n
            if re.search('gear|wheel|tire|tyre|gomm|ruot|carrel|leg|strut|mlg|nlg',name,re.I) and v:
                c=[[p[k]+loc[k]+sum(o[k] for o in offs) for p in v] for k in range(3)]
                print(name,[ (round(min(q),2),round(max(q),2)) for q in c])
        i+=1
for f in sys.argv[1:]: print(f); objs(f)
