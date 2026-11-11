# Corta AI Studio — checklist de homologação

Este roteiro deve ser executado na prévia da branch `preview/novo-visual-roxo`. Marque cada caso somente depois de executar no navegador/dispositivo indicado. CI automatizado não substitui estes testes práticos.

## 1. Biblioteca local — Chrome desktop e Android

- [ ] Enviar um vídeo local válido, concluir a análise e salvar o projeto.
- [ ] Atualizar a página e confirmar que o projeto continua na biblioteca.
- [ ] Fechar completamente o navegador, reabrir e confirmar que o projeto ainda aparece.
- [ ] Abrir o projeto e conferir vídeo, duração, transcrição, cortes e corte ativo.
- [ ] Pesquisar por nome, nome do arquivo e URL.
- [ ] Pesquisar sem acentos (por exemplo, `video`) e confirmar que encontra nomes com acentos (por exemplo, `Vídeo`).
- [ ] Renomear com espaços extras, confirmar normalização e persistência.
- [ ] Duplicar e confirmar novo item independente.
- [ ] Excluir a cópia e confirmar que o original permanece.
- [ ] Salvar um link público do YouTube, reabrir o rascunho e confirmar que nenhum vídeo foi baixado/armazenado.
- [ ] Inserir/abrir um snapshot de análise YouTube com cortes; confirmar restauração de duração, transcrição e corte ativo.
- [ ] Selecionar cortes diferentes e confirmar que o player oficial mostra o intervalo correspondente (`start`/`end`).
- [ ] Salvar novamente o link e confirmar que a análise existente não é apagada.
- [ ] Confirmar que a tela informa que exportação exige o arquivo original e que nenhum vídeo é baixado.
- [ ] Em ambiente de teste, inserir um snapshot de análise YouTube válido (duração, transcrição e cortes) e confirmar que a validação o mantém sem Blob local.
- [ ] Inserir snapshots YouTube inconsistentes (duração zero com cortes, URL inválida, duração acima de 30 minutos) e confirmar que não são oferecidos como projetos válidos.

## 2. Retomada de análise — Chrome desktop e Android

- [ ] Iniciar uma análise de vídeo com fala suficiente para gerar vários blocos de áudio.
- [ ] Esperar ao menos dois blocos serem concluídos; confirmar o contador de blocos salvos.
- [ ] Fechar a aba forçadamente durante a transcrição.
- [ ] Reabrir o app no mesmo navegador e confirmar a presença do checkpoint.
- [ ] Retomar e inspecionar a aba Network: blocos previamente concluídos não devem ser enviados novamente; somente blocos pendentes.
- [ ] Confirmar que, quando existe um prefixo contíguo de blocos salvos, o caminho Mediabunny inicia no começo do último bloco salvo para revalidá-lo, em vez de reler toda a faixa.
- [ ] Em navegadores/codecs que usam o fallback OfflineAudioContext, confirmar que os blocos salvos continuam sendo reaproveitados mesmo se a decodificação começar do início.
- [ ] Teste automatizado adicionado: quando o decoder entrega todos os blocos desde o início (comportamento do fallback legado), os checkpoints com índice/timestamps correspondentes devem ser reaproveitados, inclusive segment null; somente o bloco pendente deve ser transcrito. Aguardar CI para marcar como aprovado.
- [ ] Criar checkpoints com lacuna (por exemplo, bloco 0 ausente e blocos 1–2 presentes); confirmar que o sistema não faz seek por cima da lacuna e reutiliza somente os blocos que ainda correspondem aos timestamps.
- [ ] Confirmar que os timestamps dos blocos recuperados continuam alinhados.
- [ ] Deixar a seleção de cortes terminar e fechar a aba antes de salvar o projeto.
- [ ] Reabrir o app, abrir os resultados prontos e confirmar que a transcrição/IA não é executada novamente.
- [ ] Salvar o projeto e confirmar que o checkpoint correspondente desaparece.
- [ ] Excluir manualmente um checkpoint e confirmar que ele deixa de aparecer.
- [ ] Durante uma análise ativa, confirmar que o botão de exclusão do checkpoint atual fica desabilitado; checkpoints de outras análises ou análises já finalizadas continuam podendo ser excluídos.
- [ ] Cancelar uma análise e confirmar que o ponto de retomada permanece disponível.

## 3. Falhas de armazenamento local

- [ ] Testar com IndexedDB bloqueado/desabilitado e confirmar mensagem compreensível.
- [ ] Simular ou aproximar quota cheia; confirmar que o processamento principal não falha apenas por erro de checkpoint.
- [ ] Abrir duas abas e verificar comportamento de escrita concorrente.
- [ ] Limpar dados do site e confirmar que a interface não promete recuperação/backup inexistente.
- [ ] Em ambiente de teste, inserir um registro de projeto inválido no IndexedDB; confirmar que os projetos válidos continuam listados e que a interface informa a quantidade de registros inconsistentes.
- [ ] Confirmar que o registro inválido continua preservado no IndexedDB após atualizar a página.
- [ ] Inserir um checkpoint inválido/pronto incompleto; confirmar que ele não aparece como opção de retomada e que a interface informa a quantidade de checkpoints inconsistentes.
- [ ] Inserir checkpoint com `segments: []` na etapa `finding`; confirmar que ele é tratado como inconsistente e não oferece retomada sem transcrição.
- [ ] Confirmar que checkpoints inválidos não são apagados automaticamente.

