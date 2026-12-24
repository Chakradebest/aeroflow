import json,sys
s=json.load(open('tools/aircraft/sources.json'))
only=sys.argv[1:]
for n,t in s['types'].items():
    if only and n not in only: continue
    print(n.replace(' ','_')+'='+'+'.join('.aircraft-source/flightgear/'+s['projects'][p['project']]['repo'].replace('/','_')+'/'+p['file'] for p in t['parts'][:1]))
