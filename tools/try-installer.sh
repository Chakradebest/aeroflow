#!/usr/bin/env bash
# Installs what was just built, the way a user would, starts it, and takes pictures. For GitHub's machines only:
# it installs AeroFlow on the computer it runs on.
set -euo pipefail
test "${CI:-}" = true || { echo "This installs AeroFlow. Run it on a build machine."; exit 1; }
mkdir -p look

ready() { # Waits until the interface has asked Rust for its data.
  for _ in $(seq 60); do
    if grep -qs "the interface is there" "$@"; then echo "The interface started."; return 0; fi
    sleep 1
  done
  echo "The interface never started."; tail -50 "$@" || true; return 1
}

case "$1" in
  windows)
    out/*-setup.exe //S
    app="$LOCALAPPDATA/AeroFlow/aeroflow.exe"
    ls -la "$LOCALAPPDATA/AeroFlow"
    "$app" > look/output.txt 2>&1 &
    ready "$LOCALAPPDATA/app.aeroflow.desktop/logs/AeroFlow.log" look/output.txt
    sleep 12
    powershell -Command "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; \$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; \$i=New-Object Drawing.Bitmap \$b.Width,\$b.Height; [Drawing.Graphics]::FromImage(\$i).CopyFromScreen(0,0,0,0,\$i.Size); \$i.Save('look/home.png')"
    tasklist | grep -i aeroflow
    taskkill //IM aeroflow.exe //F
    ;;
  macos)
    hdiutil attach out/*.dmg -mountpoint /tmp/aeroflow -nobrowse
    cp -R /tmp/aeroflow/AeroFlow.app /Applications/
    hdiutil detach /tmp/aeroflow
    codesign --verify --deep --strict --verbose=2 /Applications/AeroFlow.app
    lipo -info /Applications/AeroFlow.app/Contents/MacOS/aeroflow
    /Applications/AeroFlow.app/Contents/MacOS/aeroflow > look/output.txt 2>&1 &
    ready look/output.txt
    sleep 12
    screencapture -x look/home.png
    # Ctrl and a number open the other screens. Not every machine allows this, and then there are fewer pictures.
    for key in 2 4 7 8 10; do
      osascript -e "tell application \"System Events\" to tell process \"aeroflow\" to click button $key of group 1 of window 1" 2> /dev/null || true
    done
    pgrep -l aeroflow
    pkill aeroflow
    ;;
  linux)
    sudo dpkg -i out/*.deb || sudo apt-get install -fy
    export DISPLAY=:99
    Xvfb :99 -screen 0 1360x860x24 +extension GLX > /dev/null 2>&1 &
    sleep 2
    openbox > /dev/null 2>&1 &
    dbus-run-session -- aeroflow > look/output.txt 2>&1 &
    ready look/output.txt
    sleep 15
    import -window root look/home.png
    window=$(xdotool search --name '^AeroFlow$' | tail -1)
    xdotool windowmove "$window" 0 0 windowsize "$window" 1360 860 || true
    for screen in 2:create 4:earth 6:aircraft 7:cabin 8:sound 9:log; do
      xdotool key --clearmodifiers "ctrl+${screen%%:*}"
      sleep 9
      import -window root "look/${screen##*:}.png"
    done
    pgrep -l aeroflow
    # The AppImage has to start as well.
    pkill aeroflow; sleep 2
    chmod +x out/*.AppImage
    APPIMAGE_EXTRACT_AND_RUN=1 dbus-run-session -- out/*.AppImage > look/appimage.txt 2>&1 &
    ready look/appimage.txt
    pkill aeroflow || true
    ;;
esac
