@echo off
title Gujarat - local server
cd /d "%~dp0"
set PORT=8090

echo.
echo  Gujarat - One Day   (Ahmedabad and the other cities)
echo  ------------------------------------------------------------
echo  Serving this folder at  http://localhost:%PORT%/
echo  Keep this window open while you play. Close it to stop.
echo.
echo  On the title screen, pick a city from the row under the name.
echo  In the game: walk into the ring of light at a railway station or a
echo  GSRTC bus stand and press E to travel to another city.
echo  If the row of cities is missing, press Ctrl+Shift+R.
echo  ------------------------------------------------------------
echo.

rem The game must be served over http. Opened straight from disk (file://)
rem the browser refuses to load the map data, and the city never appears.

rem open the browser a few seconds from now, once the server is listening
start "" /min cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:%PORT%/"

where node >nul 2>nul
if %errorlevel%==0 (
  rem -c-1 turns caching off, so a fresh pull is never hidden behind an old copy
  rem npx is a .cmd script: without CALL the window would close on any error before you could read it
  call npx --yes http-server -p %PORT% -c-1 .
  goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
  py -m http.server %PORT%
  goto :end
)

python --version >nul 2>nul
if %errorlevel%==0 (
  python -m http.server %PORT%
  goto :end
)

echo.
echo  Could not find Node.js or Python on this computer.
echo  Install Node.js LTS from https://nodejs.org and double-click this file again,
echo  or open this folder in VS Code and use "Open with Live Server".
echo.

:end
pause
