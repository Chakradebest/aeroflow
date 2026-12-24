PY=.aircraft-source/venv/Scripts/python
python - <<'P'
import json
f=json.load(open('tools/aircraft/fits.json')); json.dump(f,open('.aircraft-source/fits-before.json','w'))
for n in ('777-200ER','777-200LR','777-300ER','787-8','787-9','787-10','A220-300'): f.pop(n,None)
json.dump(f,open('tools/aircraft/fits.json','w'),indent=1)
P
T="777-200ER 777-200LR 777-300ER 787-8 787-9 787-10 A220-300"
bash .aircraft-source/outlines.sh $T; $PY tools/aircraft/fit.py $T
python - <<'P'
import json
f=json.load(open('tools/aircraft/fits.json')); f['777-200ER'].pop('wing',None); json.dump(f,open('tools/aircraft/fits.json','w'),indent=1)
P
bash .aircraft-source/build.sh $(cat .aircraft-source/types.txt) > .aircraft-source/look/buildall.txt 2>&1
$PY tools/aircraft/paint.py > .aircraft-source/look/paintall.txt 2>&1
"/c/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup -P tools/aircraft/icons.py 2>&1 | grep -E "ICON|Error:" | wc -l
bash .aircraft-source/outlines.sh $(cat .aircraft-source/types.txt); $PY tools/aircraft/compare.py > .aircraft-source/look/compare.txt 2>&1
echo ALLDONE; grep -c BUILT .aircraft-source/look/buildall.txt; tail -1 .aircraft-source/look/paintall.txt
