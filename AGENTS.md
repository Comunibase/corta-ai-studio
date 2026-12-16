<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Project rules

- Video never leaves the browser: audio is decoded client-side, split into short WAV windows and sent to `/api/transcribe`; window bounds are the only timestamps (the transcription endpoint has none).
- Clip export renders in-browser (canvas + MediaRecorder), because the server runtime cannot run ffmpeg.
- AI gateway helpers live in `src/lib/ai-gateway.server.ts` and are only loaded inside server handlers via dynamic import, keeping the API key server-side.
- Clip bounds/length rules live in pure `src/lib/clips.ts` (`normalizeClips`) and are covered by `src/test/clips.test.ts`.

## Passo 62 - celular simples, legendas, efeitos e gancho

- Celular: aba Video em uma coluna (formato, modo, cena, enquadrar, ajustes com chips de efeito, gancho+fundo+efeito do gancho+logo/@, transcricao clicavel inicio/fim, Mais opcoes com remover silencios). Previa 40dvh, alvos 44px. Saiu do celular: aba Enquadramento duplicada e botoes avancados de cena (dividir/copiar/aplicar a todas); desktop mantem tudo.
- Legendas automaticas obvias no celular: estado, ativar/desativar, palavra por palavra/pop/linha, destaque palavra-chave, emoji opcional desligado por padrao, posicao por slider e arrastando na previa.
- Efeitos de imagem (sem efeito, PB, sombrio, filme antigo, vinheta, grao, glitch, zoom impacto) valem para previa e export; efeito do gancho aplica so no trecho inicial, previa e export.
- Limites: zoom lento e camera na mao nao entraram (exigem transformacao por quadro no export); revisao aceitar/descartar avancando nao entrou neste passo.

## Passo 63 - Icone do motor no PC igual ao do celular (preview)
- `corta-motor.ico` refeito multi-tamanho (16, 24, 32, 48, 64, 128, 256) e `corta-motor.png` 512: logo C limpa colorida sobre o fundo roxo em gradiente da marca, mesma arte dos icones PWA novos, cantos arredondados transparentes. Sem o halo branco/texto do icone antigo.
- Gerados por `scripts/generate-icons.py` (`motor_icon`); o workflow `icons.yml` tambem commita os dois arquivos ao regenerar os icones.
- Uso: executavel (`icon=` no spec), janela do motor (`iconbitmap` + datas do spec), instalador (`SetupIconFile`/`UninstallDisplayIcon`) e atalhos da area de trabalho/menu Iniciar/inicializacao (`IconFilename` explicito para o exe).
- Versao alinhada em 0.2.2 (`motor.py`, `versao.txt`, `instalador.iss`) para o Jefferson confirmar que baixou o motor novo; o instalado dele mostrava 0.1.0.
- Passo 64: barrinha com porcentagem real no download de link (motor le o
  progresso do yt-dlp com --newline/--progress, guarda por progresso_id e
  expoe GET /baixar-link/progresso?id=...; o site consulta a cada 700ms e
  mostra barra + % + etapa + velocidade/ETA/tamanho quando o yt-dlp informa),
  porcentagem honesta nas etapas analise/transcricao/cortes do ProgressPanel
  e rodizio de modelos Gemini gratuitos na mesma chave do usuario
  (src/lib/gemini-models.ts: escada do mais leve ao mais pesado, troca em
  429/timeout/indisponivel com espera curta, tela mostra o modelo e a troca).
- So na branch preview; main/PR #1 intocados, nada publicado. Motor novo sai pelo artifact do workflow `build-motor-windows`.
- Passo 64b: transcricao em pedacos de 15s em todos os caminhos (motor -> Groq -> servidor), teto por trecho (motor 90s, Groq/servidor 180s), batimento na tela e erro claro com retomada pelo checkpoint. Nunca enviar o arquivo inteiro ao motor.

## Passo 65 - rodizio de modelos gratuitos Groq (2026-12-16)

- Transcricao Groq com a chave do usuario usa a escada de modelos Whisper gratuitos conferida na doc oficial (models/speech-to-text/rate-limits): `whisper-large-v3-turbo` e depois `whisper-large-v3`, os unicos Whisper de producao no plano gratuito. Falhou um (429/timeout/5xx/modelo indisponivel), passa ao outro com a mesma chave, respeitando pacer, espera do limite e backoff existentes; 401/403 e 400 de audio nao trocam. O modelo que funcionou vira o primeiro dos trechos seguintes, trechos prontos ficam no checkpoint e a tela mostra modelo em uso e troca (`corta:groq-modelo`).

## Passo 67 - transcricao rapida (preview)
Motor local: bloco de 30s, modelo base, beam 2, threads do PC, modelo em cache e progresso real por segmento (`/transcrever/progresso`). Groq/servidor seguem em 15s; fallback, timeout por trecho (motor 150s) e checkpoint preservados. Medicao sintetica e limites em `docs/passo67-transcricao-rapida.md`; reproduzir com `corta-motor/benchmark_transcricao.py`. Nada publicado; main/PR #1 intocados.
