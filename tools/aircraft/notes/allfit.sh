T="A318-100 A319-100 A320-200 A321-200 A220-100 A220-300 A330-200 A330-300 A330-900 A340-300 A350-900 A350-1000 A380-800 717-200 737-700 737-800 737-900 737_MAX_8 737_MAX_9 747-400 747-8I 757-200 757-300 767-300ER 767-400ER 777-200ER 777-200LR 777-300ER 787-8 787-9 787-10"
PY=.aircraft-source/venv/Scripts/python
bash .aircraft-source/outlines.sh $T
$PY tools/aircraft/fit.py > .aircraft-source/look/fit.txt 2>&1
bash .aircraft-source/outlines.sh $T
$PY tools/aircraft/compare.py > .aircraft-source/look/compare.txt 2>&1
echo finished
