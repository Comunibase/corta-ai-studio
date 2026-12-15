# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller (one-folder) do Motor Corta AI Studio — Windows.

Rodar na raiz de corta-motor/ (o workflow faz isso):
    pyinstaller instalador/corta-motor.spec --noconfirm

Pré-requisitos na pasta antes do build (o workflow baixa):
    bin/ffmpeg.exe, bin/ffprobe.exe, bin/LICENSE.txt  (baixar-ffmpeg.ps1)
    modelos/faster-whisper-base/{config.json,tokenizer.json,
                                 vocabulary.txt,model.bin}

Passo 53 — transcrição local: hiddenimports sozinho NÃO traz as DLLs e os
dados nativos de faster-whisper/ctranslate2/av/tokenizers/
huggingface_hub/onnxruntime (foi assim que o executável instalado ficou
com "Transcrição (Whisper): Indisponível" mesmo com o modelo embutido).
Por isso cada pacote entra com collect_all (submódulos + datas +
binários) e também a pasta irmã "<pacote>.libs" que
os wheels modernos (ex.: av.libs, com as DLLs do FFmpeg do PyAV) colocam
ao lado do pacote em site-packages — sem ela o import de
av/faster_whisper quebra no executável congelado.
"""
import importlib.util
from pathlib import Path

from PyInstaller.utils.hooks import (
    collect_all,

    collect_submodules,
)

RAIZ = Path(SPECPATH).parent

# Falhar cedo e com mensagem clara se o workflow não baixou os
# pré-requisitos (antes, um modelo/ffmpeg ausente só aparecia no PC do
# usuário, como "Indisponível").
_obrigatorios = [
    RAIZ / "bin" / "ffmpeg.exe",
    RAIZ / "bin" / "ffprobe.exe",
    RAIZ / "modelos" / "faster-whisper-base" / "config.json",
    RAIZ / "modelos" / "faster-whisper-base" / "tokenizer.json",
    RAIZ / "modelos" / "faster-whisper-base" / "vocabulary.txt",
    RAIZ / "modelos" / "faster-whisper-base" / "model.bin",
]
_faltando = [
    str(p) for p in _obrigatorios
    if not p.is_file() or p.stat().st_size == 0
]
if _faltando:
    raise SystemExit(
        "corta-motor.spec: pré-requisitos ausentes/vazios antes do build: "
        + ", ".join(_faltando)
    )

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

hiddenimports = ["motor"]


def _incluir_libs_irmas(pacote):
    """Inclui a pasta "<pacote>.libs" (DLLs do wheel) ao lado do pacote."""
    spec = importlib.util.find_spec(pacote)
    if spec is None or not spec.submodule_search_locations:
        return
    pasta_pacote = Path(list(spec.submodule_search_locations)[0])
    pasta_libs = pasta_pacote.parent / (pacote + ".libs")
    if pasta_libs.is_dir():
        for arquivo in sorted(pasta_libs.iterdir()):
            if arquivo.is_file():
                binarios.append((str(arquivo), pacote + ".libs"))


# Pacotes da transcrição local: submódulos, dados (ex.: o
# silero_vad.onnx do faster_whisper) e binários nativos
# (ctranslate2.dll, onnxruntime.dll, tokenizers*.pyd, extensões do
# av...) precisam ir inteiros no pacote.
for _pacote in (
    "faster_whisper",
    "ctranslate2",
    "av",
    "tokenizers",
    "huggingface_hub",
    "onnxruntime",
    # numpy: as extensões C dele são a base de av/faster_whisper; sem
    # collect_all o import quebrava no congelado (execução #10).
    "numpy",
    # Passo 55: baixar vídeo de link (extratores são dinâmicos).
    "yt_dlp",
):
    _datas, _binarios, _hidden = collect_all(_pacote)
    datas += _datas
    binarios += _binarios
    # Sem collect_dynamic_libs: ele duplicava as extensões (.pyd) fora
    # do pacote e o import quebrava com "cannot load module more than
    # once per process" (provado no selftest da execução #8).
    hiddenimports += _hidden
    hiddenimports += collect_submodules(_pacote)
    _incluir_libs_irmas(_pacote)

# O faster_whisper usa numpy na decodificação de áudio; o hook do numpy
# já coleta o pacote, mas garantimos a pasta de DLLs irmã quando existe.
# (numpy já entra no collect_all acima, com numpy.libs)
pass  # idem: pasta irmã já incluída no laço

# Sem duplicatas, mantendo a ordem.
hiddenimports = list(dict.fromkeys(hiddenimports))


def _sem_duplicatas(itens):
    """Remove (destino, arquivo) repetidos, mantendo a primeira cópia."""
    posicoes = {}
    unicos = []
    for origem, destino in itens:
        nome = Path(origem).name.lower()
        # Extensão .pyd duplicada (raiz + dentro do pacote) quebra o
        # import com "cannot load module more than once per process":
        # uma cópia só, preferindo a que fica dentro do pacote.
        chave = (destino.replace(chr(92), "/").lower(), nome)
        if chave in posicoes:
            anterior = unicos[posicoes[chave]][1]
            if anterior in ("", ".") and destino not in ("", "."):
                unicos[posicoes[chave]] = (origem, destino)
            continue
        posicoes[chave] = len(unicos)
        unicos.append((origem, destino))
    return unicos


binarios = _sem_duplicatas(binarios)
datas = _sem_duplicatas(datas)
# .pyd/.dll já entram como binários; nos datas virariam segunda cópia.
datas = [
    item for item in datas
    if not item[0].lower().endswith((".pyd", ".dll"))
]

a = Analysis(
    [str(RAIZ / "instalador" / "app_motor.py")],
    pathex=[str(RAIZ)],
    binaries=binarios,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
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
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(RAIZ / "instalador" / "corta-motor.ico"),
    version=str(RAIZ / "instalador" / "versao.txt"),
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="CortaMotor",
)