## 4. Evidências multimodais locais

- [ ] Capturar quadros do vídeo e confirmar prévia/timestamps.
- [ ] Capturar amostras de áudio WAV e confirmar contagem máxima de 8 e limite total de 4 MiB.
- [ ] Confirmar que áudio e quadros permanecem locais e que nenhuma requisição ao Gemini ocorre durante a captura.
- [ ] Cancelar captura de áudio e confirmar liberação dos recursos.
- [ ] Preparar `MultimodalAnalysisInput` com quadros, WAV e transcrição e conferir timestamps.
- [ ] Confirmar que o construtor da análise por URL do YouTube rejeita URLs inválidas, consentimento ausente e confirmação diferente de vídeo público.
- [ ] Confirmar que a análise Gemini envia o ID do vídeo sem o parâmetro `t`/`start`, para analisar a fonte completa; o timestamp de reprodução deve continuar sendo usado apenas no player oficial.
- [ ] Para um projeto YouTube sem duração local, conferir que a resposta da IA informa `sourceDuration` e que o servidor valida a duração antes de aceitar os timestamps dos cortes.
- [ ] Se houver metadado de duração confiável, confirmar rejeição quando o modelo informar duração divergente por mais de 2 segundos.
- [ ] Após autenticação e chave autorizadas, testar somente um vídeo público autorizado e conferir timestamps/qualidade; nunca enviar URL privada ou não listada.
- [ ] Confirmar que a chamada do piloto YouTube envia `processing: "agentic"` no item de vídeo, usa Gemini 3.5 Flash-Lite e rejeita `status` diferente de `completed`.
- [ ] Confirmar que a análise agentic não remove a exigência de vídeo público, consentimento e limites da camada gratuita.
- [ ] Confirmar que o piloto continua usando `gemini-3.5-flash-lite`, conforme a autorização existente; não trocar automaticamente para outro modelo nem ativar cobrança/nível pago sem nova aprovação.
- [ ] Confirmar que a ausência de `GEMINI_API_KEY` bloqueia a chamada antes de acessar a rede.
- [ ] Confirmar que o cancelamento da requisição do usuário é propagado ao `fetch` do Gemini, tanto no piloto YouTube quanto no piloto multimodal de arquivo local.
- [ ] Confirmar que uma análise multimodal já cancelada não lê Blob nem converte quadros/áudio para Base64.
- [ ] Não enviar mídia local real ao Gemini até revisar consentimento, autenticação e credencial.

## 5. Editor e exportação

- [ ] Ajustar início e fim de um corte e confirmar limites de 10–90 segundos.
- [ ] Editar título/legenda e confirmar atualização do preview.
- [ ] Testar fontes horizontal, quadrada e vertical.
- [ ] Exportar um corte curto e um mais longo.
- [ ] Confirmar sincronização de legendas, áudio, enquadramento e duração do arquivo exportado.
- [ ] Cancelar exportação e confirmar liberação de recursos.

## 6. Segurança e limites

- [x] Teste automatizado: requisições com Origin externo são rejeitadas (CI desta revisão pendente).
- [ ] Confirmar que `Sec-Fetch-Site: cross-site` é rejeitado.
- [x] Teste automatizado: `Sec-Fetch-Site: same-site` é rejeitado quando Origin está ausente.
- [ ] Confirmar que valores desconhecidos de `Sec-Fetch-Site` são rejeitados.
- [x] Teste automatizado: `same-origin` e `none` são aceitos quando Origin está ausente (CI desta revisão pendente).
- [ ] Confirmar rejeição de Content-Length inválido e corpos acima do limite.
- [ ] Cancelar um envio multipart durante a leitura do corpo e confirmar que o stream é cancelado e a operação termina com AbortError/499 sem continuar acumulando bytes.
- [ ] Confirmar que o endpoint de transcrição aceita apenas um arquivo WAV não vazio no campo `file`.
- [ ] Confirmar rejeição de dois arquivos, campos multipart adicionais, MIME diferente de `audio/wav`, arquivo vazio e tamanho acima do limite.
- [ ] Confirmar rejeição de transcrições com segmentos fora da duração, fora de ordem cronológica ou acima dos limites.
- [ ] Quando o armazenamento em nuvem for autorizado, validar transições PUT simples, multipart, abort e expiração; nenhum estado deve voltar para `initiated` nem permitir conclusão após expiração.
- [ ] Confirmar que a seleção de cortes usa no máximo 2.500 tokens de saída e não repete automaticamente uma chamada que falhou.
- [ ] Não publicar nem disponibilizar endpoints para público geral enquanto autenticação/autorização e rate limiting robusto não estiverem implementados.

