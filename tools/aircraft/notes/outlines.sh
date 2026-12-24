B="/c/Program Files/Blender Foundation/Blender 5.0/blender.exe"
"$B" -b --factory-startup -P tools/aircraft/outline.py -- .aircraft-source/outline "$@" 2>&1 | grep -E "Error|, line"
