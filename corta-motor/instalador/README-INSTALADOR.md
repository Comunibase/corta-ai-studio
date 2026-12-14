# Instalador Windows do Motor Corta AI Studio

O motor é o programa que o cliente instala no PC: exportação rápida
com FFmpeg e transcrição local com Whisper, sem Groq, sem enviar
vídeo para servidor nosso. O site detecta o motor em
`http://127.0.0.1:5189` e pareia com o código mostrado na janela.

## O que existe aqui

| Arquivo | O que é |
| --- | --- |
| `app_motor.py` | Janela do motor (tkinter, pt-BR): estado, código de pareamento com botão copiar, abrir o site, copiar diagnóstico, sair. `--console` roda no terminal; `--selftest` sobe, testa `/saude` e sai (usado no CI). Sem janela/tkinter, cai para o console — o cliente nunca fica sem motor. |
| `corta-motor.ico` / `.png` | Ícone gerado da logo existente (`corta-ai-studio-brand/transparente/logo-icon.png`, 170×170 ampliado; trocar por arte 256×256+ antes de vender). |
| `corta-motor.spec` | PyInstaller one-folder: embute `motor.py`, faster-whisper + dependências fixadas, modelo `base`, `bin/ffmpeg.exe` + `ffprobe.exe` + licença. Sem UPX (falso positivo de antivírus). |
| `requirements-build.txt` | PyInstaller + faster-whisper 1.2.1 + `av==13.1.0` (av ≥14 quebra o faster-whisper — provado). |
| `baixar-ffmpeg.ps1` | Baixa o FFmpeg Windows **LGPL** (BtbN), confere SHA256 se `FFMPEG_SHA256` estiver definido, deixa só `ffmpeg.exe`, `ffprobe.exe` e `LICENSE.txt` em `bin/`. |
| `baixar-modelo.ps1` | Baixa o modelo `base` (142 MB) direto por HTTPS (o caminho automático do Hugging Face pode travar no Xet — provado). |
| `instalador.iss` | Inno Setup 6 em pt-BR: instala na pasta do usuário **sem administrador**, atalho no menu Iniciar, área de trabalho opcional, iniciar com o Windows **desligado por padrão**, desinstalador. Dados (token/saídas em `%LOCALAPPDATA%\CortaMotor`) sobrevivem à desinstalação para manter o pareamento. |
| `rodar-motor.bat` + `LEIA-ME-TESTE.txt` | Pacote de teste para o Jefferson rodar no PC antes do `.exe`: cria o ambiente, baixa FFmpeg/modelo e abre a janela. Exige Python instalado só nesta fase. |
| `../.github/workflows/build-motor-windows.yml` | GitHub Actions `windows-latest`: instala dependências, baixa FFmpeg LGPL e modelo base, compila com PyInstaller, roda `--selftest` no `.exe`, monta o instalador com Inno Setup e publica **artefato** (instalador + zip portátil). Não publica release. |

## Por que compilar no GitHub Actions

Este ambiente de desenvolvimento é Linux e o PyInstaller **não**
gera `.exe` Windows a partir do Linux. Wine + Python Windows é
frágil (tkinter, ctranslate2, antivírus) e não vale as horas: o
caminho honesto é o runner `windows-latest` do GitHub, que compila
no Windows de verdade e ainda testa o executável. Para usar: subir
a pasta `corta-motor/` para um repositório (ou copiar o workflow
para o repo do site ajustando o prefixo de caminho, como o próprio
arquivo explica) e rodar **Actions → Build Motor Windows → Run
workflow**. O instalador sai como artefato para baixar.

## Tamanhos estimados (a confirmar no primeiro build)

| Parte | Tamanho |
| --- | --- |
| Python + faster-whisper/ctranslate2/onnxruntime/av | ~250–400 MB na pasta |
| Modelo Whisper `base` embutido | 142 MB |
| `ffmpeg.exe` + `ffprobe.exe` (LGPL) | ~140–180 MB os dois |
| **Pasta instalada (one-folder)** | **~550–750 MB** |
| **Instalador comprimido (LZMA2)** | **~350–550 MB** |