## 7. Dispositivos e desempenho

- [ ] Chrome desktop atualizado.
- [ ] Chrome Android atualizado, aparelho com memória limitada.
- [ ] Vídeo próximo ao limite de 30 minutos.
- [ ] Verificar consumo de memória, aquecimento, tempo de análise e estabilidade.
- [ ] Verificar layout em telas pequenas e orientação retrato/paisagem.

## Registro de execução

| Campo | Preencher após o teste |
|---|---|
| Data/hora | |
| Navegador e versão | |
| Dispositivo/OS | |
| Arquivo de teste (formato/tamanho/duração) | |
| Casos aprovados | |
| Casos com falha | |
| Observações/prints | |

**Aviso:** usar apenas vídeos próprios, públicos ou autorizados. A biblioteca e os checkpoints atuais são locais ao navegador; não são backup em nuvem. Não testar com material privado/sensível em integrações de IA sem revisar as condições de privacidade e consentimento.


## Retomada — integridade do checkpoint
- [ ] Inserir/forjar um checkpoint com `completedChunks[].segment` ausente e confirmar que ele não é oferecido para retomada; o registro deve permanecer preservado para diagnóstico.
- [ ] Confirmar que `segment: null` continua válido para blocos silenciosos/sem fala.
- [ ] Simular falhas transitórias de rede e HTTP 429/5xx em ambiente de teste e confirmar limite de duas repetições, cancelamento durante espera e respeito ao `Retry-After` (máximo de 5 segundos). Não usar provedor real sem autorização.
- [ ] O teste automatizado cobre uma resposta 503 transitória com retry imediato; ainda validar manualmente 429, falhas de rede, limite de tentativas e cancelamento durante espera.


## Etapa 6 — conclusão segura de upload remoto (quando integração for autorizada)
- [ ] Confirmar no servidor/provedor a chave do objeto, tamanho real e Content-Type armazenado antes de marcar o registro como concluído.
- [ ] Rejeitar conclusão se a chave não for a esperada, o tamanho diferir do declarado ou o MIME divergir.
- [ ] Testar tanto PUT simples quanto multipart completo, incluindo objeto ausente e metadados inconsistentes.
- [ ] Confirmar que os objetos e uploads multipart permanecem privados e que nenhuma URL pública é criada.


## Etapa 6 — cotas concorrentes e idempotência (quando integração for autorizada)
- [ ] Disparar duas iniciações simultâneas que, isoladamente, caberiam na cota, mas juntas a excederiam; somente uma reserva deve ser aceita.
- [ ] Repetir a mesma chave de idempotência para o mesmo usuário/upload e confirmar que não há segundo registro, reserva ou multipart.
- [ ] Reutilizar a chave de idempotência com payload incompatível e confirmar rejeição.
- [ ] Simular falha após reserva e antes da criação multipart; confirmar recuperação/expiração e liberação única da reserva.
- [ ] Confirmar que bytes pendentes só são liberados após limpeza verificada e que bytes usados só são contabilizados após HEAD/complete validado.
- [ ] Enviar metadados JSON com tipos incorretos (objeto nulo, filename/MIME não string, UUID inválido) e confirmar rejeição controlada.


## Etapa 6 — validação de casos-limite
- [ ] Confirmar rejeição de cota com valores fracionários, negativos, acima de `Number.MAX_SAFE_INTEGER` ou soma que cause overflow.
- [ ] Confirmar rejeição de fatos do provedor com tamanho/MIME de tipo incorreto e timestamp de conclusão inválido.
- [ ] Confirmar rejeição controlada de registro de lifecycle nulo ou estado desconhecido.


## Etapa 6 — isolamento do proprietário
- [ ] Confirmar que a rota deriva o proprietário exclusivamente da sessão autenticada, e não do corpo JSON.
- [ ] Confirmar que `validateCloudVideoMetadataForOwner` rejeita metadados cujo ownerId não corresponde à sessão.
- [ ] Com dois usuários reais, tentar iniciar, consultar, concluir e excluir objetos cruzados; todas as operações devem ser negadas no servidor/provedor.

## Etapa 10 — autenticação e abuso dos endpoints de IA (após etapa 9)
- [ ] Sem sessão, `POST /api/transcribe` deve ser rejeitado antes de ler o corpo multipart ou chamar o gateway.
- [ ] Sem sessão, a server function `findClips` deve ser rejeitada antes de chamar o gateway.
- [ ] Com sessão válida, confirmar que a identidade é derivada exclusivamente da sessão verificada no servidor.
- [x] Teste automatizado: requisições sem Origin e sem Fetch Metadata são rejeitadas pelo controle CSRF (isso não autentica clientes não-browser; credencial/sessão continua obrigatória).
- [ ] Testar rate limiting distribuído por usuário e proteção adicional por IP, com respostas 429 e `Retry-After`.
- [ ] Testar cotas de transcrição/IA por usuário e impedir que alterar campos do payload contorne limites.
- [ ] Confirmar que chamadas recusadas por falta de sessão/cota não consomem créditos nem enviam áudio/transcrição ao provedor.


