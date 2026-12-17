# Roteiro de homologação manual — Corta AI Studio

Este roteiro registra evidências práticas que a CI automatizada não consegue fornecer. Execute primeiro no preview, sem publicar e sem mesclar o PR. Use arquivos de teste próprios, não confidenciais e com autorização de uso.

## Registro da execução

- Data/hora:
- URL/commit testado:
- Dispositivo:
- Sistema operacional/versão:
- Navegador/versão:
- Tamanho e duração do vídeo de teste:
- Resultado geral: PENDENTE / APROVADO / FALHOU
- Observações:

## A. Entrada e biblioteca local — etapas 4 e 7

1. Abra o preview e importe um vídeo MP4/WebM de teste com até 30 minutos e 600 MiB.
2. Confirme que a prévia abre, duração e nome do arquivo são exibidos e que a análise local pode ser iniciada.
3. Salve o projeto, volte à visão geral e reabra-o.
4. Renomeie, pesquise com e sem acentos, duplique e exclua somente a cópia de teste.
5. Confirme que a cópia tem novo identificador e preserva os anexos.
6. Exporte um backup `.corta`, importe-o e confirme que surge como novo projeto sem sobrescrever o original.
7. Transfira uma cópia do backup para outro navegador/dispositivo e repita a importação.

**Aprovação:** nenhum projeto ou anexo desaparece inesperadamente; a importação preserva vídeo, câmeras, B-roll, música, narração, legendas e metadados.

## B. IndexedDB, quota e retomada — etapas 7 e 8

1. Inicie uma análise de vídeo suficientemente longo para gerar vários checkpoints.
2. Aguarde alguns blocos concluídos e feche a aba abruptamente durante o processamento.
3. Reabra o preview e confirme que o trabalho aparece como interrompido/retomável.
4. Retome e verifique que blocos já concluídos não são enviados novamente; observe se o último bloco é revalidado por timestamp.
5. Repita em um navegador com pouco espaço disponível, sem apagar dados de produção. Registre a mensagem apresentada quando a quota impedir uma gravação.
6. Com uma segunda aba do mesmo preview aberta, tente retomar ou excluir o mesmo trabalho enquanto a primeira aba o processa.
7. Feche abruptamente a aba proprietária do lock e confirme que o navegador libera o trabalho para retomada.
8. Repita com a API IndexedDB indisponível, se houver um perfil de teste isolado, e confirme mensagem clara sem perda silenciosa de dados.

**Aprovação:** checkpoints válidos são reutilizados; nenhum trabalho incompleto aparece como pronto; a segunda aba não executa nem exclui o mesmo trabalho; erros de armazenamento são informados.

## C. Editor, timeline e legendas — etapa 3

1. Abra um corte com várias legendas.
2. Clique em um bloco na timeline e confirme que a prévia navega ao início do trecho.
3. Arraste um bloco para a esquerda e para a direita com mouse; repita com toque no Android.
4. Confirme que a duração da legenda é preservada e que o bloco não ultrapassa o corte nem invade trechos vizinhos.
5. Com o bloco selecionado, use ←/→ (0,1 s) e Shift + ←/→ (0,5 s).
6. Edite o texto, início e fim; confirme atualização na prévia.
7. Teste rolagem vertical da tela ao redor da timeline e confirme que o arraste horizontal não prende a página.
8. Salve e reabra o projeto para confirmar persistência das edições.

**Aprovação:** mouse, toque e teclado funcionam; não há sobreposição; prévia e dados salvos refletem os ajustes.

## D. Exportação audiovisual — etapa 3

1. Exporte o mesmo corte em 720p e 1080p.
2. Confirme que o arquivo tem proporção vertical 9:16 e duração esperada.
3. Compare áudio original ligado/desligado, música, narração, fades e ducking.
4. Compare legendas gravadas no vídeo e arquivo SRT; verifique acentos, quebras de linha e timestamps relativos.
5. Repita em um dispositivo Android e em desktop, registrando tempo de exportação, falhas, aquecimento e memória aparente.
6. Cancele uma exportação em andamento e confirme que a interface retorna a um estado utilizável.

