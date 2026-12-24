"/c/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup -P .aircraft-source/show3d.py -- "$@" 2>&1 | grep -E "Error|line [0-9]" | grep -vE "HIPEW|Deprec"