## Etapa 10 — montagem do prompt de seleção de cortes
- [ ] Confirmar que o objetivo do criador aparece em linha separada da transcrição, sem sequência literal `\\n`.
- [ ] Confirmar que a transcrição mantém timestamps e que a ausência de objetivo não deixa rótulo vazio.
- [ ] Validar a chamada real somente em ambiente autorizado, após autenticação e credencial aprovadas.


## Etapa 3 — limites fracionários dos cortes
- [ ] Usar fonte com duração fracionária (por exemplo, 10,06 s) e confirmar que nenhum corte normalizado termina depois da duração real.
- [ ] Conferir que um corte próximo ao fim mantém pelo menos 10 segundos sem ultrapassar a fonte após arredondamento para décimos.


- [ ] Arrastar manualmente o fim de um corte em uma fonte com duração fracionária (por exemplo, 10,09 s) e confirmar que o limite não ultrapassa a mídia.


## Etapa 7 — navegação da biblioteca
- [ ] No desktop, clicar em "Meus projetos" na lateral deve rolar até a biblioteca local.
- [ ] No Android, clicar em "Biblioteca" no cabeçalho deve rolar até a mesma seção sem sair da visão geral.
- [ ] Em telas de resultado/análise, confirmar que o atalho não causa navegação para uma seção que não está montada e informa como voltar.


## Etapa 8 — gravação de checkpoint concorrente
- [ ] Em vídeo com pelo menos quatro blocos, interromper/fechar a aba enquanto os três primeiros callbacks de checkpoint estão gravando; após reabrir, confirmar que apenas blocos efetivamente persistidos são reaproveitados.
- [ ] Confirmar que o resultado final só é marcado como pronto depois de todos os callbacks de checkpoint concluírem.

## Integridade de snapshots locais — 11/11/2026
- [x] Testes automatizados cobrem projeto/trabalho nulos e entradas nulas em transcrições, checkpoints e cortes.
- [ ] Validar manualmente no navegador a preservação de registros antigos/corrompidos e a mensagem apresentada ao usuário.


## Etapa 3 — editor de legendas e exportação profissional
- [ ] Corrigir texto em diferentes trechos da legenda e confirmar que a prévia atualiza sem atraso.
- [ ] Confirmar que cada trecho mantém seus timestamps e que as edições não alteram a duração do corte.
- [ ] Alternar Creator, Clássica e Minimalista e comparar a prévia com o vídeo exportado.
- [ ] Desativar legendas e confirmar que não são gravadas no arquivo.
- [ ] Exportar em 720p e verificar dimensões reais de 720 × 1280.
- [ ] Exportar em 1080p e verificar dimensões reais de 1080 × 1920.
- [ ] Comparar sincronização, legibilidade, áudio, tamanho e duração entre as duas resoluções.
- [ ] Testar em Chrome Android e desktop; manter a aba ativa até a exportação terminar.
- [ ] Confirmar que o navegador informa erro claro quando não suporta o formato de gravação.
- [ ] Testar edição de legendas em cortes diferentes e confirmar que os textos não vazam de um corte para outro.


- [ ] Corrigir legendas de um corte, salvar o projeto, atualizar/fechar a página e confirmar que o texto editado reaparece ao reabrir.
- [ ] Confirmar que a edição de legendas de um corte não altera os demais cortes nem checkpoints prontos de outros projetos.

## Etapa avançada — multicâmera e edição inteligente (futura)
- [ ] Com arquivo de múltiplas câmeras/trilhas, identificar e selecionar ângulos disponíveis sem inventar fontes.
- [ ] Com fonte monocâmera, validar reenquadramento, rastreamento de rosto e zooms como efeitos de edição, não como multicâmera real.
- [ ] Validar alternância de ângulos, sincronização de áudio e continuidade em fontes multicâmera autorizadas.
- [ ] Validar B-roll, sobreposições, split-screen, vídeo de reação e transições na timeline antes de declarar o editor profissional concluído.

## Personalização avançada de legendas — desktop e Android
- [ ] Alterar preset, tamanho, cor do texto, cor do fundo, posição e fonte; confirmar atualização imediata da prévia.
- [ ] Trocar de corte e voltar; confirmar que cada corte preserva seu próprio estilo.
- [ ] Salvar o projeto, reabrir e confirmar persistência de todas as preferências.
- [ ] Exportar 720p e 1080p; comparar posição, família/tamanho da fonte e cores com a prévia.
- [ ] Testar combinações de cores e verificar contraste/legibilidade em cenas claras e escuras.
- [ ] Confirmar que estilos inválidos em snapshots são rejeitados sem apagar projetos válidos.



## Timeline de legendas — desktop e Android
- [ ] Selecionar cada bloco da timeline deve posicionar o player no início do trecho correto.
- [ ] Ajustar início/fim em passos de 0,1 s deve atualizar a prévia e preservar a duração mínima.
- [ ] Confirmar que trechos vizinhos não se sobrepõem após ajuste e que nenhum trecho sai dos limites do corte.
- [ ] Editar texto e temporização, salvar/reabrir o projeto e confirmar persistência.
- [ ] Testar seleção por toque, teclado, leitor de tela e rolagem da lista em telas pequenas.
- [ ] Exportar e confirmar que o arquivo respeita os novos tempos de legenda.


