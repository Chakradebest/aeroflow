from PIL import Image,ImageDraw
ph=['KL-0','AF-1','DL-1','AI-0','SQ-0','EK-0','w4AA-0','LH-2','XC-0','XC-1','OR-0','6E-1','BY-1']
for part,(a,b) in enumerate(((0,7),(7,13))):
    im=Image.new('RGB',(1920,(b-a)*400)); d=ImageDraw.Draw(im)
    for r,i in enumerate(range(a,b)):
        p=Image.open(f'.aircraft-source/photos/{ph[i]}.jpg').convert('RGB'); p.thumbnail((640,400)); im.paste(p,(0,r*400))
        for j,c in enumerate(('front','side')):
            q=Image.open(f'.smoke/liv-{i}-{c}.png').convert('RGB'); w,h=q.size
            im.paste(q.crop((int(w*.08),int(h*.12),int(w*.92),int(h*.82))).resize((640,300)),(640+j*640,r*400+20))
    im.save(f'.smoke/liv{part}.jpg',quality=92)
