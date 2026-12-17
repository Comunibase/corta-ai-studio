# Motor local do Corta AI Studio — protótipo v1

Programa que roda no PC do cliente e faz o trabalho pesado que o
navegador sofre para fazer: exportação rápida com FFmpeg e, quando o
Whisper estiver instalado, transcrição local sem Groq e sem enviar
áudio para fora. O site continua sendo a cara do produto; o motor é
o músculo.

## Como rodar (protótipo)

Requisitos: Python 3.10+ e FFmpeg instalado no sistema
(`ffmpeg` e `ffprobe` no PATH).

```bash
cd corta-motor
python3 motor.py
```

Ele sobe em `http://127.0.0.1:5189` e imprime o **token de
pareamento**. O usuário cola esse token uma vez no site
(Configurações → Motor no PC); o site guarda no navegador dele.
O token também fica salvo em `.token` (permissão 0600) para não
mudar a cada abertura. Variáveis opcionais:
`CORTA_MOTOR_PORTA` e `CORTA_MOTOR_TOKEN`.

Transcrição local (provada em 2026-12-14): instale as dependências
fixadas e baixe o modelo uma vez — depois roda 100% offline.

```bash
python3 -m venv .venv-whisper
.venv-whisper/bin/pip install -r requirements-transcricao.txt
# modelo base (142 MB) direto por HTTPS; o download automático do
# Hugging Face pode travar no protocolo Xet em algumas redes
mkdir -p modelos/faster-whisper-base && cd modelos/faster-whisper-base
for f in config.json tokenizer.json vocabulary.txt model.bin; do
  curl -L -O "https://huggingface.co/Systran/faster-whisper-base/resolve/main/$f"
done
cd ../.. && .venv-whisper/bin/python motor.py
```

Armadilhas provadas: `av` precisa ficar em 13.1.0 (o av 19 quebra o
faster-whisper 1.2.1 com `TypeError: metadata_errors`); tempos de
palavra vêm como `numpy.float64` e precisam de `float()` para virar
JSON. O motor prefere o modelo local em `modelos/faster-whisper-<nome>`
(sem rede na primeira utilização), mantém um modelo carregado por vez
(protege PC fraco) e usa um prompt inicial em pt-BR com a marca,
que corrigiu "Corta AI Studio" na transcrição. Sem Whisper,
`/transcrever` responde erro claro em português e o restante
funciona — o cliente pode usar a chave Groq como alternativa.

## Endpoints (todos exigem `X-Corta-Token`)

Contrato do site (Passo 50): `POST` em **multipart/form-data** com o
arquivo enviado no campo `arquivo`. O upload é gravado em streaming
numa pasta temporária segura (limite padrão 650 MB, ajustável com
`CORTA_MOTOR_MAX_UPLOAD_MB`) e apagado ao fim da requisição.
Compatibilidade: JSON com caminho local continua aceito para
uso/teste local.

| Rota | Método | O que faz |
| --- | --- | --- |
| `/saude` | GET | Versão, FFmpeg ok?, Whisper disponível? |
| `/transcrever` | POST | multipart `arquivo` + `idioma`/`language` (pt) + `modelo?` → JSON com segmentos e tempos por palavra |
| `/exportar` | POST | multipart `arquivo` + campos abaixo → **MP4 binário** (`video/mp4`, `Content-Disposition: attachment`) |
| `/diagnostico` | GET | Relatório copiável para suporte, sem segredos |

Campos do `/exportar` (multipart): `inicio`, `fim` (segundos),
`formato`, `fundo_desfocado` (alias `fundoDesfocado`),
`legenda_queimada` (false ignora as legendas) e
`legendas` ou `cues` (JSON: lista de `{inicio, fim, texto}` ou
`{start, end, text}`, segundos relativos ao corte), `saida?`
(nome do download). Via JSON local: `{arquivo: caminho, saida,
inicio, fim, formato, fundoDesfocado, legendas?}` → MP4 em
`saida/` e resposta JSON com o caminho.

CORS: origens `*.lovable.app` (preview/publicação) e
`localhost`/`127.0.0.1` em qualquer porta, cabeçalhos
`Content-Type, X-Corta-Token`, métodos GET/POST/OPTIONS e
`Access-Control-Allow-Private-Network: true` para o site HTTPS
chamar `http://127.0.0.1`.

- `formato`: `9:16` (1080×1920), `16:9` (1920×1080) ou `1:1` (1080×1080).
- `legendas`: lista de `{inicio, fim, texto}` em segundos relativos
  ao corte; queimadas no vídeo via libass.
