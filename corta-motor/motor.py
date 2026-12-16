#!/usr/bin/env python3
"""Motor local do Corta AI Studio (protótipo v1).

Servidor HTTP só em 127.0.0.1, só biblioteca padrão do Python.
O site detecta o motor, pareia com um token e delega o trabalho pesado:
transcrição local (Whisper, se instalado) e exportação via FFmpeg.

Segurança:
- Escuta apenas em 127.0.0.1.
- Toda rota exige o token de pareamento (cabeçalho X-Corta-Token),
  exceto GET /saude sem detalhes sensíveis? Não: /saude também exige
  token, para nenhum site qualquer sondar o motor. A detecção pelo site
  usa o token que o usuário cola uma vez (pareamento).
- CORS restrito às origens conhecidas do Corta (preview e localhost).
- Caminhos validados (absolutos, sem "..", extensão permitida).
- FFmpeg chamado com lista de argumentos (sem shell, sem injeção).
"""
from __future__ import annotations

import hmac
import ipaddress
import json
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import unicodedata
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

VERSAO = "0.2.3"
PORTA_PADRAO = 5189
HOST = "127.0.0.1"

ORIGENS_PERMITIDAS = {
    "https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
# Preview/publicação do Lovable e desenvolvimento local (qualquer porta).
PADRAO_ORIGEM_PERMITIDA = re.compile(
    r"^(https://[a-z0-9-]+\.lovable\.app|http://(localhost|127\.0\.0\.1)(:\d+)?)$"
)
# O site aceita vídeos de até 600 MB; margem para os demais campos.
LIMITE_UPLOAD = int(os.environ.get("CORTA_MOTOR_MAX_UPLOAD_MB", "650")) * 1024 * 1024
LIMITE_LINK_SEGUNDOS = 30 * 60
LIMITE_LINK_BYTES = 600 * 1024 * 1024
TIMEOUT_LINK_INFO_SEGUNDOS = 90
TIMEOUT_LINK_DOWNLOAD_SEGUNDOS = 15 * 60
LIMITE_CAMPO = 2 * 1024 * 1024

EXTENSOES_VIDEO = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"}
EXTENSOES_AUDIO = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"}
FORMATOS = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
    "1:1": (1080, 1080),
}

BASE = Path(__file__).resolve().parent
# Congelado (PyInstaller one-folder): recursos ficam em _internal/
# (sys._MEIPASS) e dados graváveis NÃO podem ficar na pasta do programa
# (Program Files é somente leitura) — vão para %LOCALAPPDATA%\CortaMotor.
CONGELADO = bool(getattr(sys, "frozen", False))
RECURSOS = Path(getattr(sys, "_MEIPASS", BASE))
if CONGELADO:
    _local_appdata = os.environ.get("LOCALAPPDATA")
    PASTA_DADOS = (Path(_local_appdata) / "CortaMotor" if _local_appdata
                   else Path.home() / ".corta-motor")
else:
    PASTA_DADOS = BASE
PASTA_SAIDA = PASTA_DADOS / "saida"
# Modelo embutido: ao lado do código (dev) ou dentro do pacote (congelado).
PASTA_MODELOS = (BASE / "modelos" if (BASE / "modelos").is_dir()
                 else RECURSOS / "modelos")
ARQUIVO_TOKEN = PASTA_DADOS / ".token"
_MODELO_CACHE: dict = {}

# Passo 67: progresso real da transcricao, por segmento.
_PROGRESSOS_TRANSCRICAO: dict[str, dict] = {}
_TRANSCRICAO_LOCK = threading.Lock()
def _threads_cpu_whisper() -> int:
    bruto = os.environ.get("CORTA_MOTOR_THREADS", "").strip()
    if bruto.isdigit() and int(bruto) > 0:
        return min(16, int(bruto))
    return min(8, os.cpu_count() or 4)
def _registrar_progresso_transcricao(progresso_id, percentual, etapa="transcrevendo", posicao=None, duracao=None):
    pid = str(progresso_id or "").strip()
    if not pid: return
    with _PROGRESSOS_LOCK:
        _PROGRESSOS_TRANSCRICAO[pid] = {"percentual": max(0.0, min(100.0, float(percentual or 0))), "etapa": etapa, "posicao_segundos": round(float(posicao), 2) if posicao is not None else None, "duracao_segundos": round(float(duracao), 2) if duracao else None, "atualizado_em": time.time()}
def _consultar_progresso_transcricao(progresso_id):
    with _PROGRESSOS_LOCK:
        dados = _PROGRESSOS_TRANSCRICAO.get(str(progresso_id or "").strip())
    return dict(dados) if dados else {"percentual": 0.0, "etapa": "aguardando"}
# Erro real do import do faster-whisper (Passo 53): sem isto o diagnóstico
# só dizia "não instalado" e escondia a causa (ex.: DLL nativa faltando no
# executável congelado). Tipo+mensagem, truncado e sem segredos.
_WHISPER_ERRO: str | None = None
# A tentativa de import é única por processo: repetir o import de uma
# extensão que falhou no meio mascara o erro real com "cannot load module
# more than once per process" (foi o que o selftest mostrou).
_WHISPER_BACKEND: str | None = None
_WHISPER_TENTOU = False


def obter_token() -> str:
    """Token de pareamento: variável de ambiente ou arquivo local (0600)."""
    token_env = os.environ.get("CORTA_MOTOR_TOKEN", "").strip()
    if token_env:
        return token_env
    if ARQUIVO_TOKEN.exists():
        return ARQUIVO_TOKEN.read_text(encoding="utf-8").strip()
    token = secrets.token_urlsafe(24)
    PASTA_DADOS.mkdir(parents=True, exist_ok=True)
    ARQUIVO_TOKEN.write_text(token, encoding="utf-8")
    try:
        os.chmod(ARQUIVO_TOKEN, 0o600)
    except OSError:
        pass
    return token


TOKEN = obter_token()
INICIO = time.time()


def caminho_binario(nome: str) -> str | None:
    """FFmpeg embutido (pasta bin/ do pacote) tem prioridade sobre o PATH."""
    exe = nome + (".exe" if os.name == "nt" else "")
    for pasta in (RECURSOS / "bin", BASE / "bin",
                  Path(sys.executable).resolve().parent / "bin" if CONGELADO else BASE / "bin"):
        candidato = pasta / exe
        if candidato.is_file():
            return str(candidato)
    return shutil.which(nome)


