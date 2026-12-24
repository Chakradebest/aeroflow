from PIL import Image
import os,sys
k=sys.argv[1:]; o=Image.new('RGB',(1980,400*len(k)))
for i,n in enumerate(k):
    for j,v in enumerate(('captain','middle','up')):
        f=f'.aircraft-source/look/deck-{n}-{v}.png'
        if os.path.exists(f): o.paste(Image.open(f).convert('RGB').resize((660,400)),(j*660,i*400))
o.save('.aircraft-source/look/decks.png')
