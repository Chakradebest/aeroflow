import json,urllib.request,urllib.parse,time,re
UA={'User-Agent':'reference-photo-lookup/1.0'}
def get(u,n=4):
    for i in range(n):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read()
        except Exception as e:
            print('  wait',str(e)[:60]); time.sleep(20*(i+1))
for k,q in {'w1KL':'KLM Boeing 737-800 landing','w2KL':'KLM Airbus A321neo','w3DL':'Delta Boeing 737-900ER','w4AA':'American Airlines Boeing 737 MAX 8','w5BY':'TUI Boeing 737 MAX 8','w6LH':'Lufthansa Airbus A320neo','w7AF':'Air France Airbus A220-300','w8AI':'Air India A321neo new livery','w9EK':'Emirates Airbus A350-900'}.items():
    d={}
    for go in range(8):
      if 'query' in d: break
      time.sleep(8*go); d=json.loads(get('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(dict(format='json',action='query',generator='search',gsrsearch=q,gsrnamespace=6,gsrlimit=20,prop='imageinfo',iiprop='url|size|extmetadata',iiurlwidth=1100))) or b'{}')
    p=sorted(d.get('query',{}).get('pages',{}).values(),key=lambda x:x['index']); print(k,len(p)); n=0; time.sleep(5)
    for x in p:
        i=x['imageinfo'][0]
        if n>=1 or not i['url'].split('?')[0].lower().endswith(('jpg','jpeg','png')) or i['width']<i['height']*1.15: continue
        b=get(i.get('thumburl',i['url']))
        if b: open(f'.aircraft-source/photos/{k}-{n}.jpg','wb').write(b); print(k,n,x['title'][5:90],i['extmetadata'].get('LicenseShortName',{}).get('value')); n+=1
        time.sleep(6)
