import json,urllib.request,urllib.parse,os
s=json.load(open('tools/aircraft/sources.json'))['projects']
W={'a320old':['Models/A321-House.png','Models/Liveries/A320-Blank.png','Models/Liveries/A320-House.png','Paintkit/a318.paintkit.xcf','Paintkit/a319.paintkit.xcf','Paintkit/a321.paintkit.xcf'],
'787':['Models/Blank.png','Models/Paintkit/787-10.xcf','Models/Paintkit/787-8.xcf','Models/Paintkit/787-9.xcf'],
'max':['src/paintkit.psd'],'ngall':['Paintkit/737-700-p-kit.xcf','Paintkit/737-800-paintkit.xcf'],'atr':['Models/Liveries/White.png'],
'a350':['Paintkit/a350xwb.xcf','Paintkit/wings.xcf'],'a220':['Models/Liveries/CS100/PaintKit.png'],'a380':['Models/Liveries/blank.png','Paintkit/A380-800.xcf'],
'a332':['Models/243_blank.png'],'a333':['Models/343_blank.png'],'a343':['Models/House.png','Paintkit/A340-313X-paintkit.xcf'],'744':['Models/Liveries/BLANK.png'],
'748':['Models/Paintkit/747-8i_paintkit.xcf','Models/Paintkit/turbofan_pk.xcf','Models/Liveries/748I/VRG_turbofan_white.png'],'757':['Models/paintkit-300-hd.xcf','Models/paintkit-hd.xcf'],'767':['Models/template.png'],
'a320':['Models/Liveries/CFM/2k/CFM56-white.png','Models/Liveries/CFM-NEO/2k/CFM-LEAP-white.png']}
for k,l in W.items():
    d='.aircraft-source/flightgear/'+s[k]['repo'].replace('/','_')
    for x in l:
        o=d+'/'+x; os.makedirs(os.path.dirname(o),exist_ok=True)
        if not os.path.exists(o):
            try: open(o,'wb').write(urllib.request.urlopen(f"https://raw.githubusercontent.com/{s[k]['repo']}/{s[k]['commit']}/{urllib.parse.quote(x)}",timeout=180).read())
            except Exception as e: print('fail',k,x,e)