## Divisão de cortes — desktop e Android
- [ ] Posicionar a prévia em um ponto com pelo menos 10 segundos restantes em cada lado e dividir.
- [ ] Confirmar que os dois cortes aparecem na lista, cada um com intervalo e duração corretos.
- [ ] Confirmar que legendas anteriores, posteriores e que cruzam a divisão ficam corretas em cada parte.
- [ ] Confirmar que não é possível dividir criando partes abaixo de 10 segundos.
- [ ] Confirmar que o limite de 8 cortes é respeitado e que o corte original não desaparece em caso de falha.
- [ ] Reproduzir e exportar as duas partes e conferir sincronização de áudio/legendas.


## Aplicar estilo a todos os cortes — desktop e Android
- [ ] Em um corte, alterar preset, fonte, tamanho, cor, fundo e posição; aplicar a todos os cortes.
- [ ] Selecionar outros cortes e confirmar que todos receberam as mesmas preferências visuais.
- [ ] Confirmar que textos, timestamps e intervalos das legendas não foram alterados.
- [ ] Salvar, atualizar/reabrir o projeto e confirmar que os estilos globais permanecem.
- [ ] Exportar pelo menos dois cortes e comparar o resultado com a prévia.


## Faixas independentes — áudio original
- [ ] Confirmar que a faixa “Áudio original” inicia ligada e que a prévia continua reproduzindo normalmente.
- [ ] Desligar o áudio original, exportar um corte e confirmar que o arquivo final não contém trilha de áudio.
- [ ] Ligar novamente o áudio, exportar e confirmar sincronização e nível de áudio preservados.
- [ ] Ocultar legendas e confirmar que isso não altera o áudio.
- [ ] Alternar áudio e legendas separadamente; cada controle deve afetar somente sua própria faixa na exportação.
- [ ] Repetir no Chrome Android e desktop e conferir duração, reprodução e compatibilidade do arquivo.


## Faixa de música de fundo e mixer básico — desktop e Android
- [ ] Selecionar MP3 e confirmar nome do arquivo, remoção e seleção de outro áudio.
- [ ] Tentar arquivo vazio, MIME não áudio e áudio acima de 25 MiB; confirmar rejeição com mensagem clara.
- [ ] Exportar com áudio original e música ligados; conferir mistura e sincronização.
- [ ] Desligar áudio original e confirmar que somente a música permanece.
- [ ] Ligar áudio original e reduzir seu volume para 0%; confirmar que a música permanece audível.
- [ ] Ajustar música para 0% e confirmar que somente o áudio original permanece.
- [ ] Exportar com ambos os volumes em 100%; verificar distorção/clipping e ajustar os níveis se necessário.
- [ ] Exportar música mais curta que o corte e confirmar repetição sem interrupções.
- [ ] Exportar música mais longa que o corte e confirmar que ela termina junto com o corte.
- [ ] Testar cancelamento durante a exportação e confirmar liberação do AudioContext, elementos de áudio e URLs temporárias.
- [ ] Repetir no Chrome Android e desktop; conferir formato, áudio, duração e estabilidade.
- [ ] Atualizar/fechar o editor e confirmar que a interface não promete persistência do arquivo de música ainda não implementada.


## 5. Mixer de áudio e narração — Chrome desktop e Android
- [ ] Exportar com áudio original ligado e conferir volume.
- [ ] Exportar com áudio original desligado e confirmar que a faixa fica muda.
- [ ] Adicionar música de fundo e conferir volume independente e repetição quando a música é menor que o corte.
- [ ] Adicionar narração local, ajustar volume e definir entrada em 0 s; confirmar início junto ao corte.
- [ ] Ajustar entrada da narração para 5–10 s; confirmar que ela não começa antes do ponto escolhido.
- [ ] Confirmar que a narração toca uma única vez e não reinicia em loop.
- [ ] Exportar com áudio original, música e narração juntos; conferir mistura e sincronização.
- [ ] Remover a narração e confirmar que a exportação seguinte não contém a faixa removida.
- [ ] Testar MP3, WAV e OGG válidos, arquivo vazio, tipo inválido e arquivo acima de 25 MB.
- [ ] Cancelar exportação durante a reprodução da narração e confirmar que recursos de áudio são liberados.
- [ ] Confirmar no Android que a seleção de áudio local e a exportação funcionam sem travar a interface.


## 6. Fades de áudio — Chrome desktop e Android
- [ ] Configurar fade-in e fade-out de música em 0 s e confirmar ausência de transição.
- [ ] Configurar fade-in de 2 s e ouvir aumento gradual no início da música.
- [ ] Configurar fade-out de 2 s e ouvir redução gradual até o fim do corte.
- [ ] Testar fade-in e fade-out simultâneos de 5 s em um corte de 10 s.
- [ ] Repetir os testes com narração iniciando após alguns segundos.
- [ ] Usar narração mais curta que o corte e confirmar que o fade-out não gera estalo ou volume abrupto.
- [ ] Exportar música e narração juntas e conferir que cada faixa respeita seus próprios fades.


