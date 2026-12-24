@echo off
setlocal
title Estudio Felps
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links"

if not exist "package.json" (
  echo Extraia o ZIP inteiro antes de abrir: botao direito no arquivo, "Extrair tudo".
  goto fim
)

where node >nul 2>nul
if errorlevel 1 goto semnode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)"
if errorlevel 1 goto semnode

where ffmpeg >nul 2>nul
if errorlevel 1 goto semffmpeg

if exist "node_modules\vite\package.json" goto abrir
echo Preparando o Estudio Felps pela primeira vez. Pode levar alguns minutos...
call npm ci --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo A preparacao falhou. Copie as mensagens acima e envie para o Claude.
  goto fim
)

:abrir
echo Abrindo o Estudio Felps. Deixe esta janela aberta enquanto usa.
node server\index.ts --abrir
echo.
echo O Estudio Felps foi encerrado.
goto fim

:semnode
echo Falta o Node.js 22.18 ou mais novo.
choice /c SN /m "Instalar agora pelo instalador da Microsoft (winget)"
if errorlevel 2 (
  echo Baixe em https://nodejs.org e abra este arquivo de novo.
  goto fim
)
winget install --id OpenJS.NodeJS.LTS -e
goto reabrir

:semffmpeg
echo Falta o FFmpeg, usado para importar e exportar videos.
choice /c SN /m "Instalar agora pelo instalador da Microsoft (winget)"
if errorlevel 2 (
  echo Instale o FFmpeg e abra este arquivo de novo.
  goto fim
)
winget install --id Gyan.FFmpeg -e

:reabrir
echo.
echo Se a instalacao terminou bem, feche esta janela e abra o arquivo de novo.

:fim
echo.
pause
