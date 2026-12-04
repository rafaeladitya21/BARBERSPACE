@echo off
rem Barber Spes: perbarui foto slide halaman login dari folder "assets\foto barber"
echo Menyiapkan foto slide halaman login...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\foto-login.ps1"
echo.
pause
