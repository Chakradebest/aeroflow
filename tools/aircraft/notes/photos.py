import json,urllib.request,urllib.parse,time,sys
UA={'User-Agent':'reference-photo-lookup/1.0'}
def api(**k):
    time.sleep(6)
    k.update(format='json'); return json.load(urllib.request.urlopen(urllib.request.Request('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(k),headers=UA),timeout=30))
Q={'KL':'KLM Boeing 787-9 PH-BHA','AF':'Air France Airbus A350-900 landing','DL':'Delta Air Lines Airbus A350-900 landing','AI':'Air India Airbus A350-900 VT-JRA','SQ':'Singapore Airlines A350 aircraft','EK':'Emirates Boeing 777-300ER 2023 livery','AA':'American Airlines Boeing 787-9 landing','XC':'Corendon Airlines Boeing 737','CD':'Corendon Dutch Airlines','OR':'TUI fly Netherlands Boeing 787','BY':'TUI Airways Boeing 787-9 G-TUIM','6E':'IndiGo Airbus A321neo','LH':'Lufthansa Boeing 747-8 new livery'}
only=sys.argv[1:]
for k,q in Q.items():
    if only and k not in only: continue
    d=api(action='query',generator='search',gsrsearch=q+' filetype:bitmap',gsrnamespace=6,gsrlimit=15,prop='imageinfo',iiprop='url|size|extmetadata',iiurlwidth=1100)
    p=sorted(d.get('query',{}).get('pages',{}).values(),key=lambda x:x['index'])
    n=0
    for x in p:
        i=x['imageinfo'][0]
        if i['width']<1200 or i['width']<i['height']*1.2 or n>=2: continue
        try: open(f'.aircraft-source/photos/{k}-{n}.jpg','wb').write(urllib.request.urlopen(urllib.request.Request(i['thumburl'],headers=UA),timeout=60).read())
        except Exception as e: print('fail',e); time.sleep(3); continue
        print(k,n,x['title'][5:90]); n+=1; time.sleep(4)