def ffmpeg_ok() -> bool:
    return caminho_binario("ffmpeg") is not None and caminho_binario("ffprobe") is not None


def _resumo_erro_import(exc: Exception) -> str:
    texto = " ".join(str(exc).split())
    resumo = f"{type(exc).__name__}: {texto}" if texto else type(exc).__name__
    causa = exc.__cause__ or exc.__context__
    if causa is not None and causa is not exc:
        texto_causa = " ".join(str(causa).split())
        if texto_causa and texto_causa not in resumo:
            resumo += f" (causa: {type(causa).__name__}: {texto_causa})"
    # 2000: mensagens como a do numpy trazem a causa original no fim.
    return resumo[:2000]


def whisper_erro() -> str | None:
    """Erro real do import da transcrição, ou None se ela estiver ok."""
    if not _WHISPER_TENTOU:
        whisper_disponivel()
    if _WHISPER_BACKEND is not None:
        return None
    return _WHISPER_ERRO


def modelo_base_dir() -> Path | None:
    """Pasta do modelo base embutido, se os arquivos essenciais existirem."""
    pasta = PASTA_MODELOS / "faster-whisper-base"
    essenciais = ("config.json", "tokenizer.json", "vocabulary.txt", "model.bin")
    if all(
        (pasta / nome).is_file() and (pasta / nome).stat().st_size > 0
        for nome in essenciais
    ):
        return pasta
    return None


def whisper_disponivel() -> str | None:
    """Retorna o nome do backend Whisper disponível, ou None."""
    global _WHISPER_ERRO, _WHISPER_BACKEND, _WHISPER_TENTOU
    if _WHISPER_TENTOU:
        return _WHISPER_BACKEND
    _WHISPER_TENTOU = True
    try:
        import faster_whisper  # noqa: F401

        _WHISPER_ERRO = None
        _WHISPER_BACKEND = "faster-whisper"
        return _WHISPER_BACKEND
    except Exception as exc:  # DLL/dado nativo faltando cai aqui
        _WHISPER_ERRO = _resumo_erro_import(exc)
    try:
        import whisper  # noqa: F401

        _WHISPER_BACKEND = "openai-whisper"
        return _WHISPER_BACKEND
    except Exception:
        return None


def validar_caminho_entrada(caminho: str, extensoes: set[str]) -> Path:
    if not caminho or not isinstance(caminho, str):
        raise ValueError("Informe o caminho do arquivo.")
    p = Path(caminho)
    if not p.is_absolute():
        raise ValueError("O caminho precisa ser absoluto.")
    if ".." in p.parts:
        raise ValueError("Caminho inválido.")
    if p.suffix.lower() not in extensoes:
        raise ValueError(f"Extensão não permitida: {p.suffix or '(nenhuma)'}")
    if not p.is_file():
        raise ValueError("Arquivo não encontrado neste computador.")
    return p


def validar_nome_saida(nome: str) -> Path:
    if not nome or not isinstance(nome, str):
        raise ValueError("Informe o nome do arquivo de saída.")
    p = Path(nome)
    if p.name != nome or ".." in p.parts:
        raise ValueError("Nome de saída inválido (sem pastas).")
    if p.suffix.lower() != ".mp4":
        raise ValueError("A saída precisa terminar em .mp4")
    PASTA_SAIDA.mkdir(parents=True, exist_ok=True)
    return PASTA_SAIDA / p.name


def para_bool(valor, padrao=True) -> bool:
    if valor is None or valor == "":
        return padrao
    if isinstance(valor, bool):
        return valor
    if isinstance(valor, (int, float)):
        return bool(valor)
    return str(valor).strip().lower() in {"1", "true", "sim", "yes", "on"}


def normalizar_cues(bruto) -> list[dict]:
    """Aceita legendas/cues como lista ou JSON, chaves pt ou en."""
    if bruto is None or bruto == "":
        return []
    if isinstance(bruto, str):
        bruto = json.loads(bruto)
    if not isinstance(bruto, list):
        raise ValueError("legendas/cues precisa ser uma lista JSON.")
    cues = []
    for item in bruto:
        if not isinstance(item, dict):
            continue
        inicio = item.get("inicio", item.get("start", item.get("inicioSegundos")))
        fim = item.get("fim", item.get("end", item.get("fimSegundos")))
        texto = item.get("texto", item.get("text", ""))
        if inicio is None or fim is None or not str(texto).strip():
            continue
        cues.append({"inicio": float(inicio), "fim": float(fim),
                     "texto": str(texto).strip()})
    return cues


def normalizar_payload(payload: dict) -> dict:
    """Aliases do contrato do site (Passo 50) -> nomes internos."""
    p = dict(payload)
    if "fundoDesfocado" not in p and "fundo_desfocado" in p:
        p["fundoDesfocado"] = p["fundo_desfocado"]
    if "fundoDesfocado" in p:
        p["fundoDesfocado"] = para_bool(p["fundoDesfocado"], True)
    bruto_cues = p.get("legendas", p.get("cues"))
    if bruto_cues is not None:
        p["legendas"] = normalizar_cues(bruto_cues)
    if not para_bool(p.get("legenda_queimada", p.get("legendaQueimada", True)), True):
        p["legendas"] = []
    if not p.get("idioma") and p.get("language"):
        p["idioma"] = p["language"]
    return p


def rodar(comando: list[str], timeout: int = 3600) -> subprocess.CompletedProcess:
    return subprocess.run(
        comando, capture_output=True, text=True, timeout=timeout, check=False
    )


def srt_de_cues(cues: list[dict]) -> str:
    def fmt(seg: float) -> str:
        ms = int(round(max(0.0, seg) * 1000))
        h, ms = divmod(ms, 3_600_000)
        m, ms = divmod(ms, 60_000)
        s, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    blocos = []
    for i, cue in enumerate(cues, 1):
        texto = str(cue.get("texto", "")).strip()
        if not texto:
            continue
        blocos.append(
            f"{i}\n{fmt(float(cue['inicio']))} --> {fmt(float(cue['fim']))}\n{texto}\n"
        )
    return "\n".join(blocos)