É grande porque carrega IA e FFmpeg juntos — o app de referência e afins
têm o mesmo peso. Reduções futuras se precisar: modelo `tiny`
(~75 MB) como padrão de PC fraco com `base`/`small` baixáveis
dentro do motor, e FFmpeg enxuto compilado só com os codecs usados.

## Assinatura de código e SmartScreen (antes de vender)

Sem assinatura, o Windows mostra "O Windows protegeu o seu PC"
(SmartScreen) e antivírus podem implicar — mata a conversão de um
produto de R$ 47. Assinar o `.exe` **e** o instalador é obrigatório
para vender; a reputação ainda se constrói com downloads ao longo
do tempo (desde 2024 nem certificado EV pula o SmartScreen).

Opções reais para o Jefferson (Brasil, CPF/MEI), preços conferidos
em dez/2026:

- **Azure Artifact Signing** (antigo Trusted Signing), US$ 9,99/mês:
  o mais barato, **mas** pessoa física só nos EUA/Canadá e empresa
  só em países listados (Brasil fora) — hoje não serve para ele.
- **Certificado OV/individual** de uma CA (Certum a partir de
  ~€139/ano; SSL.com OV a partir de US$ 129/ano para empresa):
  funciona do Brasil, chave em token USB ou nuvem da CA. É o
  caminho provável. Assinar no CI exige a opção em nuvem da CA ou
  assinar localmente antes de publicar o instalador.
- **Microsoft Store (MSIX)**: a Microsoft re-assina de graça e sem
  SmartScreen, mas muda o modelo de distribuição/instalação —
  avaliar depois, não é o caminho do instalador próprio.

Enquanto não assina: o pacote de teste e o instalador de artefato
servem para o Jefferson e beta fechado, com o aviso explicado.

## Atualização automática (desenho, ainda não implementado)

1. Ao abrir, o motor consulta um `versao.json` no nosso site
   (versão atual, URL do instalador, SHA256, versão mínima da API).
2. Se houver versão nova, a janela avisa em português com botão
   "Atualizar agora" — nunca atualiza escondido no meio do uso.
3. Baixa o instalador, confere o hash (e a assinatura, quando
   houver), fecha o motor, roda o instalador silencioso na pasta
   do usuário e reabre. Token e dados ficam em
   `%LOCALAPPDATA%\CortaMotor`, fora da pasta do programa, então
   atualizar não desfaz o pareamento.
4. Se a atualização falhar, mantém a versão anterior funcionando e
   mostra o diagnóstico copiável. Site e motor conversam por
   versão: `/saude` já devolve `versao`; o site avisa quando o
   motor estiver velho demais para um recurso.

## O que falta para vender

1. **Primeiro build no GitHub Actions** e teste do instalador num
   Windows limpo (instalar sem admin, parear com o preview real,
   exportar e transcrever vídeo real do Jefferson — a chamada
   HTTPS → `127.0.0.1` ainda não foi validada no navegador dele).
2. **Assinatura de código** (acima) e fixar FFmpeg numa versão
   datada com hash (`FFMPEG_URL` + `FFMPEG_SHA256` no workflow).
3. **Licença/ativação**: compra R$ 47 + mensalidade opcional
   R$ 9,90 (sem chave nossa de IA em nenhum plano) — desenho de
   ativação que não trave quem comprou se o servidor cair.
4. **Paridade de exportação** com o editor (presets de legenda,
   gancho, silêncios, B-roll, compilado) migrando um a um.
5. **Atualização automática** (desenho acima) e página de download
   com requisitos mínimos honestos (Windows 10/11 64-bit, ~1 GB
   livre, PC fraco usa modelo base ou Groq).
6. Ícone final em alta resolução e textos legais (termos, LGPD —
   o motor não envia vídeo/áudio para nós; deixar isso explícito
   é argumento de venda).