- `modelo` do Whisper: `tiny`, `base`, `small` (padrão), `medium`,
  `large-v3`. PC fraco → `tiny`/`base`; PC forte → `small`+.

## Segurança

- Escuta **só em 127.0.0.1** — nada exposto na rede.
- Token de pareamento em toda rota, comparação em tempo constante.
- CORS restrito às origens do Corta (preview e localhost).
- Caminhos validados: entrada absoluta sem `..` e com extensão de
  vídeo/áudio; saída é só nome de arquivo `.mp4` dentro de `saida/`.
- FFmpeg chamado com lista de argumentos, sem shell.

## Prova executada

`bash testes/provar.sh` gera um vídeo sintético 1280×720 de 6s,
sobe o motor e verifica: `/saude` sem token → 401; com token → ok;
exportação 9:16 com fundo desfocado e legenda queimada conferida no
ffprobe (1080×1920, 4,0s); `/transcrever` sem Whisper → erro claro;
`/diagnostico` sem segredos. `testes/provar-formatos.sh` prova
16:9 (1920×1080) e 1:1 (1080×1080). Caminhos maliciosos
(`/etc/passwd`, `../fora.mp4`) → 400.

**Contrato do site provado (2026-12-14, Passo 50)** com
`bash testes/provar-multipart.sh .venv-whisper/bin/python`,
simulando o site via curl: exportação multipart 9:16 (1s–5s,
fundo desfocado, cues pt e en) devolveu MP4 binário
1080×1920 h264 de 4,000s com `Content-Type: video/mp4` e
`Content-Disposition`; transcrição multipart
(`arquivo` + `language=pt` + `modelo=base`) devolveu a frase 2
**exata**, 20 palavras com tempos, em 1,8s; sem token → 401 nos
dois endpoints; preflight CORS com
`Access-Control-Allow-Private-Network: true`; alias `cues` +
`legenda_queimada=false` ok; extensão proibida (`.exe`) → 400;
pastas temporárias limpas após cada requisição; JSON com caminho
local continua funcionando.

**Transcrição local provada (2026-12-14)** com fala sintética em
pt-BR gerada localmente (Piper, voz `pt_BR-faber-medium`, em
`testes/fala-teste.wav` 9,0s e `testes/fala-teste-2.wav` 6,7s),
via `POST /transcrever` com token, neste ambiente compartilhado
(1,5 CPU — PC real tende a ser mais rápido):

| Modelo | Tamanho | Áudio 9,0s | Áudio 6,7s | Precisão |
| --- | --- | --- | --- | --- |
| `base` | 142 MB | 4,5s | 3,2s | frase 2 exata; frase 1 com 1 palavra errada ("roda") |
| `small` | 464 MB | 10,7s | 8,9s | frase 2 exata; frase 1 com 1 palavra errada ("roda") |

Segmentos e palavras com `inicio`/`fim` coerentes e crescentes
(30–32 palavras na frase 1), idioma detectado `pt`. Respostas
salvas em `testes/transcricao-base.json` e
`testes/transcricao-small.json`. Limitação honesta: voz sintética
não é fala real com ruído/sotaque; validar com vídeo real do
Jefferson antes de prometer precisão. Para o instalador: embutir o
`base` (142 MB) como padrão de PC fraco e oferecer `small`
(464 MB) como download opcional dentro do motor; `tiny` (~75 MB)
só para PC muito fraco, com precisão menor.

## O que falta para virar produto

1. **Instalador Windows**: empacotar com PyInstaller (Python +
   FFmpeg + modelo Whisper embutidos), instalador assinado
   (certificado de assinatura de código, custo anual) para o
   antivírus/SmartScreen não bloquear, atalho e início com o sistema
   opcional.
2. **Atualização automática**: motor confere versão nova ao abrir,
   baixa, troca e volta atrás se falhar; site e motor conversam por
   versão da API.
3. **Integração com o site**: lado do motor alinhado ao contrato
   do Passo 50 (multipart, MP4 binário, CORS + Private Network
   Access — provado via curl). Falta validar no preview real a
   chamada HTTPS → `http://127.0.0.1` no navegador do Jefferson,
   com o motor rodando no PC dele.
4. **Paridade de exportação**: legenda com os presets do editor
   (hoje estilo único), gancho no topo, trecho gancho, remoção de
   silêncios, B-roll, compilado — migrar um a um com teste comparando
   saída do navegador × motor.
5. **Download por link** (yt-dlp): decisão separada, com risco de
   direito autoral do cliente; não incluído neste protótipo.
6. **Licença**: ativação da compra (R$ 47) e mensalidade opcional
   (R$ 9,90) — desenho futuro, sem chave nossa de IA em nenhum plano.
