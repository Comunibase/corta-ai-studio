# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller (one-folder) do Motor Corta AI Studio — Windows.

Rodar na raiz de corta-motor/ (o workflow faz isso):
    pyinstaller instalador/corta-motor.spec --noconfirm

Pré-requisitos na pasta antes do build (o workflow baixa):
    bin/ffmpeg.exe, bin/ffprobe.exe, bin/LICENSE.txt  (baixar-ffmpeg.ps1)
    modelos/faster-whisper-base/{config.json,tokenizer.json,
                                 vocabulary.txt,model.bin}
"""
from pathlib import Path

RAIZ = Path(SPECPATH).parent

datas = [
    (str(RAIZ / "modelos" / "faster-whisper-base"),
     "modelos/faster-whisper-base"),
    (str(RAIZ / "instalador" / "corta-motor.ico"), "."),
]
binarios = [
    (str(RAIZ / "bin" / "ffmpeg.exe"), "bin"),
    (str(RAIZ / "bin" / "ffprobe.exe"), "bin"),
]
licenca_ffmpeg = RAIZ / "bin" / "LICENSE.txt"
if licenca_ffmpeg.is_file():
    datas.append((str(licenca_ffmpeg), "bin"))

a = Analysis(
    [str(RAIZ / "instalador" / "app_motor.py")],
    pathex=[str(RAIZ)],
    binaries=binarios,
    datas=datas,
    hiddenimports=[
        "motor",
        "faster_whisper",
        "ctranslate2",
        "av",
        "tokenizers",
        "huggingface_hub",
        "onnxruntime",
    ],
    hookspath=[],
    runtime_hooks=[],
    excludes=["torch", "whisper", "matplotlib", "tkinter.test"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="CortaMotor",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,  # UPX aumenta falso positivo de antivírus; não usar
    console=False,  # janela; --console continua disponível
    icon=str(RAIZ / "instalador" / "corta-motor.ico"),
    version=str(RAIZ / "instalador" / "versao.txt"),
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="CortaMotor",
)
