@echo off
title Passeio em Dobro - Prospeccao
cd /d "%~dp0"

echo.
echo   ============================================
echo    Passeio em Dobro - Prospeccao de Clientes
echo   ============================================
echo.
echo   Iniciando o sistema...
echo   O navegador vai abrir sozinho em instantes.
echo.
echo   IMPORTANTE: deixe esta janela aberta enquanto
echo   estiver usando o sistema. Para desligar, basta
echo   fechar esta janela.
echo.

rem Abre o navegador 2 segundos depois (tempo do servidor subir)
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"

node server.js