**Aprovação:** o arquivo abre em reprodutor independente, áudio está sincronizado, legendas e enquadramento correspondem à prévia e a resolução escolhida é respeitada.

## E. Multicâmera e B-roll — etapa 3

1. Use duas ou mais gravações reais do mesmo evento, com autorização de uso.
2. Adicione fontes de câmera, ajuste offsets e crie trocas com corte seco e dissolução.
3. Reproduza o preview e verifique sincronização labial em diferentes pontos.
4. Adicione B-roll em picture-in-picture e tela cheia, com fade-in/fade-out.
5. Exporte e compare o resultado com o preview, incluindo áudio principal e legendas.
6. Repita com fontes de proporções e durações diferentes.

**Aprovação:** troca de ângulo, dissoluções, B-roll, áudio principal e legendas permanecem sincronizados. Não considerar multicâmera validada com uma única fonte.

## F. Navegadores e evidências

Execute ao menos:
- Chrome desktop atualizado.
- Chrome Android atualizado.
- Firefox e Safari, se forem navegadores oficialmente pretendidos para suporte.

Para cada falha, anote passo, navegador, dispositivo, tamanho/duração do arquivo e mensagem observada. Não inclua chaves, tokens, dados pessoais ou mídia privada no relatório.

## Limites desta homologação

- CI verde valida lint, testes automatizados e build; não substitui estes ensaios.
- Análise multimodal Gemini, nuvem R2, login e publicação continuam fora do escopo até credenciais, consentimento, decisões e autorizações explícitas.
- Não usar arquivos privados em qualquer integração externa ainda não autorizada.


### C.1 Ajuste de extremidades na timeline de legendas
1. Selecione um corte com pelo menos três legendas e abra a timeline.
2. Arraste a alça esquerda de um bloco para a direita e para a esquerda; confirme que apenas o início muda.
3. Arraste a alça direita; confirme que apenas o fim muda.
4. Tente atravessar a legenda vizinha e os limites do corte; o bloco deve parar antes de sobrepor ou sair do corte.
5. Repita com bloco curto (0,1–0,2 s), tela estreita e toque em Android; confirme que o centro ainda move o bloco e que a rolagem da página continua utilizável fora das alças.
6. Salve/reabra o projeto e confira os tempos e a prévia/exportação.
**Aprovação:** extremidades ajustam somente o limite correspondente, sem sobreposição, sem duração inferior a 0,1 s e com persistência correta. Registre dispositivo/navegador; não marque como aprovado sem executar.


## B-roll simultâneo — homologação visual
- [ ] Criar dois PIP simultâneos e confirmar que aparecem empilhados sem se cobrirem.
- [ ] Combinar um B-roll em tela cheia com um PIP e confirmar a ordem das camadas na prévia e no arquivo exportado.
- [ ] Testar três fontes simultâneas, fades de entrada/saída, sincronização e desempenho em 720p e 1080p.
- [ ] Repetir em Chrome desktop e Chrome Android; registrar resolução, duração, formato e eventuais quedas de quadros.


## B-roll — validação da duração da fonte
- [ ] Selecionar um arquivo B-roll mais curto que a duração configurada e confirmar que a exportação interrompe com mensagem clara, sem gerar um vídeo parcialmente composto.
- [ ] Ajustar o fim ou deslocamento da origem e confirmar que a exportação volta a ser permitida.


## Dividir e aparar cortes com camadas avançadas
- [ ] Criar um corte com duas câmeras e uma dissolução que atravesse o ponto de divisão; dividir e confirmar que a primeira parte conclui a dissolução e a segunda começa na câmera ativa.
- [ ] Dividir durante movimento linear de crop e confirmar que o enquadramento no primeiro/último quadro de cada parte não salta.
- [ ] Tentar dividir durante uma curva ease-in-out; confirmar que a operação é bloqueada em vez de alterar silenciosamente a curva.
- [ ] Aparar início e fim de um corte que contenha legendas, palavras, câmeras, keyframes e B-roll; salvar/reabrir e confirmar que nenhum item ficou fora dos novos limites.