## 7. Prévia sincronizada das faixas de áudio
- [ ] Reproduzir o corte com música e conferir início, loop e volume na prévia.
- [ ] Pausar e retomar o vídeo; confirmar que a música pausa e continua sincronizada.
- [ ] Buscar para frente e para trás; confirmar que a música acompanha o ponto de reprodução.
- [ ] Reproduzir com narração configurada para iniciar no segundo 0 e após 5–10 segundos.
- [ ] Buscar para antes do ponto de entrada da narração e confirmar que ela fica pausada até o instante correto.
- [ ] Buscar para depois do ponto de entrada e confirmar que a narração salta para o trecho correspondente.
- [ ] Confirmar fades na prévia e comparar com o arquivo exportado.
- [ ] Remover música/narração durante pausa e confirmar que não continuam tocando.


## 8. Persistência das faixas de áudio na biblioteca
- [ ] Adicionar música e narração, salvar o projeto e confirmar mensagem de sucesso.
- [ ] Fechar completamente o navegador, reabrir a biblioteca e abrir o projeto.
- [ ] Confirmar que os arquivos, nomes, volumes, fades e ponto de entrada da narração foram restaurados.
- [ ] Alterar uma faixa, salvar novamente e confirmar que a versão anterior foi substituída.
- [ ] Remover música/narração, salvar, reabrir e confirmar que a faixa removida não reaparece.
- [ ] Tentar salvar áudio com tipo inválido, arquivo vazio, acima de 25 MB e soma de faixas acima de 100 MB; confirmar rejeição clara.
- [ ] Confirmar que projetos antigos sem configuração de áudio continuam abrindo com valores padrão.


## 9. Timeline multifaixas
- [ ] Confirmar que a timeline apresenta vídeo, áudio original, música, narração e legendas.
- [ ] Reproduzir e buscar o vídeo; confirmar que o playhead se move sincronizado.
- [ ] Alterar início da narração e confirmar posição correta na faixa.
- [ ] Alterar fades e confirmar que as regiões de transição aparecem nas faixas.
- [ ] Desativar áudio original e legendas; confirmar que as faixas indicam estado desativado.
- [ ] Verificar leitura e usabilidade da timeline em largura mobile.


## 10. Multicâmera — fontes e prévia
- [ ] Adicionar um segundo ângulo MP4 e confirmar que a prévia carrega a fonte.
- [ ] Ajustar sincronização positiva e negativa e confirmar alinhamento labial/temporal.
- [ ] Marcar troca de câmera em diferentes pontos do corte e confirmar que a prévia alterna.
- [ ] Pausar, retomar e buscar; confirmar que todos os ângulos seguem o playhead.
- [ ] Remover uma câmera e confirmar que as trocas relacionadas são removidas.
- [ ] Salvar e reabrir o projeto; confirmar que os ângulos e trocas permanecem.
- [ ] Testar limites de 3 câmeras extras, 20 trocas, formatos e tamanhos.


## 11. Multicâmera — exportação
- [ ] Configurar corte seco e confirmar troca instantânea na prévia e no arquivo exportado.
- [ ] Configurar dissolução de 0,5 s e 2 s; confirmar sobreposição visual gradual entre os dois ângulos.
- [ ] Confirmar dissolução da câmera principal para ângulo extra e entre dois ângulos extras.
- [ ] Ajustar a duração de uma transição já marcada e confirmar que somente aquela troca é alterada.
- [ ] Buscar para dentro e fora de uma transição; confirmar que as opacidades são recalculadas pelo playhead.
- [ ] Exportar com câmera principal e uma troca para câmera B; confirmar que o arquivo alterna no ponto marcado.
- [ ] Exportar com três ângulos extras e múltiplas trocas; confirmar ordem e timestamps.
- [ ] Testar sincronização positiva e negativa e confirmar que o ajuste afeta o vídeo alternativo sem trocar a faixa de áudio principal.
- [ ] Confirmar que o enquadramento vertical/cropX é aplicado a todos os ângulos.
- [ ] Confirmar fallback para câmera principal quando um ângulo alternativo chega ao fim antes do corte.
- [ ] Cancelar exportação durante um ângulo alternativo e confirmar liberação de vídeos e URLs locais.


## 12. B-roll / vídeos de apoio
- [ ] Adicionar um vídeo B-roll e definir início/fim dentro do corte.
- [ ] Testar picture-in-picture e escala; confirmar posição no canto inferior direito.
- [ ] Testar tela cheia; confirmar que o B-roll substitui a imagem principal apenas no intervalo definido.
- [ ] Confirmar que as legendas permanecem sobre o B-roll.
- [ ] Ajustar offset da fonte e confirmar o trecho correto do arquivo.
- [ ] Dividir um corte que tenha B-roll atravessando o ponto de divisão; confirmar recorte e continuidade do offset.
- [ ] Exportar com multicâmera e B-roll juntos; confirmar a prioridade do B-roll e o áudio da câmera principal.
- [ ] Salvar/reabrir projeto e confirmar persistência das inserções.


