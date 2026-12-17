@echo off
chcp 65001 >nul
title Motor Corta AI Studio (teste)
rem Este .bat mora em instalador\, mas tudo (motor.py, .venv, bin, modelos)
rem mora na pasta de cima. Sem subir um nivel, nenhum caminho abaixo existe.
cd /d "%~dp0.."
echo ============================================
echo  Motor Corta AI Studio - pacote de teste
echo ============================================
python --version >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Instale o Python 3.12 em python.org
  echo marcando "Add python.exe to PATH" e rode de novo.
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  echo Criando ambiente e instalando a transcricao local...
  python -m venv .venv
  if errorlevel 1 goto :erro
  .venv\Scripts\python -m pip install --upgrade pip
  if errorlevel 1 goto :erro
  .venv\Scripts\python -m pip install -r requirements-transcricao.txt
  if errorlevel 1 goto :erro
)
if not exist "bin\ffmpeg.exe" (
  echo Baixando o FFmpeg...
  powershell -ExecutionPolicy Bypass -File instalador\baixar-ffmpeg.ps1
  if errorlevel 1 goto :erro
)
if not exist "modelos\faster-whisper-base\model.bin" (
  echo Baixando o modelo de transcricao base, 142 MB, uma vez so...
  powershell -ExecutionPolicy Bypass -File instalador\baixar-modelo.ps1
  if errorlevel 1 goto :erro
)
echo.
echo Abrindo o motor. Copie o codigo de pareamento e cole no site,
echo em Configuracoes, Motor no seu computador.
.venv\Scripts\python instalador\app_motor.py
pause
exit /b 0

:erro
echo.
echo Algo falhou na preparacao acima. Tire uma foto desta janela
echo ou copie o texto e mande para o Muse.
pause
exit /b 1