## Dividir cortes com música e narração
- [ ] Adicionar música de fundo e narração; dividir após ambas iniciarem e confirmar que a segunda parte continua do mesmo ponto de origem.
- [ ] Dividir antes da narração iniciar e confirmar que o atraso restante é mantido.
- [ ] Confirmar que a música continua em loop mesmo quando a posição acumulada ultrapassa a duração do arquivo.
- [ ] Confirmar que a narração para ao atingir o fim real do arquivo.
- [ ] Exportar cada parte e comparar a continuidade do áudio com a prévia.


## Áudio em cortes divididos — casos adicionais
- [ ] Verificar que dividir dentro do fade-in ou fade-out é bloqueado.
- [ ] Verificar que offsets persistem ao salvar, fechar e reabrir um projeto local.
- [ ] Testar várias divisões sucessivas e loop de música com origem acumulada.


## Dividir cortes durante o fade-out da narração
- [ ] Carregar uma narração com fade-out configurado e esperar os metadados.
- [ ] Dividir antes do início do fade-out; confirmar que a segunda parte mantém o fade no ponto correto.
- [ ] Tentar dividir durante o fade-out; confirmar bloqueio.
- [ ] Salvar, fechar, reabrir e exportar backup; confirmar que a duração da narração continua presente.


## G. Multicâmera e B-roll — conferência de prévia/exportação
- [ ] Usar pelo menos duas fontes de câmera adicionais, com claquete ou evento visual/sonoro comum, e ajustar o deslocamento de sincronização.
- [ ] Criar trocas com corte seco e dissolução; confirmar que dissoluções não se sobrepõem e que a troca mantém o ângulo correto no ponto de transição.
- [ ] Inserir dois PIPs simultâneos e uma inserção em tela cheia; confirmar empilhamento idêntico na prévia e no arquivo exportado.
- [ ] Conferir fade-in/fade-out de cada B-roll e a continuidade do áudio original durante as inserções.
- [ ] Configurar um B-roll com arquivo curto para o intervalo e confirmar que a exportação informa o problema sem gerar um arquivo incompleto.
- [ ] Repetir em Chrome desktop e Android; registrar dispositivo, navegador, duração, resolução e resultado sem incluir mídia privada ou credenciais.

**Aprovação:** câmeras sincronizadas, transições suaves, camadas na ordem esperada, fades consistentes e exportação reproduzível fora do navegador.


## H. Análise de link do YouTube — BLOQUEADA até configurar o acesso privado no runtime
**Estado atual do código (05/12/2026, atualizado pela decisão P0-1 em 10/12/2026):** `/api/youtube-analysis` e `/api/transcribe` validam diretamente a sessão privada assinada do operador (`CORTA_PRIVATE_TEST_SECRET`) e rejeitam sessão Supabase comum nesta fase. A server function `findClips` (`src/lib/clips.functions.ts`) passa a validar somente a sessão privada após a decisão P0-1 — antes dela, validava via `authenticateSupabaseRequest`, que aceitava sessão Supabase válida como alternativa. A sessão privada não é modo público/visitante nem identidade multiusuário.

**Pré-requisitos para executar o teste real:** identificar o runtime do preview, configurar nele os segredos server-side autorizados (`CORTA_PRIVATE_TEST_SECRET`, `GEMINI_API_KEY` e `LOVABLE_API_KEY`, conforme o fluxo) e confirmar a sessão privada no próprio preview. Usar somente vídeo público e autorizado e respeitar o consentimento do nível gratuito. Não habilitar visitantes, cadastro ou múltiplos usuários nesta fase.
- [ ] Depois de configurar e confirmar a sessão privada do operador no preview, inserir um link público válido (watch, youtu.be ou Shorts) e confirmar que o player oficial carrega.
- [ ] Com a sessão privada ativa, iniciar a análise e confirmar que a chamada autenticada chega ao Gemini somente após validar o consentimento exigido.
- [ ] Sem sessão privada válida, confirmar resposta 401 antes de qualquer chamada ao Gemini; não deve existir fallback para sessão anônima ou acesso irrestrito.
- [ ] Confirmar estado de carregamento, tratamento de cancelamento/erro e que a análise considera o vídeo inteiro, não apenas o timestamp compartilhado.
- [ ] Confirmar que a tela de resultados aparece mesmo sem arquivo local, lista todos os cortes e que selecionar um corte atualiza o player oficial para o intervalo correto.
- [ ] Conferir início/fim, duração, título, gancho e score de cada corte; nenhum intervalo pode ultrapassar a duração informada pelo provedor.
- [ ] Salvar o projeto, voltar à biblioteca, reabrir e confirmar que URL, duração e cortes permanecem.
- [ ] Confirmar que o app não baixa nem armazena o vídeo do YouTube; enviar o arquivo original autorizado para habilitar edição quadro a quadro e exportação.
- [ ] Repetir com link inválido, vídeo privado/restrito, vídeo acima de 30 minutos, credencial Gemini ausente e falha temporária do provedor; as mensagens devem ser claras e não expor segredos.

