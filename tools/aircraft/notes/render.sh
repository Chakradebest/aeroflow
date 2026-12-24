B="/c/Program Files/Blender Foundation/Blender 5.0/blender.exe"; v=$1; shift
"$B" -b --factory-startup -P tools/aircraft/look.py -- .aircraft-source/look $v "$@" 2>&1 | grep -E "^SIZE|^FAILED|Error|line [0-9]"
