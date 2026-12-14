#!/usr/bin/env python3
"""Janela do Motor Corta AI Studio (aplicativo Windows).

Sobe o servidor local (motor.py) numa thread e mostra uma janela
simples em português: estado, código de pareamento com botão copiar,
abrir o site, diagnóstico copiável e sair. Sem janela (ou com
--console), roda no terminal como o protótipo.

Uso:
    CortaMotor.exe            janela (padrão)
    CortaMotor.exe --console  terminal, sem janela
    CortaMotor.exe --selftest sobe, testa /saude e sai (CI/suporte)
"""
from __future__ import annotations

import json
import os
import sys
import threading
import urllib.request
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path

# No pacote congelado, motor.py vai junto; no repo, ele está na pasta acima.
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import motor  # noqa: E402

URL_SITE = os.environ.get(
    "CORTA_SITE_URL",
    "https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app",
)
PORTA = int(os.environ.get("CORTA_MOTOR_PORTA", motor.PORTA_PADRAO))


def subir_servidor() -> ThreadingHTTPServer:
    servidor = ThreadingHTTPServer((motor.HOST, PORTA), motor.Manipulador)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor


def texto_estado() -> str:
    ffmpeg = "ok" if motor.ffmpeg_ok() else "NÃO encontrado"
    whisper = motor.whisper_disponivel() or "não instalado (use a Groq no site)"
    return (f"Motor ligado em http://{motor.HOST}:{PORTA}  •  "
            f"versão {motor.VERSAO}\nFFmpeg: {ffmpeg}  •  "
            f"Transcrição local: {whisper}")


def selftest() -> int:
    servidor = subir_servidor()
    try:
        pedido = urllib.request.Request(
            f"http://{motor.HOST}:{PORTA}/saude",
            headers={"X-Corta-Token": motor.TOKEN},
        )
        with urllib.request.urlopen(pedido, timeout=5) as resposta:
            dados = json.loads(resposta.read().decode("utf-8"))
        print("SELFTEST", json.dumps(dados, ensure_ascii=False))
        return 0 if dados.get("ok") else 1
    finally:
        servidor.shutdown()


def rodar_console() -> int:
    servidor = subir_servidor()
    print(texto_estado())
    print("\nCódigo de pareamento (cole no site uma vez, em")
    print("Configurações → Motor no seu computador):\n")
    print("   ", motor.TOKEN)
    print("\nDeixe esta janela aberta enquanto usa o Corta. Ctrl+C para parar.")
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        print("\nMotor parado.")
    finally:
        servidor.shutdown()
    return 0


def rodar_janela() -> int:
    import tkinter as tk
    from tkinter import messagebox

    servidor = subir_servidor()
    janela = tk.Tk()
    janela.title("Motor Corta AI Studio")
    janela.resizable(False, False)
    try:  # ícone da marca, se o arquivo acompanhar o pacote
        icone = Path(__file__).resolve().parent / "corta-motor.ico"
        if icone.is_file():
            janela.iconbitmap(str(icone))
    except Exception:
        pass

    quadro = tk.Frame(janela, padx=20, pady=16)
    quadro.pack()
    tk.Label(quadro, text="Motor Corta AI Studio",
             font=("Segoe UI", 16, "bold")).pack(anchor="w")
    tk.Label(quadro, text="Ele faz a exportação rápida e a transcrição "
             "local\nno seu computador. Deixe esta janela aberta "
             "enquanto usa o site.", justify="left").pack(anchor="w", pady=(4, 10))
    estado = tk.Label(quadro, text=texto_estado(), justify="left",
                      fg="#1a7f37")
    estado.pack(anchor="w")

    tk.Label(quadro, text="\nCódigo de pareamento — cole uma vez no site, em\n"
             "Configurações → Motor no seu computador:",
             justify="left").pack(anchor="w")
    campo = tk.Entry(quadro, width=44, font=("Consolas", 11),
                     justify="center")
    campo.insert(0, motor.TOKEN)
    campo.configure(state="readonly")
    campo.pack(pady=6)

    def copiar(texto: str, aviso: str) -> None:
        janela.clipboard_clear()
        janela.clipboard_append(texto)
        janela.update()
        messagebox.showinfo("Motor Corta AI Studio", aviso)

    botoes = tk.Frame(quadro)
    botoes.pack(pady=8)
    tk.Button(botoes, text="Copiar código", width=18,
              command=lambda: copiar(motor.TOKEN,
                                     "Código copiado. Cole no site.")).pack(
        side="left", padx=4)
    tk.Button(botoes, text="Abrir o site", width=18,
              command=lambda: webbrowser.open(URL_SITE)).pack(side="left", padx=4)
    botoes2 = tk.Frame(quadro)
    botoes2.pack()
    tk.Button(botoes2, text="Copiar diagnóstico", width=18,
              command=lambda: copiar(motor.diagnostico()["relatorio"],
                                     "Diagnóstico copiado para o suporte.")).pack(
        side="left", padx=4)

    def sair() -> None:
        servidor.shutdown()
        janela.destroy()

    tk.Button(botoes2, text="Sair", width=18, command=sair).pack(
        side="left", padx=4)
    janela.protocol("WM_DELETE_WINDOW", sair)
    janela.mainloop()
    return 0


def main() -> int:
    if "--selftest" in sys.argv:
        return selftest()
    if "--console" in sys.argv:
        return rodar_console()
    try:
        return rodar_janela()
    except Exception:  # sem tela/tkinter: nunca deixar o cliente sem motor
        return rodar_console()


if __name__ == "__main__":
    sys.exit(main())