def exportar(payload: dict, entrada_override: Path | None = None,
             saida_override: Path | None = None) -> dict:
    payload = normalizar_payload(payload)
    entrada = entrada_override or validar_caminho_entrada(
        payload.get("arquivo", ""), EXTENSOES_VIDEO)
    saida = saida_override or validar_nome_saida(payload.get("saida", "corte.mp4"))
    inicio = float(payload.get("inicio", 0))
    fim = float(payload.get("fim", 0))
    if inicio < 0 or fim <= inicio:
        raise ValueError("Informe início e fim válidos (fim maior que início).")
    formato = payload.get("formato", "9:16")
    if formato not in FORMATOS:
        raise ValueError("Formato inválido. Use 9:16, 16:9 ou 1:1.")
    largura, altura = FORMATOS[formato]
    eq = f"eq=brightness={(brilho-100)/200:.3f}:contrast={contraste/100:.3f}:saturation={saturacao/100:.3f},setpts=PTS/{velocidade:.3f}"
    fundo_desfocado = bool(payload.get("fundoDesfocado", True))
    def _num(nome, padrao, minimo, maximo):
        try: return min(maximo, max(minimo, float(payload.get(nome, padrao))))
        except (TypeError, ValueError): return padrao
    brilho = _num("brilho", 100, 50, 150); contraste = _num("contraste", 100, 50, 150); saturacao = _num("saturacao", 100, 0, 200); velocidade = _num("velocidade", 1, 0.5, 2)
    cues = payload.get("legendas") or []

    cena_layout = str(payload.get("cenaLayout") or "padrao"); _tox = _num("splitTopOffsetX", 0, -50, 50) / 100; _toy = _num("splitTopOffsetY", 0, -50, 50) / 100; _tz = _num("splitTopZoom", 1, 1, 2); _box = _num("splitBottomOffsetX", 0, -50, 50) / 100; _boy = _num("splitBottomOffsetY", 0, -50, 50) / 100; _bz = _num("splitBottomZoom", 1, 1, 2); crop_cima = f"crop=w='iw/2/{_tz:.4f}':h='ih/{_tz:.4f}':x='min(max({0.25 + _tox:.4f}*iw-iw/4/{_tz:.4f},0),iw-iw/2/{_tz:.4f})':y='min(max({0.5 + _toy:.4f}*ih-ih/2/{_tz:.4f},0),ih-ih/{_tz:.4f})'"; crop_baixo = f"crop=w='iw/2/{_bz:.4f}':h='ih/{_bz:.4f}':x='min(max({0.75 + _box:.4f}*iw-iw/4/{_bz:.4f},0),iw-iw/2/{_bz:.4f})':y='min(max({0.5 + _boy:.4f}*ih-ih/2/{_bz:.4f},0),ih-ih/{_bz:.4f})'"
    cena_titulo = str(payload.get("cenaTitulo") or "")[:80]
    if formato == "9:16" and cena_layout == "dividida":
        metade = altura // 2
        filtro = (
            f"[0:v]split=2[topo][baixo];"
            f"[topo]{crop_cima},scale={largura}:{metade}:force_original_aspect_ratio=increase,crop={largura}:{metade}[topv];"
            f"[baixo]{crop_baixo},scale={largura}:{metade}:force_original_aspect_ratio=increase,crop={largura}:{metade}[botv];"
            f"[topv][botv]vstack,drawbox=y={metade - 3}:w=iw:h=6:color=white:t=fill,{eq},setsar=1[v]"
        )
    elif formato == "9:16" and cena_layout == "gradiente":
        filtro = (
            f"gradients=s={largura}x{altura}:c0=0x7c3aed:c1=0xdb2777:c2=0xf59e0b:nb_colors=3:speed=0.01[bg];"
            f"[0:v]scale={int(largura * 0.91)}:{int(altura * 0.82)}:force_original_aspect_ratio=decrease[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2,{eq},setsar=1[v]"
        )
    elif formato == "9:16" and cena_layout == "zoom":
        filtro = (
            f"[0:v]scale={largura * 2}:{altura * 2}:force_original_aspect_ratio=increase,"
            f"crop={largura}:{altura}:'(in_w-out_w)/2+sin(t/3)*40':'(in_h-out_h)/2',"
            f"scale={largura}:{altura},{eq},setsar=1[v]"
        )
    elif formato == "9:16" and cena_layout == "titulo":
        faixa = int(altura * 0.16)
        texto = cena_titulo.replace(chr(92), " ").replace("'", " ").replace(":", " ").replace("%", " ")
        filtro = (
            f"[0:v]scale={largura}:{altura}:force_original_aspect_ratio=increase,crop={largura}:{altura},"
            f"drawbox=y=0:w=iw:h={faixa}:color=0x111827:t=fill,"
            f"drawbox=y={faixa}:w=iw:h=8:color=0xdb2777:t=fill,"
            f"drawtext=text='{texto}':fontcolor=white:fontsize=54:x=(w-text_w)/2:y=({faixa}-text_h)/2,"
            f"{eq},setsar=1[v]"
        )
    elif fundo_desfocado:

        filtro = (
            f"[0:v]split=2[bg][fg];"
            f"[bg]scale={largura}:{altura}:force_original_aspect_ratio=increase,"
            f"crop={largura}:{altura},boxblur=40:2,eq=brightness=-0.08[bgb];"
            f"[fg]scale={largura}:{altura}:force_original_aspect_ratio=decrease[fgs];"
            f"[bgb][fgs]overlay=(W-w)/2:(H-h)/2,{eq},setsar=1[v]"
        )
    else:
        filtro = (
            f"[0:v]scale={largura}:{altura}:force_original_aspect_ratio=decrease,"
            f"pad={largura}:{altura}:(ow-iw)/2:(oh-ih)/2:black,{eq},setsar=1[v]"
        )

    gancho_fundo = str(payload.get("ganchoFundo") or "nenhum")
    gancho_texto = str(payload.get("ganchoTexto") or "")[:90]
    cores_gancho = {
        "jornal": ("0xf5ecd7", "0x1f2937"),
        "faixa-vermelha": ("0xdc2626", "white"),
        "papel-rasgado": ("0xfff7ed", "0x292524"),
        "faixa-preta": ("black", "white"),
        "marca-texto": ("0xfde047", "0x1f2937"),
        "balao": ("white", "0x111827"),
        "gradiente": ("0xdb2777", "white"),
    }
    if gancho_texto and gancho_fundo in cores_gancho:
        fundo_cor, texto_cor = cores_gancho[gancho_fundo]
        texto = gancho_texto.replace(chr(92), " ").replace("'", " ")
        texto = texto.replace(":", " ").replace("%", " ")
        desenho = (
            f"drawtext=text='{texto}':fontcolor={texto_cor}:fontsize=48:"
            f"x=(w-text_w)/2:y=h*0.12:box=1:boxcolor={fundo_cor}:boxborderw=24,"
        )
        filtro = filtro.replace("setsar=1[v]", desenho + "setsar=1[v]", 1)
    arquivo_srt = None
    rotulo_video = "[v]"
    if cues:
        fd, arquivo_srt = tempfile.mkstemp(suffix=".srt", prefix="corta-")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(srt_de_cues(cues))
        # Caminho temporário gerado por nós; escapar para o filtro.
        caminho_filtro = arquivo_srt.replace("\\", "/").replace(":", "\\:")
        filtro += (
            f";[v]subtitles='{caminho_filtro}':force_style="
            f"'FontName=Arial,FontSize=18,Bold=1,PrimaryColour=&HFFFFFF,"
            f"OutlineColour=&H000000,BorderStyle=1,Outline=2,Alignment=2,"
            f"MarginV=60'[vout]"
        )
        rotulo_video = "[vout]"

    comando = [
        caminho_binario("ffmpeg") or "ffmpeg", "-y",
        "-ss", f"{inicio:.3f}",
        "-i", str(entrada),
        "-t", f"{fim - inicio:.3f}",
        "-filter_complex", filtro,
        "-map", rotulo_video,
        "-map", "0:a?", "-filter:a", f"atempo={velocidade:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart",
        str(saida),
    ]
    try:
        resultado = rodar(comando)
    finally:
        if arquivo_srt:
            try:
                os.unlink(arquivo_srt)
            except OSError:
                pass
    if resultado.returncode != 0:
        trecho = (resultado.stderr or "")[-800:]
        raise RuntimeError(f"O FFmpeg falhou ao exportar. Detalhe: {trecho}")
    return {"ok": True, "saida": str(saida), "formato": formato,
            "largura": largura, "altura": altura, "duracao": fim - inicio}