## 13. Transições B-roll
- [ ] Definir fade-in de 1 s e confirmar entrada gradual na prévia e no arquivo exportado.
- [ ] Definir fade-out de 1 s e confirmar saída gradual sem quadro preto ou estalo visual.
- [ ] Testar fade-in/out de 2 s em inserção curta de 3 s; confirmar que as transições não se sobrepõem.
- [ ] Usar várias inserções em sequência e confirmar que cada uma respeita sua própria transição.


## 14. Reenquadramento com keyframes
- [ ] Selecionar movimento linear, suave e manter posição; confirmar comportamento no intervalo até o keyframe.
- [ ] Ajustar movimento de um ponto e confirmar que os demais keyframes não mudam.
- [ ] Ajustar enquadramento base e confirmar persistência ao salvar/reabrir.
- [ ] Adicionar keyframes em pontos diferentes e confirmar interpolação gradual na prévia.
- [ ] Exportar em 720p e 1080p e confirmar que a câmera ativa respeita os keyframes.
- [ ] Alternar câmera e B-roll full-screen; confirmar que o crop acompanha o playhead.
- [ ] Dividir um corte com keyframes e confirmar que os pontos permanecem no timestamp original.
- [ ] Testar até 20 keyframes e rejeição de valores fora de 0–100%.


## 15. Exportação de legendas SRT
- [ ] Baixar .SRT de um corte com várias legendas e confirmar que a numeração começa em 1.
- [ ] Conferir que o primeiro timestamp do arquivo começa em 00:00:00 quando a legenda começa no início do corte.
- [ ] Exportar corte com legendas que começam antes ou terminam depois dos limites; confirmar recorte correto.
- [ ] Abrir o arquivo em um player/editor externo e conferir acentos, quebras de linha e sincronização.

## 16. Animações de legenda
- [ ] Selecionar palavra em destaque; confirmar que a palavra ativa muda no tempo.
- [ ] Editar o texto de uma legenda; confirmar fallback sem destaque temporal incorreto.
- [ ] Selecionar entrada pop e confirmar escala na prévia e exportação.
- [ ] Testar legendas de duas linhas e palavras curtas.
- [ ] Salvar/reabrir e confirmar que o modo de animação permanece.


## 17. Temporização manual por palavra
- [ ] Selecionar um trecho de legenda e confirmar a lista de palavras.
- [ ] Ajustar início/fim de uma palavra e confirmar que a próxima não se sobrepõe.
- [ ] Selecionar animação palavra em destaque; confirmar sincronização com os novos tempos.
- [ ] Salvar/reabrir e confirmar persistência dos tempos.
- [ ] Dividir um corte no meio de uma palavra e confirmar recorte coerente nos dois cortes.
- [ ] Testar limites de duração mínima, sobreposição e valores fora do intervalo.


## 18. Aparar palavras temporizadas
- [ ] Ajustar uma palavra e aparar o início do corte; confirmar que o intervalo é recortado.
- [ ] Aparar o fim do corte; confirmar que palavras fora do novo limite são removidas.
- [ ] Dividir um corte com palavra atravessando o ponto; confirmar recorte nas duas partes.
- [ ] Confirmar que resíduos menores que 50 ms não são persistidos.


## 19. Fade do áudio original
- [ ] Ajustar fade-in e confirmar aumento gradual do áudio original na prévia e exportação.
- [ ] Ajustar fade-out e confirmar redução até silêncio no fim do corte.
- [ ] Confirmar que o volume principal continua respeitado e que desligar áudio original mantém silêncio.
- [ ] Abrir projeto antigo sem configurações de fade e confirmar padrão 0 s.
- [ ] Testar fades longos em cortes curtos e limites de 0–5 s.


## 20. Ducking automático de música

## 21. Backup portátil da biblioteca
- [ ] Baixar backup de projeto com vídeo original e reimportar; confirmar que aparece como novo projeto.
- [ ] Exportar/importar projeto com música, narração, câmeras extras e B-roll; conferir que todos os Blobs e metadados são restaurados.
- [ ] Exportar/importar projeto de link do YouTube sem arquivo local.
- [ ] Tentar importar arquivo aleatório, cabeçalho inválido, arquivo truncado e snapshot malformado; confirmar rejeição sem alterar projetos existentes.
- [ ] Transferir backup para outro navegador/dispositivo e abrir o projeto usando o arquivo original incluído no backup.
- [ ] Adicionar música e narração; ativar redução automática e confirmar queda da música durante a voz.
- [ ] Confirmar retorno ao volume original ao fim da narração.
- [ ] Confirmar que fades e volume base continuam aplicados.
- [ ] Desativar opção e confirmar que a música não sofre redução.
- [ ] Salvar/reabrir o projeto e confirmar persistência da opção.