**Aprovação:** a análise autenticada retorna cortes válidos, a tela de resultados renderiza sem Blob local, a prévia oficial salta para o intervalo selecionado e o projeto reabre corretamente. Registrar navegador/dispositivo, URL pública de teste e resultado; não registrar tokens nem links privados.


## D.1 Diagnóstico do arquivo exportado — 720p/1080p
Para cada exportação, registrar também:
- Formato real (MP4 ou WebM) e MIME do arquivo, conforme as propriedades do arquivo baixado.
- Tamanho final em bytes (nunca aceitar 0 bytes).
- Resolução efetiva do vídeo: 720 × 1280 ou 1080 × 1920.
- Duração reproduzida e sincronização do áudio.
- Se o download iniciou imediatamente ou demorou; em Android, confirmar que o gerenciador terminou de gravar o arquivo.
- Se a exportação falhou, registrar se foi erro de codec, interrupção da reprodução, memória ou download. Não compartilhar arquivos privados.


## Fase atual — homologação local sem conta (03/12/2026)

**Objetivo:** testar o editor e a exportação sem exigir login/cadastro. Esta fase não habilita chamadas de IA sem autenticação/controle de abuso.

1. Abra o preview em uma janela anônima, sem sessão Supabase.
2. Importe um vídeo de teste autorizado e confirme que a prévia local carrega.
3. Teste abrir/salvar/reabrir projetos na biblioteca IndexedDB.
4. Teste edição de cortes, timeline, legendas, enquadramento, áudio, multicâmera e B-roll.
5. Exporte em 720p e 1080p; abra os arquivos em um reprodutor independente e compare áudio, enquadramento e legendas.
6. Exporte e importe um backup .corta; confirme que o original permanece intacto.
7. Registre navegador, versão, dispositivo, sistema, arquivo de teste (tamanho/duração) e resultado nesta ficha no início do documento.
8. Não marque nenhum item como aprovado sem executar no navegador/dispositivo real.

**Acesso de IA na fase privada:** transcrição (`/api/transcribe`), seleção de cortes de arquivo local (`POST /api/find-clips`) e análise YouTube (`/api/youtube-analysis`) exigem a sessão privada assinada do operador. O cookie HttpOnly expira em 8 horas e não representa contas individuais. Sem `CORTA_PRIVATE_TEST_SECRET` válido e sessão correspondente, as três rotas retornam 401, mesmo que exista uma sessão Supabase comum. A server function `findClips` (`src/lib/clips.functions.ts`) está congelada na fase privada (decisão P0-1, 10/12/2026) e, após o alinhamento, também exige somente a sessão privada. Não abrir endpoints ao público nem implementar visitantes/multiusuário nesta fase.


## Execução real de corte local e reabertura — 09/12/2026

**Ambiente:** preview Lovable privado, navegador desktop, sessão do operador ativa. Arquivo próprio/autorizado: `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4`.