class ErroBaixarLink(ValueError):
    """Erro do download de link com status HTTP próprio e mensagem pt-BR."""

    def __init__(self, mensagem: str, status: int = 422):
        super().__init__(mensagem)
        self.status = status


def yt_dlp_versao() -> str | None:
    try:
        from yt_dlp.version import __version__

        return str(__version__)
    except Exception:
        return None


def yt_dlp_disponivel() -> bool:
    return yt_dlp_versao() is not None


def _host_publico(host: str) -> bool:
    nome = host.strip().lower().rstrip(".")
    if not nome or nome == "localhost":
        return False
    if nome.endswith((".local", ".localhost", ".internal")):
        return False
    try:
        return ipaddress.ip_address(nome).is_global
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(nome, None, proto=socket.IPPROTO_TCP)
    except OSError:
        return False
    if not infos:
        return False
    for info in infos:
        try:
            if not ipaddress.ip_address(info[4][0]).is_global:
                return False
        except ValueError:
            return False
    return True


def validar_url_publica(valor: object) -> str:
    """Aceita só link público http/https, sem credenciais nem rede local."""
    if not isinstance(valor, str) or not valor.strip():
        raise ErroBaixarLink("Cole um link de vídeo válido.", 400)
    url = valor.strip()
    if len(url) > 2048 or any(c.isspace() or ord(c) < 32 for c in url):
        raise ErroBaixarLink("Cole um link de vídeo válido.", 400)
    partes = urlparse(url)
    if partes.scheme not in ("http", "https") or not partes.hostname:
        raise ErroBaixarLink(
            "Cole um link de vídeo válido (começando com http:// ou https://).", 400
        )
    if partes.username or partes.password:
        raise ErroBaixarLink("Cole um link público, sem usuário e senha no endereço.", 400)
    try:
        porta = partes.port
    except ValueError:
        raise ErroBaixarLink("Cole um link de vídeo válido.", 400)
    if porta is not None and porta not in (80, 443):
        raise ErroBaixarLink("Cole um link público de vídeo válido.", 400)
    if not _host_publico(partes.hostname):
        raise ErroBaixarLink("Esse link não parece ser de um vídeo público.", 400)
    return url


def _comando_yt_dlp() -> list[str]:
    # No executável empacotado, o próprio app entra em modo yt-dlp
    # (ver app_motor.py); fora dele, usa o módulo instalado.
    if getattr(sys, "frozen", False):
        return [sys.executable, "--yt-dlp"]
    return [sys.executable, "-m", "yt_dlp"]


# Passo 64: progresso real do download de link. O site manda um
# progresso_id no POST /baixar-link e consulta GET /baixar-link/progresso
# enquanto espera; o motor guarda a ultima linha de progresso do yt-dlp
# (porcentagem/velocidade/ETA) para a barrinha do site.
_PROGRESSOS_DOWNLOAD: dict[str, dict] = {}
_PROGRESSOS_LOCK = threading.Lock()
_ID_PROGRESSO_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_PROGRESSO_YT_DLP_RE = re.compile(
    r"\[download\]\s+(?P<porcentagem>\d+(?:\.\d+)?)%\s+of\s+~?\s*"
    r"(?P<tamanho>[\d.]+\s*[KMGT]?i?B)"
    r"(?:\s+at\s+(?P<velocidade>[\d.]+\s*[KMGT]?i?B/s))?"
    r"(?:\s+ETA\s+(?P<eta>\d{1,2}:\d{2}(?::\d{2})?))?"
)


def _id_progresso_valido(id_progresso: object) -> str | None:
    texto = str(id_progresso or "")
    return texto if _ID_PROGRESSO_RE.match(texto) else None


