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

        def falso_yt_dlp(args, timeout):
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
