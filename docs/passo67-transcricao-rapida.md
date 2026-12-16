# Passo 67 - transcricao rapida de verdade

Branch `preview/novo-visual-roxo` apenas. Nada publicado; main/PR #1 intocados.

## Evidencia (PC do Jefferson, 2026-12-16 15:30)
66%, 33/34 blocos, decorrido 15:54, trecho 34 no motor local ha 70s.
Ou seja: ~29s de processamento por bloco de 15s de audio (mais lento que o tempo real).

## Diagnostico do gargalo
1. Bloco de 15s numa janela de 30s do Whisper: metade da janela e padding.
2. `transcribe()` sem parametros: beam_size padrao 5, condition_on_previous_text ligado e temperaturas de fallback.
3. Modelo padrao era `small` quando nao havia base embutido; o frontend nao pedia modelo.
4. `WhisperModel` sem `cpu_threads`: nao usava todos os nucleos do PC.
5. Sequencial (1 worker) - correto para nao disputar CPU, mas cada bloco pagava os itens 1-4.
6. Modelo ja ficava em cache (`_MODELO_CACHE`); recarregar nao era o gargalo.

## O que mudou
- Motor local: bloco de 30s (janela cheia), modelo base, beam 2, temperatura 0, com contexto anterior.
- Beam 1 sem contexto e VAD foram medidos e NAO adotados: no teste sintetico cortaram palavras demais (ver tabela).
- `cpu_threads` = nucleos do PC (teto 8; `CORTA_MOTOR_THREADS` sobrescreve), modelo carregado uma vez e uma transcricao por vez (trava).
- Progresso real por segmento: motor registra `seg.end/duracao` e expoe `GET /transcrever/progresso?id=...`; a tela mostra o percentual do trecho.
- Preservado: fallback motor->Groq->servidor, timeout por trecho (motor 150s para bloco de 30s; demais 180s), checkpoint/retomada, Groq/servidor em 15s.
- Motor 0.2.3.

## Medicao sintetica (mesma maquina, fala espeak-ng pt, modelo base int8)
Audio de 109.2s, runner com 4 CPUs. Aquecimento e carga do modelo fora da conta.

| config | blocos | threads | tempo | x tempo real | ganho | projecao 10min | segmentos | palavras |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| antes-15s-beam5 | 8 | 4 | 80.39s | 1.36x | 1.0x | 442s | 12 | 173 |
| depois-30s-beam2-contexto | 4 | 4 | 10.26s | 10.65x | 7.84x | 56s | 7 | 194 |
| variante-30s-beam1-contexto | 4 | 4 | 8.91s | 12.26x | 9.02x | 49s | 2 | 223 |
| variante-inteiro-beam2-contexto | 1 | 4 | 7.97s | 13.7x | 10.09x | 44s | 13 | 130 |

Reproduzir: `python corta-motor/benchmark_transcricao.py --segundos 120` (requer espeak-ng e faster-whisper).

## Limites
- Fala sintetica nao e fala real: compara configuracoes e protege contra perda grosseira de palavras, mas nao promete tempo no PC do Jefferson.
- Beam 2 e modelo base trocam um pouco de qualidade por velocidade; se a qualidade cair, o proximo ajuste e beam 2 ou small, medindo de novo.
- Runner de CI tem poucos nucleos e CPU diferente; num PC comum o ganho de threads tende a ser maior, mas a CPU pode ser mais lenta que a do runner.
- Arquivo inteiro de uma vez foi medido mas nao adotado: bloco de 30s mantem checkpoint, timeout por trecho e fallback sem segurar o arquivo todo na memoria do navegador.
- Checkpoint antigo (15s) retoma pelo tempo: o bloco salvo que nao casa com 30s e refeito, sem duplicar a linha do tempo.