def _registrar_progresso_download(id_progresso: str | None, **campos: object) -> None:
    if not id_progresso:
        return
    with _PROGRESSOS_LOCK:
        atual = _PROGRESSOS_DOWNLOAD.get(
            id_progresso,
            {
                "etapa": "consultando o link",
                "porcentagem": None,
                "velocidade": None,
                "eta": None,
                "tamanho": None,
                "concluido": False,
            },
        )
        atual.update(campos)
        _PROGRESSOS_DOWNLOAD[id_progresso] = atual
        while len(_PROGRESSOS_DOWNLOAD) > 20:
            _PROGRESSOS_DOWNLOAD.pop(next(iter(_PROGRESSOS_DOWNLOAD)))


def progresso_download(id_progresso: object) -> dict | None:
    valido = _id_progresso_valido(id_progresso)
    if not valido:
        return None
    with _PROGRESSOS_LOCK:
        atual = _PROGRESSOS_DOWNLOAD.get(valido)
        return dict(atual) if atual else None


def _interpretar_linha_yt_dlp(linha: str) -> dict | None:
    texto = linha.strip()
    achado = _PROGRESSO_YT_DLP_RE.search(texto)
    if achado:
        return {
            "etapa": "baixando o vídeo",
            "porcentagem": min(100.0, float(achado.group("porcentagem"))),
            "tamanho": achado.group("tamanho"),
            "velocidade": achado.group("velocidade"),
            "eta": achado.group("eta"),
            "concluido": False,
        }
    if texto.startswith(("[Merger]", "[ExtractAudio]", "[FixupM4a]", "[VideoConvertor]")):
        return {"etapa": "juntando áudio e vídeo", "velocidade": None, "eta": None}
    if texto.startswith("[download] Destination:"):
        return {"etapa": "baixando o vídeo"}
    return None