- [x] Retomada da análise local concluída após autorização explícita para enviar transcript/quadros ao Gemini.
- [x] Resultado exibiu 5 cortes: `0:00–0:30`, `1:00–1:45`, `1:45–2:15`, `3:00–3:30` e `3:30–4:14`.
- [x] Primeiro corte aberto no editor vertical com vídeo original, legendas e ajustes de enquadramento.
- [x] `Exportar vertical` em 1080p baixou `corta-comentarios-sobre-mayara-e-maraisa.mp4` (1.714.203 bytes) para `C:\\Users\\souza\\Downloads`.
- [x] `Salvar projeto`, retorno à visão geral e abertura do card na biblioteca restauraram os 5 cortes e o editor.
- [x] Aprovação do fluxo local no preview desktop: análise → cortes reais → edição → exportação → salvar → reabrir.
- [ ] Android e a matriz ampliada de dispositivos permanecem pendentes; não foram simulados nesta execução.

**Restrições observadas:** nenhum arquivo de mídia foi versionado; nenhum serviço pago, usuário público, merge ou publicação foi configurado.


## Etapa 7 — duplicação e backup portátil — 09/12/2026

**Ambiente:** preview Lovable privado, navegador desktop, sessão do operador ativa; projeto local já salvo na biblioteca.

- [x] Retornar à visão geral mostrou 1 projeto salvo.
- [x] Acionar **Duplicar** criou um segundo registro com o sufixo `(cópia)`.
- [x] Abrir a cópia restaurou os 5 cortes, intervalos, títulos e o editor do primeiro corte; o original permaneceu na biblioteca.
- [x] Acionar **Baixar backup** gerou `OS-MELHORES-COMENT-RIOS-DOS-BRASILEIROS-PELO-XAXA-mp4.corta` em `C:\\Users\\souza\\Downloads`, 38.196.560 bytes.
- [ ] Renomear, excluir, importar o backup, transferir para outro navegador/dispositivo, quota baixa e concorrência entre abas continuam sem homologação real. Nenhuma exclusão foi executada.

**Resultado:** duplicação/reabertura e geração do backup estão comprovadas; a etapa 7 geral permanece em 7/14 até concluir os cenários restantes.


## Enquadramento total e exportação horizontal — 09/12/2026

1. Abra um corte no preview privado e expanda `Configurar vídeo`.
2. Em `Enquadramento`, confirme `Composição total · preserva a cena inteira`; o preview deve manter o quadro completo e os controles de crop/keyframe ficam inativos.
3. Selecione `Foco no assunto · preenche o vertical` apenas quando o corte precisar de um plano fechado; então ajuste a posição horizontal/keyframes.
4. Em `Formato do vídeo`, selecione `Vertical · 9:16` ou `Horizontal · 16:9`; confirme que a prévia e as dimensões do seletor de resolução acompanham a escolha.
5. Confirme a mensagem `A entrega final é sempre MP4...` e use `Exportar vertical` ou `Exportar horizontal`.
6. Para homologação completa, abra o arquivo baixado em reprodutor independente e valide MIME MP4, resolução, duração, áudio e legendas. Repetir em Android continua pendente.

**Resultado desta rodada:** no preview Lovable, a seleção horizontal foi aplicada e a prévia mediu 320 × 180 (`aspect-video`), com resolução exibida como 1920 × 1080 e botão `Exportar horizontal`. O CI push/PR do commit `f5b2718374bd683fa3eeab7495a0772394d6eb55` passou.

## Exportação em lote — orientação e MP4 — 09/12/2026

1. Na seção `Exportar todos os cortes`, selecione `Vertical · 9:16` ou `Horizontal · 16:9` e a resolução.
2. Execute o lote; confirme progresso por corte e aguarde a conversão MP4 terminar.
3. Cada item salvo deve aparecer como `MP4` e baixar com extensão `.mp4`; nenhum `.webm` deve ser persistido.
4. Para homologação completa, baixe pelo menos um lote horizontal e abra todos os arquivos em reprodutor independente; Android ainda não foi executado.

**Execução real — 09/12/2026:** no preview Lovable privado, `Horizontal · 16:9` em 720p concluiu os 5 cortes (`5/5`, `0 falhas`) e persistiu cinco novos itens como `MP4`/`.mp4`. A correção [56d19cc](https://github.com/Comunibase/corta-ai-studio/commit/56d19cc04b6b6098fe44b28b64b8964478604a04) aguarda a limpeza de mídia/AudioContext entre cortes; CI push/PR verdes. Reprodução em player independente e Android permanecem pendentes.
