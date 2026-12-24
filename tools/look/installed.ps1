for ($i = 0; $i -lt 60 -and (Get-Process '*AeroFlow*setup*' -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
"PROGRAM"
Get-ChildItem "$env:LOCALAPPDATA\AeroFlow" -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Length)  $($_.FullName)" }
"SHORTCUTS"
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\AeroFlow.lnk", "$env:USERPROFILE\Desktop\AeroFlow.lnk" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
"INSTALLED APPS LIST"
Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* -ErrorAction SilentlyContinue | Where-Object DisplayName -like '*AeroFlow*' | ForEach-Object { "$($_.DisplayName) $($_.DisplayVersion)" }
"START APPS"
Get-StartApps | Where-Object Name -like '*AeroFlow*' | ForEach-Object { "$($_.Name) -> $($_.AppID)" }
"RUNNING"
Get-Process aeroflow -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.Path) window: $($_.MainWindowTitle)" }
Get-Content "$env:LOCALAPPDATA\app.aeroflow.desktop\logs\AeroFlow.log" -Tail 12 -ErrorAction SilentlyContinue
"CHECK DONE"
