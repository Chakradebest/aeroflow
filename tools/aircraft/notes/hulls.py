from PIL import Image
import sys
o=Image.new('RGB',(1980,6000),'white'); y=0
for n in sys.argv[1:]:
    a=Image.open(f'.aircraft-source/look/{n}-hull.png').transpose(1); a=a.resize((1980,int(a.height*1980/a.width))); o.paste(a,(0,y)); y+=a.height+6
o.crop((0,0,1980,y)).save('.aircraft-source/look/sheet.png')
