"""Testes do Passo 55: baixar vídeo de link pelo motor local."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import motor  # noqa: E402


class TestValidarUrlPublica(unittest.TestCase):
    def test_aceita_link_publico(self):
        with patch.object(motor, "_host_publico", return_value=True):
            url = motor.validar_url_publica("https://www.youtube.com/watch?v=abc")
        self.assertIn("youtube", url)

    def test_recusa_protocolos_e_rede_local(self):
        for url in (
            "file:///tmp/video.mp4",
            "ftp://exemplo.com/video",
            "http://localhost:5189/video",
            "http://127.0.0.1/video",
            "http://192.168.0.10/video",
            "https://usuario:senha@exemplo.com/video",
            "não é link",
            "",
            None,
        ):
            with self.subTest(url=url):
                with self.assertRaises(motor.ErroBaixarLink):
                    motor.validar_url_publica(url)


def _resultado(stdout="", stderr="", codigo=0):
    return subprocess.CompletedProcess([], codigo, stdout, stderr)


class TestBaixarVideoDoLink(unittest.TestCase):
    def _baixar(self, pasta, duracao=120):
        chamadas = []

        def falso_yt_dlp(args, timeout, id_progresso=None):
            chamadas.append(args)
            if "--dump-single-json" in args:
                dados = {"title": "Meu Vídeo!", "duration": duracao}
                return _resultado(json.dumps(dados))
            (Path(pasta) / "video-do-link.mp4").write_bytes(b"video")
            return _resultado()

        with patch.object(motor, "_host_publico", return_value=True), patch.object(
            motor, "yt_dlp_disponivel", return_value=True
        ), patch.object(motor, "_rodar_yt_dlp", side_effect=falso_yt_dlp):
            return motor.baixar_video_do_link(
                "https://www.youtube.com/watch?v=abc", Path(pasta)
            ), chamadas

    def test_baixa_mp4_com_limites(self):
        with tempfile.TemporaryDirectory() as pasta:
            (arquivo, nome), chamadas = self._baixar(pasta)
            self.assertTrue(arquivo.exists())
            self.assertEqual(nome, "Meu-Video.mp4")
            download = chamadas[1]
            self.assertIn("--no-playlist", download)
            self.assertIn(str(motor.LIMITE_LINK_BYTES), download)
            self.assertEqual(download[-2], "--")

    def test_recusa_video_longo(self):
        with tempfile.TemporaryDirectory() as pasta:
            with self.assertRaises(motor.ErroBaixarLink) as ctx:
                self._baixar(pasta, duracao=motor.LIMITE_LINK_SEGUNDOS + 1)
            self.assertIn("30 minutos", str(ctx.exception))

    def test_video_privado_mensagem_clara(self):
        erro = motor._mensagem_erro_link("ERROR: Private video")
        self.assertIn("não está público", str(erro))


if __name__ == "__main__":
    unittest.main()

class TestProgressoDownloadLink(unittest.TestCase):
    def test_interpreta_linha_de_progresso_do_yt_dlp(self):
        progresso = motor._interpretar_linha_yt_dlp(
            "[download]  42.5% of   80.00MiB at    3.20MiB/s ETA 00:37"
        )
        self.assertEqual(progresso["etapa"], "baixando o vídeo")
        self.assertEqual(progresso["porcentagem"], 42.5)
        self.assertEqual(progresso["tamanho"], "80.00MiB")
        self.assertEqual(progresso["velocidade"], "3.20MiB/s")
        self.assertEqual(progresso["eta"], "00:37")

    def test_interpreta_etapa_de_juntar_audio_e_video(self):
        progresso = motor._interpretar_linha_yt_dlp('[Merger] Merging formats into "x.mp4"')
        self.assertEqual(progresso["etapa"], "juntando áudio e vídeo")
        self.assertIsNone(motor._interpretar_linha_yt_dlp("[youtube] abc: Downloading webpage"))

    def test_registra_e_consulta_progresso(self):
        motor._registrar_progresso_download(
            "teste-progresso-64", etapa="baixando o vídeo", porcentagem=42.5
        )
        atual = motor.progresso_download("teste-progresso-64")
        self.assertEqual(atual["porcentagem"], 42.5)
        self.assertIsNone(motor.progresso_download("id invalido!"))
        self.assertIsNone(motor.progresso_download("nunca-existiu-64"))

    def test_rodar_yt_dlp_publica_progresso_enquanto_roda(self):
        import sys
        script = "print('[download]  42.5% of   80.00MiB at    3.20MiB/s ETA 00:37', flush=True)"
        with patch.object(motor, "_comando_yt_dlp", return_value=[sys.executable]):
            resultado = motor._rodar_yt_dlp(["-c", script], 10, id_progresso="teste-stream-64")
        self.assertEqual(resultado.returncode, 0)
        atual = motor.progresso_download("teste-stream-64")
        self.assertEqual(atual["porcentagem"], 42.5)
        self.assertEqual(atual["eta"], "00:37")

    def test_baixar_registra_concluido_e_erro(self):
        with patch.object(motor, "_baixar_video_do_link", return_value=(Path("x.mp4"), "x.mp4")):
            motor.baixar_video_do_link("https://example.com/v", Path("."), "teste-concluido-64")
        atual = motor.progresso_download("teste-concluido-64")
        self.assertTrue(atual["concluido"])
        self.assertEqual(atual["porcentagem"], 100.0)
        with patch.object(motor, "_baixar_video_do_link", side_effect=motor.ErroBaixarLink("falhou")):
            with self.assertRaises(motor.ErroBaixarLink):
                motor.baixar_video_do_link("https://example.com/v", Path("."), "teste-erro-64")
        self.assertEqual(motor.progresso_download("teste-erro-64")["etapa"], "não deu para baixar")


class Passo67TranscricaoRapida(unittest.TestCase):
    def test_progresso_por_segmento_e_parametros_rapidos(self):
        import os, sys, types; from unittest import mock
        from types import SimpleNamespace
        capturado = {}
        class ModeloFalso:
            def transcribe(self, caminho, **kwargs):
                capturado.update(kwargs)
                seg = SimpleNamespace(start=0.0, end=30.0, text="ola mundo", words=[SimpleNamespace(start=0.0, end=0.5, word="ola"), SimpleNamespace(start=0.6, end=1.0, word="mundo")])
                return iter([seg]), SimpleNamespace(duration=30.0, language="pt")
        modulo = types.ModuleType("faster_whisper"); modulo.WhisperModel = object
        anterior = sys.modules.get("faster_whisper"); sys.modules["faster_whisper"] = modulo
        chaves = ["base", str(motor.PASTA_MODELOS / "faster-whisper-base")]
        salvos = {k: motor._MODELO_CACHE.get(k) for k in chaves}
        try:
            for k in chaves: motor._MODELO_CACHE[k] = ModeloFalso()
            with mock.patch.object(motor, "whisper_disponivel", return_value="faster-whisper"):
                r = motor.transcrever({"idioma": "pt", "modelo": "base", "progresso_id": "teste67"}, Path(__file__))
        finally:
            for k, v in salvos.items():
                if v is None: motor._MODELO_CACHE.pop(k, None)
                else: motor._MODELO_CACHE[k] = v
            if anterior is None: sys.modules.pop("faster_whisper", None)
            else: sys.modules["faster_whisper"] = anterior
        self.assertEqual(r["segmentos"][0]["texto"], "ola mundo")
        self.assertEqual(capturado["beam_size"], 2); self.assertFalse(capturado["vad_filter"])
        self.assertTrue(capturado["condition_on_previous_text"])
        self.assertEqual(motor._consultar_progresso_transcricao("teste67")["percentual"], 100.0)
    def test_threads_respeita_ambiente(self):
        with __import__("unittest.mock", fromlist=["mock"]).patch.dict(__import__("os").environ, {"CORTA_MOTOR_THREADS": "3"}):
            self.assertEqual(motor._threads_cpu_whisper(), 3)