def _rodar_yt_dlp(
    args: list[str], timeout: int, id_progresso: str | None = None
) -> subprocess.CompletedProcess:
    if not id_progresso:
        try:
            return subprocess.run(
                [*_comando_yt_dlp(), *args],
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
        except subprocess.TimeoutExpired:
            raise ErroBaixarLink(
                "O download demorou demais e foi interrompido. Tente de novo.", 504
            )
        except OSError:
            raise ErroBaixarLink(
                "Não consegui baixar esse vídeo agora. Atualize o motor e tente de novo.", 503
            )
    try:
        processo = subprocess.Popen(
            [*_comando_yt_dlp(), *args],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            errors="replace",
        )
    except OSError:
        raise ErroBaixarLink(
            "Não consegui baixar esse vídeo agora. Atualize o motor e tente de novo.", 503
        )
    expirou = threading.Event()

    def _matar() -> None:
        expirou.set()
        processo.kill()

    temporizador = threading.Timer(timeout, _matar)
    temporizador.start()
    linhas: list[str] = []
    try:
        assert processo.stdout is not None
        for linha in processo.stdout:
            linhas.append(linha)
            progresso = _interpretar_linha_yt_dlp(linha)
            if progresso:
                _registrar_progresso_download(id_progresso, **progresso)
        processo.wait()
    finally:
        temporizador.cancel()
    if expirou.is_set():
        raise ErroBaixarLink(
            "O download demorou demais e foi interrompido. Tente de novo.", 504
        )
    return subprocess.CompletedProcess(processo.args, processo.returncode, "".join(linhas), "")


def _mensagem_erro_link(detalhe: str) -> ErroBaixarLink:
    texto = detalhe.lower()
    privado = ("private video", "video is private", "members-only")
    privado += ("sign in", "login required", "age-restricted", "confirm your age")
    if any(t in texto for t in privado):
        return ErroBaixarLink(
            "Esse vídeo não está público (privado ou com acesso restrito). "
            "Cole o link de um vídeo público."
        )
    sumiu = ("unavailable", "removed", "not available", "404", "unsupported url")
    if any(t in texto for t in sumiu):
        return ErroBaixarLink(
            "Não encontrei um vídeo nesse link. Confira o endereço e tente de novo."
        )
    if "max-filesize" in texto or "larger than" in texto:
        return ErroBaixarLink("Esse vídeo passa do limite de 600 MB.")
    return ErroBaixarLink(
        "Não consegui baixar esse vídeo. Confira se o link está público e tente de novo."
    )


def _nome_arquivo_link(titulo: object) -> str:
    texto = unicodedata.normalize("NFKD", str(titulo or ""))
    texto = texto.encode("ascii", "ignore").decode("ascii")
    nome = re.sub(r"[^0-9A-Za-z _-]+", " ", texto).strip()
    nome = re.sub(r" +", "-", nome)[:80].strip("-")
    return f"{nome or 'video-do-link'}.mp4"


def baixar_video_do_link(
    valor_url: object, pasta_tmp: Path, id_progresso: object = None
) -> tuple[Path, str]:
    id_valido = _id_progresso_valido(id_progresso)
    _registrar_progresso_download(
        id_valido,
        etapa="consultando o link",
        porcentagem=None,
        velocidade=None,
        eta=None,
        tamanho=None,
        concluido=False,
    )
    try:
        arquivo, nome = _baixar_video_do_link(valor_url, pasta_tmp, id_valido)
    except ErroBaixarLink:
        _registrar_progresso_download(
            id_valido, etapa="não deu para baixar", velocidade=None, eta=None, concluido=False
        )
        raise
    _registrar_progresso_download(
        id_valido,
        etapa="download concluído",
        porcentagem=100.0,
        velocidade=None,
        eta=None,
        concluido=True,
    )
    return arquivo, nome


def _baixar_video_do_link(
    valor_url: object, pasta_tmp: Path, id_progresso: str | None = None
) -> tuple[Path, str]:
    """Baixa o vídeo público do link para a pasta temporária e devolve o MP4."""
    url = validar_url_publica(valor_url)
    if not yt_dlp_disponivel():
        raise ErroBaixarLink("Atualize o motor no PC para baixar vídeos de link.", 503)
    base = ["--no-playlist", "--no-warnings", "--newline", "--progress", "--socket-timeout", "20", "--retries", "2"]
    info = _rodar_yt_dlp(
        [*base, "--dump-single-json", "--skip-download", "--", url],
        TIMEOUT_LINK_INFO_SEGUNDOS,
    )
    if info.returncode != 0:
        raise _mensagem_erro_link(info.stderr or info.stdout)
    try:
        dados = json.loads(info.stdout)
    except (ValueError, TypeError):
        raise ErroBaixarLink(
            "Não encontrei um vídeo nesse link. Confira o endereço e tente de novo."
        )
    if dados.get("is_live") or dados.get("live_status") == "is_live":
        raise ErroBaixarLink(
            "Live em andamento não entra por aqui. Cole o link de um vídeo já publicado."
        )
    duracao = dados.get("duration")
    if isinstance(duracao, (int, float)) and duracao > LIMITE_LINK_SEGUNDOS:
        raise ErroBaixarLink(
            "Esse vídeo passa de 30 minutos. Cole um vídeo de até 30 minutos."
        )
    destino = pasta_tmp / "video-do-link.%(ext)s"
    formato = "bv*[ext=mp4][height<=1080]+ba[ext=m4a]/b[ext=mp4][height<=1080]"
    formato += "/bv*[height<=1080]+ba/b[height<=1080]/b"
    args = [
        *base,
        "--max-filesize", str(LIMITE_LINK_BYTES),
        "--match-filter", f"duration <= {LIMITE_LINK_SEGUNDOS}",
        "-f", formato,
        "--merge-output-format", "mp4",
        "-o", str(destino),
    ]
    ffmpeg = caminho_binario("ffmpeg")
    if ffmpeg:
        args += ["--ffmpeg-location", str(Path(ffmpeg).parent)]
    args += ["--", url]
    _registrar_progresso_download(id_progresso, etapa="baixando o vídeo")
    resultado = _rodar_yt_dlp(args, TIMEOUT_LINK_DOWNLOAD_SEGUNDOS, id_progresso=id_progresso)
    if resultado.returncode != 0:
        raise _mensagem_erro_link(resultado.stderr or resultado.stdout)
    candidatos = [
        p for p in pasta_tmp.glob("video-do-link.*")
        if p.is_file() and not p.name.endswith((".part", ".ytdl"))
    ]
    if not candidatos:
        raise ErroBaixarLink(
            "Não consegui baixar esse vídeo. Confira se o link está público e tente de novo."
        )
    arquivo = max(candidatos, key=lambda p: p.stat().st_size)
    if arquivo.stat().st_size > LIMITE_LINK_BYTES:
        raise ErroBaixarLink("Esse vídeo passa do limite de 600 MB.")
    if arquivo.suffix.lower() != ".mp4":
        convertido = pasta_tmp / "video-do-link-convertido.mp4"
        comando = [ffmpeg or "ffmpeg", "-y", "-i", str(arquivo)]
        comando += ["-c", "copy", str(convertido)]
        try:
            ok = subprocess.run(
                comando, capture_output=True, timeout=300, check=False
            ).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            ok = False
        if not ffmpeg or not ok or not convertido.exists():
            raise ErroBaixarLink(
                "Baixei o vídeo, mas não consegui preparar o arquivo para editar.", 503
            )
        arquivo = convertido
    return arquivo, _nome_arquivo_link(dados.get("title"))


def transcrever(payload: dict, entrada_override: Path | None = None) -> dict:
    with _TRANSCRICAO_LOCK:
        try:
            return _transcrever(payload, entrada_override)
        except Exception:
            _registrar_progresso_transcricao(payload.get("progresso_id"), 0, "erro")
            raise


def _transcrever(payload: dict, entrada_override: Path | None = None) -> dict:
    payload = normalizar_payload(payload)
    backend = whisper_disponivel()
    if backend is None:
        raise RuntimeError(
            "Transcrição local indisponível neste motor: o Whisper não está "
            "instalado. Instale com 'pip install faster-whisper' no ambiente "
            "do motor, ou use a chave Groq nas Configurações do Corta. "
            "A exportação continua funcionando normalmente. "
            f"Erro do import: {whisper_erro() or 'desconhecido'}."
        )
    entrada = entrada_override or validar_caminho_entrada(
        payload.get("arquivo", ""), EXTENSOES_VIDEO | EXTENSOES_AUDIO
    )
    modelo_nome = str(payload.get("modelo", "base"))
    if modelo_nome not in {"tiny", "base", "small", "medium", "large-v3"}:
        raise ValueError("Modelo inválido. Use tiny, base, small, medium ou large-v3.")
    idioma = payload.get("idioma") or "pt"
    progresso_id = str(payload.get("progresso_id") or "").strip()
    _registrar_progresso_transcricao(progresso_id, 0, "transcrevendo")

    if backend == "faster-whisper":
        # O download automático do Hugging Face pode travar no protocolo
        # Xet em algumas redes; HTTPS direto é o caminho confiável.
        os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
        from faster_whisper import WhisperModel

        # Modelo local empacotado (instalador) tem prioridade: sem rede,
        # sem download na primeira utilização.
        pasta_local = PASTA_MODELOS / f"faster-whisper-{modelo_nome}"
        if not (pasta_local / "model.bin").is_file():
            # Instalador embute o base; se pedirem outro modelo sem ele
            # estar no disco, usa o base embutido em vez de baixar na
            # primeira utilização (sem rede, sem espera surpresa).
            base_local = PASTA_MODELOS / "faster-whisper-base"
            if (base_local / "model.bin").is_file():
                pasta_local = base_local
                modelo_nome = "base"
        origem = str(pasta_local) if (pasta_local / "model.bin").is_file() else modelo_nome
        if origem not in _MODELO_CACHE:
            _MODELO_CACHE.clear()  # um modelo por vez: protege PC fraco
            _MODELO_CACHE[origem] = WhisperModel(
                origem, device="cpu", compute_type="int8"
            , cpu_threads=_threads_cpu_whisper(), num_workers=1)
        modelo = _MODELO_CACHE[origem]
        inicio_t = time.time()
        prompt = str(payload.get("prompt") or
                     "Transcrição em português brasileiro do Corta AI Studio.")
        segmentos_iter, info = modelo.transcribe(
            str(entrada), language=idioma, beam_size=2, temperature=0.0, vad_filter=False, condition_on_previous_text=True, word_timestamps=True,
            initial_prompt=prompt,
        )
        segmentos = []
        for seg in segmentos_iter:
            _registrar_progresso_transcricao(progresso_id, (seg.end / info.duration * 100) if getattr(info, "duration", 0) else 0, "transcrevendo", seg.end, getattr(info, "duration", None))
            palavras = [
                {"inicio": round(float(w.start), 3), "fim": round(float(w.end), 3),
                 "texto": w.word.strip()}
                for w in (seg.words or [])
            ]
            segmentos.append(
                {"inicio": round(float(seg.start), 3), "fim": round(float(seg.end), 3),
                 "texto": seg.text.strip(), "palavras": palavras}
            )
        _registrar_progresso_transcricao(progresso_id, 100, "concluido", info.duration, info.duration)
    return {"ok": True, "backend": backend, "modelo": modelo_nome,
                "idioma": info.language,
                "duracaoAudio": round(float(info.duration), 3),
                "tempoTranscricao": round(time.time() - inicio_t, 3),
                "segmentos": segmentos}

    import whisper  # openai-whisper

    modelo = whisper.load_model(modelo_nome)
    resultado = modelo.transcribe(str(entrada), language=idioma, word_timestamps=True)
    segmentos = []
    for seg in resultado.get("segments", []):
        palavras = [
            {"inicio": w["start"], "fim": w["end"], "texto": w["word"].strip()}
            for w in seg.get("words", [])
        ]
        segmentos.append(
            {"inicio": seg["start"], "fim": seg["end"],
             "texto": seg["text"].strip(), "palavras": palavras}
        )
    return {"ok": True, "backend": backend,
            "idioma": resultado.get("language", idioma), "segmentos": segmentos}


def diagnostico() -> dict:
    linhas = [
        "Diagnóstico do Motor Corta AI Studio",
        f"Versão do motor: {VERSAO}",
        f"Python: {platform.python_version()}",
        f"Sistema: {platform.system()} {platform.release()} ({platform.machine()})",
        f"FFmpeg disponível: {'sim' if ffmpeg_ok() else 'NÃO'}",
        f"Whisper local: {whisper_disponivel() or 'não instalado'}",
        f"Erro da transcrição: {whisper_erro() or 'nenhum'}",
        f"Modelo base embutido: {'sim' if modelo_base_dir() else 'NÃO'}",
        f"Tempo ligado: {int(time.time() - INICIO)}s",
        f"Pasta de saída: {PASTA_SAIDA}",
        "Nenhuma chave ou segredo neste relatório.",
    ]
    return {"ok": True, "relatorio": "\n".join(linhas)}


class LeitorMultipart:
    """Parser multipart/form-data em streaming (só biblioteca padrão).

    O arquivo vai direto para o disco em pedaços; nunca fica inteiro
    na memória — vídeo de 600 MB em PC fraco agradece.
    """

    def __init__(self, fluxo, restante: int, boundary: bytes):
        self.fluxo = fluxo
        self.restante = restante
        self.boundary = boundary
        self.buffer = bytearray()

    def _encher(self, minimo: int = 1) -> bool:
        while len(self.buffer) < minimo and self.restante > 0:
            pedaco = self.fluxo.read(min(65536, self.restante))
            if not pedaco:
                self.restante = 0
                break
            self.restante -= len(pedaco)
            self.buffer += pedaco
        return len(self.buffer) >= minimo

    def _consumir_ate(self, marcador: bytes, destino) -> bool:
        """Escreve em destino até o marcador (sem incluí-lo)."""
        while True:
            pos = self.buffer.find(marcador)
            if pos >= 0:
                if destino is not None and pos:
                    destino.write(bytes(self.buffer[:pos]))
                del self.buffer[:pos + len(marcador)]
                return True
            # Mantém uma cauda para marcador partido entre pedaços.
            seguro = len(self.buffer) - (len(marcador) - 1)
            if seguro > 0:
                if destino is not None:
                    destino.write(bytes(self.buffer[:seguro]))
                del self.buffer[:seguro]
            if not self._encher(len(self.buffer) + 1):
                return False

    def partes(self):
        """Gera (nome, nome_arquivo|None, destino) — destino é chamado
        com um objeto de escrita e deve consumir o corpo da parte."""
        inicial = b"--" + self.boundary
        if not self._consumir_ate(inicial, None):
            raise ValueError("Corpo multipart inválido (boundary não encontrado).")
        while True:
            if not self._encher(2):
                return
            if self.buffer[:2] == b"--":  # fim
                del self.buffer[:2]
                return
            if self.buffer[:2] == b"\r\n":
                del self.buffer[:2]
            cabecalho = _Coletor()
            if not self._consumir_ate(b"\r\n\r\n", cabecalho):
                raise ValueError("Corpo multipart inválido (cabeçalho da parte).")
            texto = bytes(cabecalho.dados).decode("utf-8", "replace")
            nome = _extrair_param(texto, "name")
            arquivo = _extrair_param(texto, "filename")
            yield nome, arquivo


class _Coletor:
    def __init__(self):
        self.dados = bytearray()

    def write(self, pedaco: bytes):
        self.dados += pedaco
        if len(self.dados) > LIMITE_CAMPO:
            raise ValueError("Campo do formulário grande demais.")


def _extrair_param(cabecalho: str, param: str) -> str | None:
    m = re.search(param + r'="([^"]*)"', cabecalho)
    return m.group(1) if m else None


def ler_multipart(fluxo, tamanho: int, content_type: str, pasta_tmp: Path):
    """Retorna (campos: dict, arquivo: Path|None). Upload em pasta_tmp."""
    m = re.search(r"boundary=([^;]+)", content_type)
    if not m:
        raise ValueError("multipart/form-data sem boundary.")
    boundary = m.group(1).strip().strip('"').encode()
    leitor = LeitorMultipart(fluxo, tamanho, boundary)
    campos: dict = {}
    arquivo_salvo: Path | None = None
    delimitador = b"\r\n--" + boundary
    for nome, nome_arquivo in leitor.partes():
        if nome is None:
            leitor._consumir_ate(delimitador, None)
            continue
        if nome_arquivo:  # parte de arquivo
            extensao = Path(nome_arquivo).suffix.lower()
            if extensao not in EXTENSOES_VIDEO | EXTENSOES_AUDIO:
                leitor._consumir_ate(delimitador, None)
                raise ValueError(f"Extensão não permitida: {extensao or '(nenhuma)'}")
            if arquivo_salvo is not None:  # só o primeiro arquivo vale
                leitor._consumir_ate(delimitador, None)
                continue
            destino = pasta_tmp / f"upload{extensao}"
            with open(destino, "wb") as f:
                if not leitor._consumir_ate(delimitador, f):
                    raise ValueError("Upload interrompido.")
            arquivo_salvo = destino
        else:
            coletor = _Coletor()
            if not leitor._consumir_ate(delimitador, coletor):
                raise ValueError("Corpo multipart interrompido.")
            campos[nome] = bytes(coletor.dados).decode("utf-8", "replace")
    return campos, arquivo_salvo


class Manipulador(BaseHTTPRequestHandler):
    server_version = f"CortaMotor/{VERSAO}"

    def log_message(self, formato, *args):  # silêncio no terminal
        pass

    def _cors(self):
        origem = self.headers.get("Origin", "")
        if origem in ORIGENS_PERMITIDAS or PADRAO_ORIGEM_PERMITIDA.match(origem):
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers",
                             "Content-Type, X-Corta-Token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            # Site HTTPS chamando http://127.0.0.1 (Private Network Access).
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Expose-Headers", "Content-Disposition")
            self.send_header("Access-Control-Max-Age", "86400")

    def _responder(self, codigo: int, corpo: dict):
        dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(codigo)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def _responder_mp4(self, caminho: Path, nome_download: str):
        tamanho = caminho.stat().st_size
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Disposition",
                         f'attachment; filename="{nome_download}"')
        self.send_header("Content-Length", str(tamanho))
        self.end_headers()
        with open(caminho, "rb") as f:
            shutil.copyfileobj(f, self.wfile, length=262144)

    def _autorizado(self) -> bool:
        recebido = self.headers.get("X-Corta-Token", "")
        return secrets.compare_digest(recebido, TOKEN)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        rota = urlparse(self.path).path
        if not self._autorizado():
            return self._responder(401, {"ok": False, "erro":
                "Token de pareamento ausente ou inválido."})
        if rota == "/saude":
            return self._responder(200, {
                "ok": True, "versao": VERSAO,
                "ffmpeg": ffmpeg_ok(),
                "whisper": whisper_disponivel(),
                "baixar": yt_dlp_disponivel(),
            })
        if rota == "/baixar-link/progresso":
            consulta = parse_qs(urlparse(self.path).query)
            progresso = progresso_download((consulta.get("id") or [""])[0])
            return self._responder(200, {"ok": True, "progresso": progresso})
        if rota == "/transcrever/progresso":
            consulta = parse_qs(urlparse(self.path).query)
            return self._responder(200, {"ok": True, **_consultar_progresso_transcricao((consulta.get("id") or [""])[0])})
        if rota == "/diagnostico":
            return self._responder(200, diagnostico())
        return self._responder(404, {"ok": False, "erro": "Rota não encontrada."})

    def do_POST(self):
        rota = urlparse(self.path).path
        if not self._autorizado():
            return self._responder(401, {"ok": False, "erro":
                "Token de pareamento ausente ou inválido."})
        if rota not in {"/exportar", "/transcrever", "/baixar-link"}:
            return self._responder(404, {"ok": False, "erro": "Rota não encontrada."})
        pasta_tmp = Path(tempfile.mkdtemp(prefix="corta-motor-"))
        try:
            tamanho = int(self.headers.get("Content-Length", "0"))
            tipo = self.headers.get("Content-Type", "")
            if tamanho <= 0:
                raise ValueError("Corpo da requisição inválido.")
            if "multipart/form-data" in tipo:
                if tamanho > LIMITE_UPLOAD:
                    raise ValueError(
                        f"Arquivo grande demais para o motor "
                        f"(limite {LIMITE_UPLOAD // (1024 * 1024)} MB).")
                payload, arquivo = ler_multipart(
                    self.rfile, tamanho, tipo, pasta_tmp)
            else:  # JSON com caminho local: uso/teste local, compatível
                if tamanho > 5_000_000:
                    raise ValueError("Corpo da requisição inválido.")
                payload = json.loads(self.rfile.read(tamanho).decode("utf-8"))
                arquivo = None
            if rota == "/baixar-link":
                if arquivo is not None:
                    raise ValueError("Envie o link em JSON.")
                baixado, nome = baixar_video_do_link(
            payload.get("url"), pasta_tmp, payload.get("progresso_id")
        )
                return self._responder_mp4(baixado, nome)
            if rota == "/transcrever":
                return self._responder(200, transcrever(payload, arquivo))
            # /exportar: com upload, devolve o MP4 binário (contrato do
            # site); com JSON/caminho local, devolve o JSON com o caminho.
            if arquivo is not None:
                nome = Path(str(payload.get("saida") or "corte.mp4")).name
                if not nome.lower().endswith(".mp4"):
                    nome += ".mp4"
                saida_tmp = pasta_tmp / "saida.mp4"
                exportar(payload, arquivo, saida_tmp)
                return self._responder_mp4(saida_tmp, nome)
            return self._responder(200, exportar(payload))
        except ErroBaixarLink as e:
            return self._responder(e.status, {"ok": False, "erro": str(e)})
        except ValueError as e:
            return self._responder(400, {"ok": False, "erro": str(e)})
        except RuntimeError as e:
            return self._responder(503, {"ok": False, "erro": str(e)})
        except Exception as e:  # erro inesperado, sem vazar pilha
            return self._responder(500, {"ok": False, "erro":
                f"Erro inesperado no motor: {type(e).__name__}"})
        finally:
            shutil.rmtree(pasta_tmp, ignore_errors=True)


def main() -> int:
    porta = int(os.environ.get("CORTA_MOTOR_PORTA", PORTA_PADRAO))
    servidor = ThreadingHTTPServer((HOST, porta), Manipulador)
    print(f"Motor Corta AI Studio v{VERSAO} em http://{HOST}:{porta}")
    print(f"FFmpeg: {'ok' if ffmpeg_ok() else 'NÃO ENCONTRADO'} | "
          f"Baixar link: {yt_dlp_versao() or'não instalado'}",
        f"Whisper: {whisper_disponivel() or 'não instalado'}")
    print("Token de pareamento (cole no site uma vez):")
    print(TOKEN)
    print("Ctrl+C para parar.")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nMotor parado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