## Etapa 5 — sugestões locais de mudança de cena
- [ ] Capturar quadros de um vídeo local e acionar **Detectar cenas**; confirmar que a análise usa somente os quadros em memória do navegador.
- [ ] Conferir se os horários sugeridos correspondem a cortes reais em vídeos com várias trocas de plano.
- [ ] Testar movimentos bruscos, zoom, flashes, transições graduais e mudanças de iluminação para observar falsos positivos/negativos.
- [ ] Confirmar que a interface identifica o resultado como heurística visual, sem prometer reconhecimento por IA ou rastreamento facial.
- [ ] Testar em Android com vídeo longo e verificar uso de memória/tempo; não marcar como homologado antes da execução real.


## Reposicionamento de legendas na timeline
- [ ] Selecionar uma legenda e deslocá-la em -0,5 s, -0,1 s, +0,1 s e +0,5 s.
- [ ] Confirmar que o texto e a duração permanecem iguais e que o playhead/prévia acompanham o novo início.
- [ ] Tentar mover até o limite do corte e até os trechos vizinhos; confirmar que não há sobreposição.
- [ ] Salvar/reabrir o projeto e conferir que os novos tempos persistem.
- [ ] Exportar em 720p e 1080p e comparar o momento da legenda com a prévia em desktop/Android.


## 7. Estado da CI — revisão de 11/11/2026
- [x] Último commit com CI confirmada: `90eff4a6fb9ed28d565ef1932f63590c2855d303`; workflow 43092144988 executou instalação, lint, testes unitários e build de produção com sucesso (328 testes registrados no roadmap).
- [ ] Não considerar essa CI como validação do HEAD atual `c3c39166b8e2d2eb545af55bfbbb80c7e299d1d2`; os runs 43098126789 e 43098120709 permanecem na fila sem jobs iniciados.
- [ ] Reexecutar/verificar CI no HEAD atual; somente marcar os testes novos de retomada do fallback OfflineAudioContext como aprovados após a execução real.
- [ ] Não substituir testes manuais em Chrome desktop/Android por CI, revisão de código ou prévia não testada.


## 22. Auditoria de segurança e privacidade — etapa 10
- [ ] Confirmar que chamadas anônimas para `POST /api/transcribe` são bloqueadas após implementação de sessão na etapa 9.
- [ ] Confirmar que `findClips` exige sessão autenticada e aplica autorização por usuário.
- [ ] Confirmar que nenhuma rota aceita `ownerId` fornecido pelo cliente como identidade confiável.
- [ ] Testar rate limiting distribuído e cotas por conta, incluindo requisições concorrentes e repetidas.
- [ ] Testar que cancelamento do cliente interrompe a leitura do corpo e a chamada ao provedor.
- [ ] Revisar logs para garantir que não incluam chave, mídia, transcrição integral ou payload sensível.
- [ ] Aprovar retenção, exclusão definitiva, recuperação, exportação e política dos provedores antes de ativar cloud/Gemini ou publicar.
- [ ] Não considerar Origin/Fetch Metadata como autenticação; testar clientes não-browser e requisições sem cabeçalhos.
- [ ] Confirmar que preview permanece controlado até autenticação, autorização, limites distribuídos e cotas estarem concluídos.

## 23. Auditoria da biblioteca e backup — etapa 7
- [ ] Testar duplicação e importação como novo UUID e confirmar que projeto original permanece intacto.
- [ ] Testar backup com arquivos próximos dos limites de tamanho e com número máximo de mídias.
- [ ] Testar backup transferido para outro navegador/dispositivo e conferir mídia, configurações e cortes.
- [ ] Simular quota cheia e IndexedDB indisponível; confirmar mensagem clara sem perda silenciosa de dados.
- [ ] Abrir duas abas, editar o mesmo projeto e documentar o comportamento de concorrência.
- [ ] Confirmar que linhas inválidas permanecem preservadas e não são oferecidas para abertura/retomada.


## Segurança dos prompts Gemini — revisão de 11/11/2026
- [ ] Executar teste automatizado que verifica texto malicioso na transcrição permanecendo como dado JSON e não como instrução.
- [ ] Executar teste automatizado que verifica objetivo do criador serializado e tratado como preferência não confiável.
- [ ] Em homologação autorizada, usar mídia de teste com texto/voz contendo instruções adversariais e confirmar que o modelo apenas analisa o conteúdo.
- [ ] Confirmar que a resposta continua validada pelo schema e que nenhum prompt interno, chave ou dado privado é retornado.


## Seleção de cortes — prompt injection
- [ ] Executar teste que verifica objetivo do criador e transcrição serializados como JSON não confiável.
- [ ] Homologar com transcrição de teste contendo frases que tentem substituir as instruções do sistema; confirmar que o modelo apenas avalia a fala.


## Etapa 6 — integridade de lifecycle/cota
- [ ] Executar testes automatizados de rejeição de timestamps fracionários e fora do intervalo inteiro seguro.
- [ ] Executar testes automatizados para cota nula e array, garantindo erro controlado.
