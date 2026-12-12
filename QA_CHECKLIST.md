## Etapa 6 — configuração Cloudflare R2 (preparação local; sem credenciais)

**Progresso: 6/9 (66,7% na preparação e nas guardas automatizadas; R2 real continua pendente).**
- [x] Teste unitário confirma que, sem variáveis R2, a configuração retorna apenas os nomes ausentes e não abre conexão.
- [x] Teste unitário com configuração sintética confirma que o endpoint deriva do Account ID e usa `.r2.cloudflarestorage.com`; não acessa bucket real.
- [ ] Confirmar que nenhuma rota, bundle de navegador, log ou mensagem de erro expõe Access Key ID ou Secret Access Key.
- [x] Teste unitário confirma que endpoint arbitrário fornecido pelo chamador é ignorado; o host continua derivado do Account ID.
- [x] Testes unitários confirmam que o parser rejeita caracteres de controle nas duas chaves antes de devolver uma configuração válida.
- [x] Guardas de URL assinada testadas: exigem HTTPS, rejeitam credenciais embutidas e respeitam TTLs de 5 min para upload e 2 min para download, incluindo o limite superior do upload.
- [x] Testes unitários confirmam que o validador do manifesto multipart rejeita partes ausentes, duplicadas, fora de ordem e ETags inválidas.
- [ ] Após autenticação e autorização, testar bucket privado, upload simples/multipart, HEAD, download assinado, exclusão, abort multipart e limpeza por expiração.
- [ ] Testar concorrência/idempotência de cotas e isolamento entre duas contas distintas.


## Etapa 7 — biblioteca local e backup portátil

**Progresso: 7/14 (50% dos itens desta seção; homologações físicas continuam pendentes).**
- [ ] Em Chrome desktop, criar, renomear, duplicar, reabrir e excluir projetos; confirmar que a duplicação recebe novo UUID e preserva os arquivos.
- [x] Testes unitários confirmam ordenação por atualização e busca por nome, arquivo e URL, com diferenças de caixa e acento nos dois sentidos.
- [ ] Importar um backup `.corta` e confirmar que ele restaura vídeo original, câmeras, B-roll, música, narração, legendas e metadados como um novo projeto, sem sobrescrever o original.
- [ ] Testar backup grande próximo do limite em dispositivo com memória limitada; confirmar mensagem compreensível se faltar espaço.
- [ ] Testar IndexedDB indisponível, quota cheia, duas abas abertas e recuperação após fechar/reabrir o navegador.
- [x] Testes unitários simulam abertura bloqueada das bases de projetos e jobs e confirmam que uma conexão tardia é fechada sem reabrir a operação rejeitada.
- [x] Leituras da biblioteca e dos checkpoints aguardam a conclusão da transação readonly, não apenas o sucesso da requisição get/getAll.
- [x] Reconhecimento de quota do IndexedDB não depende de `instanceof DOMException`; testes cobrem erros de outro realm e o nome legado do Firefox.
- [ ] Homologar o cenário de duas abas em navegador real; o teste unitário acima cobre apenas o tratamento dos eventos, não o bloqueio real entre abas.
- [ ] Transferir backup para outro navegador/dispositivo e confirmar a restauração; a biblioteca local não sincroniza automaticamente.
- [x] Teste unitário confirma que o helper reporta/conta registros inválidos sem mutar ou apagar as linhas; a leitura da biblioteca usa transação somente leitura.
- [x] Testes unitários confirmam que o importador rejeita blobs órfãos, referências duplicadas e referências fora do intervalo; cada arquivo binário deve corresponder a exatamente uma referência do projeto.
- [x] Testes unitários cobrem propriedades sensíveis a prototype pollution e estruturas excessivamente profundas no backup.
- [ ] Homologar a mesma proteção com arquivos `.corta` reais, incluindo backups grandes e corrompidos.


**CI dos controles automatizados:** commit `9707d15857944c6666e947ddad93abb52fc2b80f` aprovado; 46 arquivos/537 testes, lint sem erros (7 avisos) e build aprovado. [Push run 48115943111](https://github.com/Comunibase/corta-ai-studio/actions/runs/48115943111); [PR run 48115964026](https://github.com/Comunibase/corta-ai-studio/actions/runs/48115964026). Não representa integração real com R2 nem homologação em dispositivo.

## Etapa 8 — retomada de jobs locais

**Progresso: 1/7 (14,3% dos cenários listados).** A cobertura unitária complementar abaixo não substitui interrupção real do navegador nem homologação com mídia em desktop/Android.

- [ ] Iniciar transcrição de vídeo real e interromper o navegador durante o processamento; reabrir e confirmar retomada sem reenviar blocos concluídos.
- [ ] Testar retomada no caminho Mediabunny com blocos contíguos, lacuna de checkpoint e revalidação do último bloco por timestamp.
- [ ] Testar fallback OfflineAudioContext e confirmar reaproveitamento por índice/timestamp, inclusive bloco silencioso.
- [ ] Fechar a aba durante gravação de checkpoint e confirmar que nenhum resultado incompleto aparece como pronto.
- [x] Validação impede retomar etapa de seleção/revisão sem transcrição persistida; a interface bloqueia um segundo worker para o mesmo job já ativo nesta aba.
- [ ] Confirmar recuperação de cortes concluídos sem repetir transcrição/análise.
- [ ] Repetir em Chrome Android e desktop; registrar navegador, tamanho/duração do arquivo e comportamento observado.

**Cobertura automatizada complementar (não substitui os cenários físicos acima):**
- [x] `transcribe-client.test.ts` cobre reaproveitamento de blocos completos, envio apenas do trecho pendente, lacuna que força leitura desde o início e reprocessamento quando timestamps não alinham.
- [x] Fallback que decodifica desde o início reaproveita checkpoints alinhados; bloco silencioso é salvo com segmento nulo sem chamada remota; callbacks de checkpoint precisam terminar antes da transcrição resolver.
- [x] `audio-stream.test.ts` cobre continuidade de índices/timestamps no assembler e lacunas reais no fluxo de amostras.
- [x] CI do commit `ba1311f1603fd7e227197fcd956ebafe6baac1e3`: 46 arquivos/538 testes aprovados, lint com 0 erros e 7 avisos, build de produção aprovado. [Push run 48117969218](https://github.com/Comunibase/corta-ai-studio/actions/runs/48117969218); [PR run 48117984021](https://github.com/Comunibase/corta-ai-studio/actions/runs/48117984021).

## Etapa 6 — adapter privado de armazenamento (testes de integração futuros)
- [ ] Após etapa 9 e autorização explícita do provedor, validar upload simples e multipart em bucket privado.
- [ ] Confirmar HEAD do objeto e correspondência exata de chave, tamanho e MIME antes de marcar o registro como concluído.
- [ ] Testar URL de download assinada com TTL máximo de 2 minutos e rejeitar URL expirada ou com protocolo/credenciais inválidos.
- [ ] Testar abort multipart, exclusão idempotente, limpeza de uploads expirados e reconciliação após falha entre storage e banco.
- [ ] Executar testes concorrentes de quota com duas sessões distintas; confirmar isolamento de proprietário e ausência de acesso público.


## Concorrência entre abas — Web Locks
- [x] Todo processamento, inclusive upload novo, solicita lock exclusivo pelo ID antes de persistir o checkpoint; retomadas usam o ID existente.
- [x] Exclusão solicita o mesmo lock; não pode apagar checkpoint enquanto outro contexto o detém.
- [x] Se outra aba já possui o lock, a operação é recusada com mensagem clara.
- [x] Se Web Locks não estiver disponível, retomada/exclusão falha de forma segura; não há fallback inseguro.
- [x] Testes unitários cobrem lock adquirido, lock ocupado, API ausente e ID inválido.
- [ ] Em navegador real, abrir duas abas, iniciar retomada em uma e tentar retomar/excluir na outra; confirmar bloqueio e atualização da biblioteca.
- [ ] Fechar abruptamente a aba proprietária e confirmar que o navegador libera o lock e permite nova retomada.
- [ ] Confirmar suporte e comportamento em Chrome desktop, Chrome Android, Firefox e Safari.

- [ ] Abrir duas abas antes de iniciar um vídeo novo; confirmar que a segunda não consegue retomar o checkpoint enquanto a primeira processa.


## Integridade de backups — validação automatizada
- [x] Referências Blob precisam ter somente o marcador e um índice válido; propriedades adicionais são rejeitadas.
- [x] Descritores de mídia rejeitam tamanho zero/negativo/fracionário/inseguro e tipo MIME acima de 255 caracteres.
- [x] Índice com mais de 128 mídias é rejeitado.
- [x] Soma declarada acima de 1,7 GB é rejeitada antes de tentar fatiar/ler os payloads.
- [x] CI no HEAD `c768f6f3dbeb83a847b20c5da56f6a0f12fb7ecb`: 35 arquivos/371 testes, lint e build aprovados.
- [ ] Testar restauração de backup grande em Chrome Android e desktop, inclusive com pouco espaço disponível.


## Editor de legendas — arraste direto
- [x] Helper puro move bloco sem alterar duração nem sobrepor legendas adjacentes; testes cobrem limites do corte, vizinhos e entradas inválidas.
- [x] Timeline conecta eventos de ponteiro para arrastar com mouse/toque e mantém seleção por clique.
- [ ] Testar arraste real no Chrome desktop e Chrome Android; verificar coexistência com rolagem vertical e atalhos de teclado (setas e Shift + setas).


## Roteiro de homologação manual
- [x] Procedimentos e critérios de aprovação documentados em `MANUAL_QA_RUNBOOK.md`.
- [ ] Executar no Chrome desktop e Chrome Android; Firefox/Safari conforme matriz de suporte.
- [ ] Anexar evidências sem dados pessoais, mídia privada, tokens ou segredos.


## Editor de legendas — inserção e remoção manual
- [x] Helper de inserção localiza o próximo intervalo livre, respeita limites do corte e não sobrepõe blocos existentes; testes cobrem lacunas curtas, ausência de espaço e entradas inválidas.
- [x] Botão “Adicionar legenda” insere um trecho manual e seleciona o novo bloco.
- [x] Helper de remoção exclui somente o índice selecionado, sem mutar a lista original; testes cobrem índice inválido.
- [x] Botão “Remover legenda” exclui o trecho selecionado e mantém a seleção dentro da lista restante.
- [x] CI no HEAD `d4e772e9ae8ed574109e879acc7d66ba5cb7cc0b`: 35 arquivos de teste/376 testes, lint e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43145480807.
- [ ] Testar manualmente adição/edição/remoção, seleção após excluir primeiro/último/único trecho, arraste e teclado em desktop e Android.


## Editor de legendas — ajuste direto das extremidades
- [x] Arrastar a extremidade esquerda ajusta o início do trecho; a direita ajusta o fim.
- [x] Ajustes usam os limites do corte e das legendas adjacentes, sem sobreposição e com duração mínima de 0,1 s.
- [x] Arrastar o centro continua movendo o bloco inteiro; setas/Shift + setas continuam disponíveis.
- [x] CI no HEAD `20f4904e3d50b20fbcd57d639d34d493d8832718`: lint, testes unitários e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43145750088.
- [ ] Testar arraste das extremidades em desktop e Android, incluindo blocos muito curtos, vizinhos adjacentes, zoom/tela estreita e rolagem vertical.


## Lifecycle de upload em nuvem — validação de timestamps
- [x] Testes automatizados rejeitam timestamp fracionário, `NaN`, infinito, inteiro fora da faixa segura e regressão temporal.
- [x] CI do código `58b2846b0bf8ba582ac4b946a2a1dbd08bfe34e0`: 35 arquivos/380 testes; lint e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43146187525.
- [ ] Teste de integração com armazenamento R2 real permanece pendente de autenticação, autorização explícita e ambiente configurado.


## Integridade temporal de projetos e checkpoints locais
- [x] Validação de `updatedAt` de projeto e `createdAt`/`updatedAt` de trabalho exige inteiros seguros e positivos, com ordem temporal válida.
- [x] Casos de timestamp fracionário, `NaN`, infinito, zero, negativo e acima do inteiro seguro cobertos por testes.
- [x] CI no HEAD `6d39d92fcf4483d295a4231dfcdfc45159331b84`: 35 arquivos/382 testes, lint e build aprovados. Run: https://github.com/Comunibase/corta-ai-studio/actions/runs/43146843869.
- [ ] Testes práticos de persistência, interrupção e retomada em desktop/Android permanecem pendentes.


## Validação de URLs temporárias de armazenamento
- [x] Rejeição de valores que não sejam objetos simples, timestamps negativos e TTLs que causariam overflow no limite de expiração.
- [x] Testes automatizados cobrem arrays, horário negativo e TTL fora da faixa segura.
- [x] CI no HEAD `e2c6ecfd2a970365eafd34784210084b06e1e42d`: 35 arquivos/382 testes, lint e build aprovados. Run: https://github.com/Comunibase/corta-ai-studio/actions/runs/43147179779.
- [ ] Integração real de assinatura e validação com R2 permanece pendente de autorização e credenciais.


## Consistência dos timestamps terminais de armazenamento
- [x] Estado concluído exige `completedAt === updatedAt`; estados abortado/expirado exigem `deletedAt === updatedAt`.
- [x] Testes automatizados cobrem registros terminais com timestamps divergentes.
- [ ] Confirmar em futura integração que a gravação transacional do lifecycle e a limpeza no provedor são reconciliadas em falhas/repetições; sem adapter R2 real nesta etapa.


## Limites temporais de multicâmera e keyframes
- [x] Rejeitar keyframes de enquadramento e trocas de câmera fora do intervalo do corte correspondente.
- [x] Rejeitar timestamps duplicados em keyframes e trocas de câmera.
- [ ] Validar visualmente a reprodução e a edição desses pontos na timeline em desktop e Android.


## Consistência das transições multicâmera
- [x] Validação automatizada rejeita dissoluções sobrepostas e timestamps repetidos; dissoluções que se encontram exatamente são aceitas.
- [x] Editor limita a duração até a próxima troca e bloqueia a criação de sequência ambígua.
- [ ] Testar com duas ou mais fontes reais, conferindo sincronização, troca e dissolução durante reprodução/exportação em desktop e Android.


## B-roll — camadas simultâneas
- [x] Seleção de timeline retorna todas as inserções ativas em ordem cronológica.
- [x] Prévia e exportação desenham todas as camadas ativas; janelas PIP são empilhadas verticalmente.
- [ ] Testar duas e três inserções simultâneas com fontes reais, incluindo combinações tela cheia + PIP, fades e sincronização.


## B-roll — composição de três janelas
- [x] Prévia e exportação reservam altura menor quando três PIPs estão simultâneos e mantêm PIP acima da camada em tela cheia.
- [ ] Homologar três vídeos em formatos/proporções diferentes e verificar se nenhuma janela ultrapassa o quadro vertical.


## Limites de exportação multicâmera
- [x] Validador da exportação rejeita trocas fora do intervalo solicitado e dissoluções que terminariam depois do corte.
- [x] Projetos locais rejeitam dissoluções além do limite final do próprio corte.
- [ ] Conferir transição no último segundo de cortes reais em desktop/Android.


## Enquadramento — limites da exportação
- [x] Validador de keyframes recebe início e fim do intervalo exportado e rejeita pontos externos.
- [ ] Testar reenquadramento animado no primeiro/último quadro do corte, com movimentos linear, suave e hold, em desktop/Android.


## Integridade das legendas no corte
- [x] Validar ordem cronológica, duração positiva, ausência de sobreposição e limites do corte na biblioteca local e na exportação.
- [x] Testes automatizados cobrem trechos fora do corte, sobrepostos, invertidos e que se encontram exatamente no limite.
- [ ] Homologar legendas geradas, corrigidas manualmente e importadas de backup em desktop/Android.


## B-roll — duração da mídia de origem
- [x] Exportação valida que o arquivo de apoio cobre o intervalo completo, considerando o deslocamento da origem.
- [x] Testes unitários cobrem fonte suficiente, curta e duração inválida.
- [ ] Testar com mídia real cuja duração seja menor que a janela B-roll configurada; confirmar erro claro e ajuste dos limites.


## Divisão de cortes — multicâmera e crop
- [x] Preservar a seleção de câmera ativa, cortar a dissolução na borda e criar o estado inicial correspondente na segunda parte.
- [x] Preservar a posição do crop na borda para animações lineares/hold.
- [x] Bloquear divisão dentro de um segmento ease-in-out quando a curva não puder ser preservada exatamente.
- [ ] Testar divisão em keyframe exato, durante dissolução, durante movimento linear/hold e durante ease-in-out em desktop/Android.


## Aparar cortes com dados avançados
- [x] Aparar início/fim mantém legendas, palavras, B-roll, câmeras e keyframes dentro do corte resultante.
- [x] Dissolução que cruza o novo fim é limitada ao intervalo restante; câmera ativa no novo início vira corte seco.
- [x] Keyframe de enquadramento é ancorado no novo limite.
- [ ] Testar aparo combinado com todas as camadas em desktop/Android.


## CI consolidada — 12/11/2026
- [x] HEAD `541e75a541c1be92111a68e5f0deeae859418e83`: 35 arquivos/402 testes, lint e build de produção aprovados.
- [ ] Homologação manual de divisão/aparo com multicâmera, crop, legendas e B-roll em desktop/Android permanece pendente.


## Continuidade de áudio ao dividir cortes
- [x] Posição de origem da música e da narração preservada ao dividir.
- [x] Posição aplicada na prévia e na exportação.
- [x] Validação dos novos campos opcionais com compatibilidade retroativa.
- [ ] Conferir áudio com arquivos reais em desktop e Android.


## Áudio após divisão
- [x] Testes automatizados para continuidade e offsets de origem.
- [x] Validação dos campos novos na biblioteca local.
- [ ] Teste real de áudio e exportação em desktop/Android pendente.


## Fade-out da narração em cortes divididos
- [x] Duração da narração persistida e validada.
- [x] Divisão dentro do fade-out ativo é bloqueada para evitar reinício da curva.
- [x] Backup portátil cobre o round-trip dos metadados de duração.
- [ ] Teste real com áudio de voz pendente.


## Multicâmera e B-roll — revisão estática (12/11/2026)
- [x] Validador rejeita dissoluções sobrepostas, timestamps duplicados e transições fora do corte.
- [x] Prévia e exportação ordenam as camadas de B-roll de forma equivalente: tela cheia abaixo de PIP, PIPs empilhados pela ordem temporal.
- [x] Exportação carrega metadados das fontes B-roll e rejeita mídia curta para o intervalo configurado.
- [ ] Confirmar sincronização, opacidade, empilhamento e qualidade visual com arquivos reais em desktop e Android; ver `MANUAL_QA_RUNBOOK.md`.


## Exportação de vídeo — homologação de download
- [ ] Com mídia própria/autorizada, exportar um corte curto em 720p no Chrome desktop; confirmar que o arquivo é baixado, tem extensão/tamanho coerentes e reproduz.
- [ ] Repetir em 1080p no Chrome desktop.
- [ ] Repetir 720p e 1080p no Chrome Android; confirmar se o arquivo aparece em Downloads e reproduz.
- [ ] Repetir após entrar/sair da tela cheia e após abrir/fechar “Configurar vídeo”.
- [ ] Registrar navegador/versão, codec, duração/tamanho do original, resolução, duração da exportação e mensagem de erro, se houver.
- [ ] Não marcar exportação homologada apenas com base em lint, testes unitários ou build.


## Proteção de origem — endpoint de transcrição
- [x] Testes automatizados cobrem Origin exata, externa, subdomínio irmão, `null`, malformada e não canônica.
- [x] Origin conflitante deve ser rejeitada mesmo com `Sec-Fetch-Site: same-origin`.
- [x] Sem Origin, aceitar apenas `Sec-Fetch-Site: same-origin` ou `none`; rejeitar `same-site`, `cross-site`, valor desconhecido ou ausência do cabeçalho.
- [x] CI do commit `7d12302af4c049d24df526d6e4a64bfbb5da67a7` aprovada: lint, testes e build. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43296402092.
- [ ] Executar teste manual de envio pelo navegador após a atualização do preview; esta defesa não autentica usuários e não substitui autorização de sessão.


## Autenticação Supabase e análise do YouTube — 13/11/2026
- [x] Testes unitários de configuração segura, cookies HttpOnly/SameSite/Secure, parsing defensivo, verificação remota de usuário, refresh e limpeza de sessão.
- [x] Rotas de login/logout rejeitam origem não permitida e não retornam tokens ao cliente.
- [x] Análise YouTube exige sessão validada, confirmação de vídeo público e consentimento explícito; chave Gemini lida apenas no servidor.
- [x] Transcrição e seleção de cortes por IA exigem sessão Supabase validada no servidor.
- [ ] Confirmar CI verde para o HEAD que contém todas as alterações de autenticação.
- [ ] Criar/configurar projeto Supabase exclusivo do Corta AI Studio; não reutilizar projeto de outro aplicativo.
- [ ] Cadastrar `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `GEMINI_API_KEY` como variáveis server-side, sem prefixo VITE_.
- [ ] Validar login real, expiração/refresh, logout, sessão inválida e bloqueio sem autenticação.
- [ ] Com vídeo público autorizado, validar análise Gemini real, cortes retornados, entrada no editor e comportamento em falhas/timeouts.
- [ ] Implementar rate limiting distribuído, cotas por usuário e políticas de retenção/exclusão antes do lançamento público.


## Etapa 5/9/10 — autenticação e análise YouTube (histórico de 13/11/2026)

**Roteiro substituído:** esta lista descrevia login Supabase por e-mail/senha. A diretriz privada de 04/12/2026 passou a usar sessão exclusiva do operador e manteve login/cadastro de usuários desativados durante a homologação. Os itens abaixo foram retirados do fluxo ativo; consulte a seção atual da Etapa 5 no final deste arquivo.
## Etapa 10 — limpeza de sessão inválida
- [x] Teste automatizado: access token revogado + refresh token rejeitado retornam cookies de sessão expirados (HttpOnly; Secure em HTTPS).
- [x] Teste automatizado: requisição sem cookies de sessão não recebe cabeçalhos Set-Cookie de limpeza.
- [ ] Com Supabase exclusivo configurado, revogar uma sessão e confirmar no navegador que cookies antigos são removidos após resposta 401 em transcrição, análise YouTube e seleção de cortes.
- [ ] Confirmar que sessão expirada com refresh válido continua sendo renovada e que os cookies substitutos permanecem válidos.


## Segurança server-side — rodada 13/11/2026
- [x] Testes de integração confirmam que login rejeita content-type diferente de `application/json` sem chamar o Supabase e mantém `Cache-Control: no-store` em respostas de sucesso e erro (07/12/2026).
- [ ] Confirmar que chamadas de verificação/renovação Supabase encerram em até 5 segundos quando o provedor não responde.
- [x] Teste de integração confirma `Cache-Control: no-store, no-transform` no fluxo de transcrição transmitido e `no-store` em falha genérica; upload/parser e provedor são isolados por mocks. CI no commit `e99063793c810f5e070e15d3e61964bb8fe4f39b` (46 arquivos/539 testes, lint 0 erros/7 avisos, build aprovado): [push 48121099448](https://github.com/Comunibase/corta-ai-studio/actions/runs/48121099448), [PR 48121117856](https://github.com/Comunibase/corta-ai-studio/actions/runs/48121117856).
- [ ] Validar em homologação, com sessão real, que falhas temporárias do provedor não deixam o usuário em estado inconsistente; a validação depende de projeto Supabase exclusivo autorizado.


## Limites de execução de IA — 13/11/2026
- [ ] Confirmar que análise YouTube encerra em até 180 s e devolve erro 504 compreensível sem perder cookies renovados.
- [ ] Confirmar que transcrição encerra em até 120 s, devolve 504 em timeout do servidor e 499 quando o usuário cancela.
- [ ] Confirmar que seleção de cortes encerra em até 90 s e respeita cancelamento do cliente.
- [ ] Verificar em homologação se esses limites acomodam vídeos/arquivos típicos sem abortar trabalhos legítimos.


## Integridade dos tokens de sessão — 13/11/2026
- [ ] Confirmar que tokens vazios, inválidos e maiores que 8 KiB são rejeitados sem encaminhamento ao provedor.
- [ ] Confirmar que respostas Supabase com `expires_in` inválido não geram cookies com Max-Age inválido.


## Exportação — robustez de codec e arquivo final (13/11/2026)
- [ ] Em navegador que suporta MP4, confirmar que o arquivo exportado é MP4 e que a extensão corresponde ao conteúdo real.
- [ ] Em navegador sem MP4, confirmar fallback para WebM e reprodução do arquivo.
- [ ] Simular navegador que anuncia suporte ao codec, mas rejeita a criação do MediaRecorder; confirmar tentativa do próximo codec compatível.
- [ ] Confirmar que resultado vazio/zero bytes nunca exibe mensagem de sucesso nem inicia download.
- [ ] Interromper a reprodução durante exportação e confirmar encerramento após 15 segundos com mensagem compreensível, sem travar o editor.
- [ ] Em Android, confirmar que downloads grandes iniciam e terminam antes da revogação do Blob URL.


## Testes funcionais sem conta — fase atual (03/12/2026)

**Regra:** não solicitar login/cadastro para os testes locais. Não contornar a autenticação dos endpoints de IA; sem identidade temporária e quota persistente, esses endpoints devem continuar bloqueados.

- [ ] Abrir o preview em janela anônima/sem sessão e confirmar que a tela inicial e a biblioteca local carregam sem redirecionar para login.
- [ ] Importar um vídeo de teste autorizado, abrir a prévia e confirmar que nome/duração são exibidos.
- [ ] Abrir um projeto local existente e testar edição dos cortes, timeline, legendas, enquadramento, áudio, multicâmera e B-roll.
- [ ] Salvar, fechar/reabrir o projeto e confirmar persistência no mesmo navegador.
- [ ] Exportar um corte local em 720p e 1080p e verificar o arquivo fora do navegador.
- [ ] Exportar/importar backup `.corta` e confirmar restauração sem sobrescrever o projeto original.
- [ ] Confirmar que essas operações locais não exibem nem exigem tela de login.
- [ ] Confirmar que transcrição, seleção de cortes por IA e análise YouTube não iniciam chamadas sem uma identidade de teste autorizada; a resposta deve ser tratada como bloqueio de configuração, não como convite para criar conta durante esta fase.
- [ ] Depois que houver quota persistente e identidade temporária, testar concorrência, limites por identidade/IP, expiração e falha fechada do controle de quota antes de liberar IA sem conta.
- [ ] Só então executar transcrição, seleção de cortes e análise YouTube no preview sem login, usando mídia pública/autorizada e registrando consumo/limites.

**Critério de aprovação desta fase:** todos os fluxos locais de edição/exportação funcionam sem conta. Nenhum endpoint caro de IA fica público ou sem controle de abuso. Testes que dependem de navegador/dispositivo real permanecem pendentes até serem executados e registrados.


## Atualização de validação automatizada — correção de leitura de requisições e headers (07/12/2026)
- [x] Leitura limitada do corpo é aplicada durante o consumo do stream e retorna bytes independentes de métodos específicos de Blob; testes cobrem JSON nativo, bytes explícitos, limite, corpo vazio e cancelamento.
- [x] Rotas de seleção de cortes e análise YouTube decodificam os bytes explicitamente antes de interpretar JSON.
- [x] Rota de transcrição reconstrói o parser multipart com Content-Type original e boundary explícito, sem repassar um adapter de headers do runtime.
- [x] Adapter do gateway normaliza arrays de tuplas antes de adapters com `forEach`, além de objetos e Headers-like sem iterador.
- [x] Testes de integração verificam bloqueio por sessão/origem, corpos excessivos, erros de provedor sanitizados e ausência de exposição de credenciais.
- [x] CI no HEAD `fe2b8733398e6a3122ef14ba0e7fc1e55fd7f935`: lint, 517 testes aprovados e build de produção aprovado. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/47911240843.
- [ ] Confirmar no preview real, com sessão privada e credenciais server-side autorizadas, transcrição de áudio real, seleção de cortes e análise YouTube; CI não substitui chamadas reais aos provedores.


## Fechamento de validação automatizada — biblioteca, retomada, editor e sessão privada (07/12/2026)

- [x] Revisado o estado dos testes automatizados de biblioteca IndexedDB: filtragem/ordenação, validação defensiva, quota, indisponibilidade, conexão bloqueada, backups portáteis, integridade de referências binárias, proteção contra prototype pollution e profundidade excessiva.
- [x] Revisado o estado dos testes automatizados de retomada: validação de checkpoints, blocos concluídos, transcrição obrigatória antes da seleção, estado pronto consistente, prevenção de worker duplicado na aba e exclusão segura.
- [x] Revisado o estado dos testes automatizados do editor/exportação: edição de câmera/crop/B-roll, animação/exportação de legendas, SRT, exportação MP4/WebM, validação de arquivos e jobs de renderização.
- [x] Revisado o estado dos testes automatizados de sessão privada: segredo server-side, limites do segredo, cookie HMAC-SHA256, HttpOnly/SameSite/Secure, expiração, adulteração e falha fechada.
- [x] Integração de rotas: sessão privada decodifica JSON e emite cookie; login Supabase valida e-mail normalizado e encaminha credenciais sem devolver tokens; login fica desabilitado no modo privado.
- [x] Integração de rotas: login rejeita corpo não JSON sem chamar o Supabase e aplica `Cache-Control: no-store` em respostas de erro e sucesso.
- [x] Integração de rotas: timeout da leitura do corpo da sessão privada retorna HTTP 504; teste usa mock de timeout isolado para não afetar os demais casos.
- [x] CI do HEAD `512da1edcd033e2a42dfa873fd15286502f2c6db`: lint, 45 arquivos de teste/523 testes e build de produção aprovados nas execuções de push e pull request. Push: https://github.com/Comunibase/corta-ai-studio/actions/runs/47929919673. PR: https://github.com/Comunibase/corta-ai-studio/actions/runs/47929910328.
- [ ] Biblioteca local: teste manual em navegador real para criar, renomear, duplicar, pesquisar, reabrir, excluir e restaurar backup `.corta`, inclusive transferência para outro dispositivo.
- [ ] Retomada: teste manual com vídeo real, interrupção abrupta, retomada, revalidação do último bloco e recuperação sem reenviar blocos concluídos em desktop/Android.
- [ ] Editor/exportação: homologar drag de legendas por mouse/toque, multicâmera, crop, B-roll simultâneo, áudio e downloads MP4 720p/1080p em navegador real.
- [ ] Sessão privada: identificar o runtime efetivo do preview, configurar segredo e credenciais server-side autorizados e validar sessão/cookie no próprio preview.
- [ ] Não marcar as etapas 3, 7, 8 ou 9 como 100% enquanto os itens manuais acima não forem executados e registrados no `MANUAL_QA_RUNBOOK.md`.

## Confirmação final da CI — checklist consolidado (07/12/2026)
- [x] CI de push no HEAD `a9d6aff742de3ec49f024331bf0cbb3439d48ec3`: lint, testes automatizados e build de produção aprovados. Run: https://github.com/Comunibase/corta-ai-studio/actions/runs/47930215105.
- [x] CI de pull request no mesmo HEAD: lint, testes automatizados e build de produção aprovados. Run: https://github.com/Comunibase/corta-ai-studio/actions/runs/47930223508.
- [ ] Esta aprovação não substitui a homologação manual de editor/exportação, biblioteca, retomada e sessão privada descrita no `MANUAL_QA_RUNBOOK.md`.


## Etapa 5 — sessão privada e análise Gemini (08/12/2026)

**Progresso da Etapa 5: 5/8 (62,5% dos itens da checklist atualizada).** Os três itens abertos dependem do runtime real do preview, credenciais autorizadas e homologação manual; nenhum serviço pago foi configurado.

- [x] Sessão privada de operador permanece server-side, assinada por HMAC, com cookie HttpOnly e expiração de 8 horas; testes cobrem segredo ausente/curto, cookie adulterado e expiração.
- [x] As três rotas de IA rejeitam sessão privada ausente antes de chamar provedores; o teste de integração confirma resposta 401 e ausência de chamadas.
- [x] Análise YouTube e seleção de cortes usam adaptadores Gemini server-side; consentimento explícito, duração/saída estruturada, ausência de chave e erros de provedor têm cobertura automatizada.
- [x] Limites de corpo sem `Content-Length`, JSON inválido e cancelamento são cobertos: login/YouTube rejeitam entrada inválida sem chamar Supabase/Gemini; CI no HEAD `f30b3f4e5a2c77d8e77c41d330e8c2a0973f52e8` passou (46 arquivos, 536 testes, lint sem erros, build de produção).
- [x] Execução de CI: [run 47986962757](https://github.com/Comunibase/corta-ai-studio/actions/runs/47986962757), push na branch de preview.
- [ ] Identificar, com evidência do host, o runtime efetivo do preview e confirmar a atualização do app; o destino Nitro Cloudflare não comprova deploy.
- [ ] Configurar `CORTA_PRIVATE_TEST_SECRET` e `GEMINI_API_KEY` somente no ambiente server-side autorizado. A chave Gemini não foi configurada por instrução para não configurar serviços pagos.
- [ ] Homologar no preview com sessão privada, mídia própria/autorizada e consentimento: executar análise Gemini, conferir cortes/timestamps, salvar/reabrir o projeto e registrar testes em Chrome desktop/Android no `MANUAL_QA_RUNBOOK.md`.

**Escopo mantido:** sem login/cadastro público, sem chamada real a provedor nesta rodada, sem merge/publicação e sem alteração da `main`.

## Validação de TypeScript estrito — 08/12/2026
- [x] O CI agora executa `bun run typecheck` (`tsc --noEmit`) sem desativar as opções estritas. Foram corrigidos os diagnósticos que a verificação revelou, incluindo valores opcionais limpos pelo editor, dados de resposta serializáveis e acessos potencialmente ausentes.
- [x] No commit [0422cd1](https://github.com/Comunibase/corta-ai-studio/commit/0422cd124daed16a45caed972898a3a82659b114), CI do push [48209421901](https://github.com/Comunibase/corta-ai-studio/actions/runs/48209421901) e do PR [48209427651](https://github.com/Comunibase/corta-ai-studio/actions/runs/48209427651): lint aprovado (0 erros; 7 avisos já existentes), TypeScript aprovado, 46 arquivos/539 testes aprovados e build de produção aprovado.
- [x] Percentuais preservados: etapas 1, 2 e 4 em 100%; etapa 5 em 5/8 (62,5%); etapa 6 em 6/9 (66,7%); etapa 7 em 7/14 (50%); etapa 8 em 1/7 (14,3%). A validação do compilador não foi contabilizada como homologação manual ou integração real.
- [x] Nenhum provedor real foi chamado e nenhum crédito Lovable foi usado nesta validação; a PR segue em rascunho, sem merge/publicação.

## Evidência de runtime do preview — 08/12/2026

- [x] O host do preview foi identificado diretamente pelo projeto Lovable, em consulta somente leitura: `preview_url=https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app`, `project.status=ready`, `agentFinished=true` e `is_published=false`.
- [x] A atualização do app foi confirmada no host: `latest_commit_sha=bb78893e6751429598bd94ef83955be5e8debf66`, igual ao HEAD de `preview/novo-visual-roxo`; nenhuma inferência a partir do destino Nitro/Cloudflare foi usada.
- [x] A Etapa 5 passa a 6/8 (75,0%). Permanecem abertos somente a configuração autorizada de `CORTA_PRIVATE_TEST_SECRET`/`GEMINI_API_KEY` no ambiente server-side e a homologação manual com mídia própria/autorizada.



## CI da confirmação do preview — 08/12/2026

- [x] O commit documental `dad8be01fa1808a393b61e2957afdca6b3b1ce33` passou na CI de push ([run 48210838602](https://github.com/Comunibase/corta-ai-studio/actions/runs/48210838602)) e na CI de pull request ([run 48210846897](https://github.com/Comunibase/corta-ai-studio/actions/runs/48210846897)); lint, TypeScript estrito, testes e build de produção foram aprovados.
- [x] O projeto Lovable agora reporta `latest_commit_sha=dad8be01fa1808a393b61e2957afdca6b3b1ce33`, com preview pronto e não publicado; nenhum crédito de implementação foi usado.


## Sessão privada confirmada no preview — 08/12/2026

- [x] O usuário confirmou a adição de `CORTA_PRIVATE_TEST_SECRET` e `GEMINI_API_KEY` em Secrets server-side; nenhum valor foi exibido, copiado para o repositório ou registrado.
- [x] O preview aberto aceitou a sessão privada: a interface deixou a tela de bloqueio e exibiu o app com o controle `Bloquear acesso`, confirmando o cookie privado do operador. A validade é de até 8 horas.
- [x] A Etapa 5 passa a 7/8 (87,5%).
- [ ] Permanece somente a homologação real Gemini/YouTube com mídia própria/autorizada, consentimento, conferência dos cortes/timestamps e salvar/reabrir o projeto. Essa chamada externa não foi disparada nesta rodada para não assumir custo/uso de provedor.


## Integração da análise YouTube no preview — 09/12/2026

- [x] O botão `Analisar com Gemini` agora chama `POST /api/youtube-analysis` com URL canônica, limites de corte, estratégia e consentimento explícito de vídeo público/nível gratuito.
- [x] A interface mostra processamento/erro, normaliza IDs dos cortes retornados, abre a tela de resultados e permite salvar/reabrir o projeto YouTube local.
- [x] O preview atualizado exibe a ação real após recarregar; a CI do commit [e14f8fd](https://github.com/Comunibase/corta-ai-studio/commit/e14f8fd838a7d5425fa110d23fd2c0965f5ae9dc) passou no push ([run 48217343147](https://github.com/Comunibase/corta-ai-studio/actions/runs/48217343147)) e no PR ([run 48217349290](https://github.com/Comunibase/corta-ai-studio/actions/runs/48217349290)).
- [x] Etapa 5 permanece em 7/8 (87,5%): configuração de secrets e integração de interface concluídas.
- [ ] Falta somente executar a chamada real Gemini/YouTube com mídia própria/autorizada, consentimento, conferência dos cortes/timestamps e salvar/reabrir; essa chamada não foi disparada nesta rodada.


## Teste real Gemini/YouTube — 09/12/2026

- [x] Com a sessão privada ativa, o preview chamou o Gemini usando um link público de teste e retornou 2 sugestões válidas: `18,0–48,0 s` e `40,0–70,0 s`; o player oficial abriu o intervalo selecionado.
- [x] O resultado confirmou que a análise de link produz timestamps/sugestões, não arquivos MP4. A interface foi corrigida para não prometer renderização; nenhum vídeo do YouTube foi baixado ou armazenado.
- [x] A chamada real confirmou a integração, mas a Etapa 5 permanece em 7/8 (87,5%) porque a aprovação exige mídia própria/autorizada, consentimento registrado e salvar/reabrir o projeto.
- [ ] Repetir com uma URL própria/autorizada e registrar a homologação completa; exportação exige o arquivo original autorizado.


## Teste real de corte local e exportação — 09/12/2026

- [x] Com a sessão privada ativa e após autorização explícita do usuário, a retomada do arquivo local `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4` enviou transcript/quadros ao Gemini e concluiu sem novo erro.
- [x] O preview exibiu **5 cortes encontrados** com intervalos, títulos, pontuações e timeline de legendas; o primeiro corte foi aberto no editor vertical com vídeo original.
- [x] A ação `Exportar vertical` em 1080p gerou e baixou o MP4 `corta-comentarios-sobre-mayara-e-maraisa.mp4` (1.714.203 bytes) em `C:\\Users\\souza\\Downloads`; o arquivo é um artefato local do teste e não foi versionado.
- [x] `Salvar projeto` criou a seção de exportação em lote no estado local do navegador.
- [ ] A reabertura pela biblioteca continua bloqueada no preview: o controle `Meus projetos` exibiu “Volte à visão geral para acessar sua biblioteca”, sem listar/navegar para o projeto salvo. Corrigir esse fluxo antes de marcar a homologação final como 8/8.
- [x] Nenhum serviço pago, usuário público, merge, publicação ou segredo foi alterado nesta rodada.
- [x] Etapa 5 permanece em 7/8 (87,5%); Etapas 1, 2 e 4 permanecem em 100%.


## Reabertura confirmada da biblioteca local — 09/12/2026

- [x] Depois de clicar em `Novo vídeo`, a visão geral exibiu a biblioteca local com **1 projeto salvo** no navegador.
- [x] O card `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4` foi aberto novamente e restaurou os **5 cortes**, o vídeo original, o primeiro intervalo `0:00–0:30` e o editor de legendas.
- [x] O fluxo completo local — análise autorizada, seleção de 5 cortes, edição, exportação vertical 1080p, salvar e reabrir — foi confirmado no preview desktop.
- [x] Etapa 5 passa a **8/8 (100% no escopo do preview desktop)**; Etapas 1, 2 e 4 permanecem em 100%.
- [x] A matriz Android continua pendente no roteiro geral de QA e não foi declarada como executada nesta sessão.
- [x] Sem merge, publicação, serviço pago, usuário público ou exposição de segredos; trabalho restrito a `preview/novo-visual-roxo`.


## Etapa 7 — duplicação e backup portátil no preview — 09/12/2026

- [x] A biblioteca exibiu o projeto local salvo e o botão **Duplicar** criou um segundo projeto com nome `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4 (cópia)` e timestamp de atualização próprio.
- [x] Abrir a cópia restaurou o vídeo original, os **5 cortes**, os mesmos intervalos/títulos e o editor do primeiro corte; o projeto original continuou preservado.
- [x] **Baixar backup** gerou o arquivo `OS-MELHORES-COMENT-RIOS-DOS-BRASILEIROS-PELO-XAXA-mp4.corta` em `C:\\Users\\souza\\Downloads`, com **38.196.560 bytes**.
- [ ] Renomeação, exclusão, importação do `.corta`, transferência para outro navegador/dispositivo, quota baixa e cenário de duas abas continuam pendentes; não foi feita exclusão destrutiva.
- [x] Etapa 7 permanece em **7/14 (50%)**: os testes acima são evidência parcial e não substituem o item completo de CRUD/importação da checklist.


## Enquadramento de composição e orientação de exportação — 09/12/2026

- [x] O preview e a exportação passaram a compartilhar o modo de enquadramento: **Composição total** (padrão, preserva a cena inteira) ou **Foco no assunto** (preenche o vertical e habilita crop/keyframes).
- [x] A orientação agora é selecionável por corte: **Vertical 9:16** ou **Horizontal 16:9**; o preview troca para `aspect-video` e atualiza as dimensões exibidas para 1920 × 1080/1280 × 720.
- [x] O fluxo de entrega continua exigindo MP4: o render temporário é convertido localmente e o download é recusado se não resultar em `video/mp4`; a interface informa essa garantia ao operador.
- [x] Preview Lovable atualizado no commit [f5b2718](https://github.com/Comunibase/corta-ai-studio/commit/f5b2718374bd683fa3eeab7495a0772394d6eb55); CI de push ([run 48228645467](https://github.com/Comunibase/corta-ai-studio/actions/runs/48228645467)) e PR ([run 48228650612](https://github.com/Comunibase/corta-ai-studio/actions/runs/48228650612)) passaram.
- [x] Verificação no preview: modo `Composição total` visível, seleção `Horizontal · 16:9` aplicada e botão alterado para `Exportar horizontal`.
- [ ] Exportar um corte horizontal real e validar o arquivo em reprodutor independente; repetir a matriz Android permanece pendente.
- [x] Percentuais preservados: Etapas 1, 2 e 4 em **100%**; Etapa 5 em **100% no escopo do preview desktop**; Etapa 6 em **66,7%**; Etapa 7 em **50%**; Etapa 8 em **14,3%**.
- [x] Nenhum merge, publicação, serviço pago, usuário público ou alteração na `main` foi realizado.

## Exportação em lote alinhada ao formato escolhido — 09/12/2026

- [x] O exportador em lote agora oferece `Vertical · 9:16` e `Horizontal · 16:9`, usando a mesma orientação em cada corte.
- [x] O lote converte qualquer render temporário para MP4 antes de salvar e rejeita MIME/extensão WebM; o progresso separa renderização e conversão.
- [x] Testes unitários do lote cobrem propagação da orientação e conversão MP4; CI push ([run 48361868326](https://github.com/Comunibase/corta-ai-studio/actions/runs/48361868326)) e PR ([run 48361883104](https://github.com/Comunibase/corta-ai-studio/actions/runs/48361883104)) passaram.
- [x] Lote horizontal real executado no preview Lovable em 720p: 5/5 cortes concluídos, 0 falhas; os 5 novos itens foram persistidos como `MP4` com extensão `.mp4` (09/12/2026).
- [x] A correção do commit [56d19cc](https://github.com/Comunibase/corta-ai-studio/commit/56d19cc04b6b6098fe44b28b64b8964478604a04) aguardou a limpeza de mídia/AudioContext entre cortes; CI push ([run 48368800714](https://github.com/Comunibase/corta-ai-studio/actions/runs/48368800714)) e PR ([run 48368817788](https://github.com/Comunibase/corta-ai-studio/actions/runs/48368817788)) passaram.
- [ ] Baixar e abrir os arquivos em reprodutor independente e repetir em Android continuam pendentes.

## Etapa 11 — Homologação manual (desktop + Android)

**Progresso: Etapa 11 — 0/10 (nenhum item totalmente aprovado).**

> O contador 0/10 é o ponto de partida desta checklist. O "5/10" citado em
> auditorias anteriores **não** foi confirmado em `QA_CHECKLIST.md` e por
> isso **não** é usado aqui.
> Evidências de desktop de 09/12/2026 (5 cortes, exportação vertical 1080p
> em MP4, lote horizontal 720p 5/5, duplicação e backup `.corta` gerado)
> contam como evidência **parcial** dentro dos itens abaixo — nenhum item
> é marcado como aprovado só com elas. Android, reprodutor independente,
> renomear/excluir/importar backup e concorrência entre abas continuam
> pendentes e precisam ser executados e registrados aqui.

## Como usar

- **Pré-requisitos antes de começar:** decisões P0-1 e P0-2 aplicadas
  (caminho oficial `POST /api/find-clips` com Gemini; preview Lovable
  como runtime oficial); segredos server-side configurados no painel do
  Lovable (`CORTA_PRIVATE_TEST_SECRET`, `GEMINI_API_KEY`,
  `LOVABLE_API_KEY`); sessão privada do operador ativa no preview.
- **Regra de ouro:** nenhum item é marcado como aprovado sem execução
  real no navegador/dispositivo indicado. CI verde, teste unitário e
  "funcionou no meu computador sem registro" não aprovam item.
- **Arquivo de teste:** usar somente vídeo próprio/autorizado, sem
  conteúdo privado ou sensível. Registrar tamanho e duração do arquivo
  em cada item.
- **Sem segredos no registro:** nunca anotar chaves, tokens, senhas ou
  links privados nas evidências.
- **Resultado de cada item:** marcar `- [x]` somente quando todos os
  critérios de "Passa quando" forem cumpridos; qualquer "Falha quando"
  marca o item como falho até a correção ser re-testada.
- **Matriz mínima:** cada item que indica desktop + Android só é
  aprovado quando passar nos dois, salvo indicação contrária no item.

**Cabeçalho da execução (copiar no início do registro):**

- Data/hora:
- URL/commit testado:
- Dispositivo:
- Sistema operacional/versão:
- Navegador/versão:
- Arquivo de teste (tamanho/duração):
- Resultado geral: PENDENTE / APROVADO / FALHOU

---

## 11.1 — Pré-requisitos e sessão privada no preview Lovable

- [ ] Abrir o preview Lovable
  (`https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app`)
  sem sessão e confirmar que a tela de acesso privado aparece e que não
  há cadastro público nem acesso de visitante.
- [ ] Sem sessão privada válida, tentar transcrição, seleção de cortes e
  análise YouTube e confirmar resposta 401 antes de qualquer chamada ao
  provedor; não pode haver fallback anônimo.
- [ ] Liberar o acesso com a chave privada do operador e confirmar que
  o app abre, exibe o controle "Bloquear acesso" e que a sessão vale
  até 8 horas (cookie HttpOnly).
- [ ] Confirmar que `CORTA_PRIVATE_TEST_SECRET`, `GEMINI_API_KEY` e
  `LOVABLE_API_KEY` estão configurados somente no ambiente server-side
  e que nenhum valor aparece no navegador, em log ou no repositório.
- [ ] Bloquear o acesso (`Bloquear acesso` / encerrar sessão) e confirmar
  que as rotas de IA voltam a retornar 401.

**Passa quando:** sem sessão, tudo de IA é 401; com sessão, o app abre e
as três rotas de IA respondem; bloquear encerra o acesso.
**Falha quando:** qualquer rota de IA responde sem sessão; a tela de
bloqueio não aparece; a sessão dura além de 8 h sem renovação; algum
segredo vaza para o cliente.
**Evidência:** data/hora — dispositivo/navegador — commit/URL do preview
— prints da tela de bloqueio e do app aberto (sem mostrar a chave).

## 11.2 — Biblioteca local: criar, renomear, pesquisar, duplicar, excluir, reabrir

- [ ] No Chrome desktop, importar um vídeo MP4/WebM de teste (até 30
  min / 600 MB), confirmar que prévia, duração e nome aparecem e salvar
  o projeto.
- [ ] Voltar à visão geral, reabrir o projeto e confirmar que cortes,
  vídeo original e edições foram restaurados.
- [ ] Renomear o projeto e confirmar que o novo nome persiste após
  fechar e reabrir o navegador.
- [ ] Pesquisar o projeto por nome com e sem acentos e por nome de
  arquivo; confirmar que a busca encontra nos dois sentidos.
- [ ] Duplicar o projeto e confirmar que a cópia tem novo identificador
  (novo UUID), sufixo `(cópia)` e preserva vídeo, cortes e anexos sem
  alterar o original.
- [ ] Excluir **somente a cópia de teste** e confirmar que o original
  permanece intacto na biblioteca.
- [ ] Repetir criar/reabrir/renomear em Chrome Android.

**Passa quando:** nenhum projeto ou anexo desaparece inesperadamente; a
cópia é um registro novo e completo; a exclusão remove só o item
escolhido; a busca funciona com e sem acento.
**Falha quando:** reabertura perde cortes ou anexos; duplicação reusa o
mesmo ID ou altera o original; exclusão apaga o projeto errado; busca
não encontra por acento.
**Evidência:** data/hora — desktop + Android (navegador/versão) — arquivo
de teste (tamanho/duração) — nomes antes/depois da renomeação e da cópia.

## 11.3 — Backup `.corta`: exportar, importar e transferir entre navegadores/dispositivos

- [ ] Exportar um backup `.corta` de um projeto com vídeo, cortes,
  legendas e anexos (câmeras, B-roll, música, narração, quando houver)
  e registrar o tamanho do arquivo em bytes (nunca aceitar 0 byte).
- [ ] Importar o backup no **mesmo** navegador e confirmar que surge
  como **novo projeto**, sem sobrescrever o original.
- [ ] Confirmar que a importação restaura vídeo original, cortes,
  legendas, metadados e todos os anexos; abrir um corte importado no
  editor.
- [ ] Transferir o arquivo `.corta` para **outro navegador/dispositivo**
  (ex.: desktop → Android) e repetir a importação; confirmar a
  restauração completa nesse segundo ambiente.
- [ ] Importar um backup corrompido/alterado e confirmar mensagem de
  erro clara, sem criar projeto parcial e sem apagar o original.

**Passa quando:** a importação sempre cria um novo projeto completo; a
transferência entre ambientes restaura tudo; backup corrompido é
rejeitado com mensagem clara.
**Falha quando:** a importação sobrescreve o original; algum anexo some;
a restauração em outro dispositivo falha; backup corrompido cria projeto
incompleto.
**Evidência:** data/hora — navegador/dispositivo de origem e de destino
— tamanho do `.corta` em bytes — nome do projeto original e do importado.

## 11.4 — IndexedDB, quota, concorrência entre abas e retomada após fechamento abrupto

- [ ] Iniciar a análise de um vídeo longo o bastante para gerar vários
  checkpoints e aguardar alguns blocos concluídos.
- [ ] Fechar a aba **abruptamente** durante o processamento; reabrir o
  preview e confirmar que o trabalho aparece como interrompido/retomável
  (nunca como pronto).
- [ ] Retomar e confirmar que blocos já concluídos **não** são enviados
  novamente e que o último bloco é revalidado por timestamp.
- [ ] Repetir em navegador/dispositivo com pouco espaço disponível e
  registrar a mensagem exibida quando a quota impedir uma gravação
  (sem apagar dados de produção para simular).
- [ ] Com uma segunda aba do mesmo preview aberta, tentar retomar ou
  excluir o mesmo trabalho enquanto a primeira aba o processa;
  confirmar o bloqueio com mensagem clara.
- [ ] Fechar abruptamente a aba proprietária do lock e confirmar que o
  navegador libera o trabalho para nova retomada.
- [ ] Repetir a retomada em Chrome Android e desktop, registrando
  navegador, tamanho/duração do arquivo e comportamento observado.

**Passa quando:** checkpoints válidos são reutilizados; nenhum trabalho
incompleto aparece como pronto; a segunda aba não executa nem exclui o
mesmo trabalho; erros de armazenamento são informados com mensagem clara.
**Falha quando:** blocos concluídos são reenviados; trabalho incompleto
aparece como pronto; duas abas processam/excluem o mesmo trabalho;
falta de espaço apaga dados silenciosamente.
**Evidência:** data/hora — desktop + Android — arquivo de teste
(tamanho/duração) — quantos blocos foram reutilizados — mensagem de
quota/lock observada.

## 11.5 — Editor, timeline e legendas (mouse, toque, teclado e extremidades)
**Nota do redesign (11/12/2026) — não aprovado:** a homologação deste item precisa cobrir, na prévia do editor, cada preset de legenda (10 presets + Fina legada; karaokê, MAIÚSCULAS, palavras por bloco 2-5, galeria da aba Legendas, Voltar ao texto falado), os 3 modos de vídeo (Fundo desfocado / Recortado / Original; Seguir rosto só no Recortado), o fundo desfocado e a amostra de legenda na prévia pausada (prévia fixa: desktop 2 colunas, mobile fixa no topo) e o gancho no topo nos primeiros 3s (hookEnabled, texto editável). Esta nota não aprova nenhum item.

- [ ] Abrir um corte com várias legendas; clicar num bloco na timeline e
  confirmar que a prévia navega ao início do trecho.
- [ ] Arrastar um bloco para esquerda e direita com **mouse** (desktop);
  repetir com **toque** no Android; confirmar que a duração é preservada
  e que o bloco não ultrapassa o corte nem invade trechos vizinhos.
- [ ] Com o bloco selecionado, usar ←/→ (0,1 s) e Shift + ←/→ (0,5 s).
- [ ] Arrastar a **extremidade esquerda** (só o início muda) e a
  **extremidade direita** (só o fim muda); tentar atravessar a legenda
  vizinha e os limites do corte — o bloco deve parar antes de sobrepor
  ou sair do corte; testar com bloco curto (0,1–0,2 s), tela estreita e
  toque no Android (runbook C.1).
- [ ] Editar texto, início e fim de uma legenda; confirmar a atualização
  na prévia; testar rolagem vertical da página ao redor da timeline
  (o arraste horizontal não pode prender a página).
- [ ] Salvar e reabrir o projeto e confirmar que todas as edições de
  legenda persistiram.

**Passa quando:** mouse, toque e teclado funcionam; não há sobreposição;
extremidades ajustam só o limite correspondente, com duração mínima de
0,1 s; prévia e dados salvos refletem os ajustes.
**Falha quando:** arraste atravessa vizinho ou sai do corte; toque não
funciona no Android; edição some após salvar/reabrir; rolagem vertical
fica presa.
**Evidência:** data/hora — desktop + Android (navegador/versão) — tempos
antes/depois de um bloco editado — dispositivo de toque usado.

## 11.6 — Exportação individual e em lote: MP4, resoluções, orientações e reprodutor independen
**Nota do redesign (11/12/2026) — não aprovado:** exportar e conferir em reprodutor independente a paridade prévia × MP4 de cada preset de legenda, dos 3 modos de vídeo (Fundo desfocado / Recortado / Original), do fundo desfocado no export (inclusive em Android fraco e no fallback sem blur) e do gancho no topo nos primeiros 3s. Conferir também se o preview da Lovable serve `public/logo-*.png` e `favicon.png`. Esta nota não aprova nenhum item; a Etapa 11 continua 0/10.

- [ ] Exportar o mesmo corte em 720p e em 1080p, em **Vertical 9:16** e
  em **Horizontal 16:9**; registrar tempo de exportação por arquivo.
- [ ] Para cada arquivo exportado, registrar (runbook D.1): formato real
  e MIME do arquivo baixado (deve ser MP4 / `video/mp4`), tamanho final
  em bytes (nunca 0), resolução efetiva (720×1280 ou 1080×1920 no
  vertical; 1280×720 ou 1920×1080 no horizontal), duração reproduzida e
  sincronização do áudio.
- [ ] Abrir cada arquivo em **reprodutor independente** (fora do
  navegador) e confirmar que reproduz, com áudio sincronizado, legendas
  gravadas correspondendo à prévia e enquadramento correto.
- [ ] Comparar áudio original ligado/desligado, música, narração, fades
  e ducking (música a 35% durante a narração); comparar legendas
  gravadas com o arquivo SRT (acentos, quebras de linha e timestamps
  relativos).
- [ ] Executar a exportação em lote (todos os cortes) em 720p e
  confirmar que todos os itens são persistidos como MP4/`.mp4`, sem
  nenhum `.webm`.
- [ ] Cancelar uma exportação em andamento e confirmar que a interface
  volta a um estado utilizável, sem travar o editor.
- [ ] Repetir 720p e 1080p no Chrome Android; confirmar que o download
  inicia e termina antes da revogação do Blob URL e que o arquivo
  aparece em Downloads e reproduz.

**Passa quando:** todo arquivo abre em reprodutor independente, é MP4
com resolução/duração/áudio/legendas corretos; o lote persiste só MP4;
o cancelamento não trava o editor; Android baixa e reproduz.
**Falha quando:** qualquer arquivo é WebM, tem 0 byte, resolução ou
duração errada, áudio dessincronizado, legenda divergente da prévia, ou
o download no Android não termina.
**Evidência (por arquivo):** data/hora — dispositivo/navegador —
orientação/resolução — MIME — tamanho em bytes — duração — reprodutor
usado — resultado.

## 11.7 — Multicâmera com 2+ fontes reais

- [ ] Usar **duas ou mais gravações reais do mesmo evento**, com
  autorização de uso (não validar multicâmera com uma única fonte).
- [ ] Adicionar as fontes como ângulos extras (até 3), ajustar o
  deslocamento de sincronização de cada uma (com claquete ou evento
  visual/sonoro comum, quando possível).
- [ ] Criar trocas com corte seco e com dissolução (0–2 s); confirmar
  que dissoluções não se sobrepõem e que a troca mantém o ângulo
  correto no ponto de transição.
- [ ] Reproduzir o preview e verificar **sincronização labial** em
  diferentes pontos do corte.
- [ ] Exportar e comparar o resultado com o preview, incluindo áudio
  principal e legendas; repetir com fontes de proporções e durações
  diferentes.
- [ ] Repetir em Chrome desktop e Chrome Android.

**Passa quando:** ângulos sincronizados, trocas e dissoluções corretas,
sincronização labial mantida na prévia **e** no arquivo exportado.
**Falha quando:** qualquer dessincronização labial, troca no ângulo
errado, dissolução sobreposta, ou divergência entre prévia e exportado.
**Evidência:** data/hora — desktop + Android — nº de fontes, duração e
proporção de cada fonte — pontos de troca testados — resultado.

## 11.8 — B-roll simultâneo (2–3 inserções, PIP + tela cheia, fades)

- [ ] Criar **dois PIPs simultâneos** e confirmar que aparecem
  empilhados sem se cobrirem, na prévia e no exportado.
- [ ] Combinar um B-roll em **tela cheia** com um PIP e confirmar a
  ordem das camadas na prévia e no arquivo exportado.
- [ ] Testar **três fontes simultâneas**, fades de entrada/saída (0–2 s),
  sincronização e desempenho em 720p e 1080p; verificar que nenhuma
  janela ultrapassa o quadro vertical.
- [ ] Selecionar um arquivo B-roll **mais curto** que o intervalo
  configurado e confirmar que a exportação interrompe com mensagem
  clara, sem gerar vídeo parcialmente composto; ajustar o fim ou o
  deslocamento da origem e confirmar que a exportação volta a ser
  permitida.
- [ ] Repetir em Chrome desktop e Chrome Android; registrar resolução,
  duração, formato e eventuais quedas de quadros.

**Passa quando:** camadas na ordem esperada, fades consistentes,
empilhamento idêntico na prévia e no exportado; fonte curta bloqueia a
exportação com mensagem clara.
**Falha quando:** PIPs se cobrem, camada fora de ordem, janela fora do
quadro, ou fonte curta gera vídeo incompleto.
**Evidência:** data/hora — desktop + Android — nº de B-rolls, layout de
cada um (PIP/tela cheia), resolução — resultado.

## 11.9 — Dividir e aparar cortes com camadas avançadas + áudio em cortes divididos

- [ ] Criar um corte com duas câmeras e uma dissolução que atravesse o
  ponto de divisão; dividir e confirmar que a primeira parte conclui a
  dissolução e a segunda começa na câmera ativa.
- [ ] Dividir durante movimento **linear** de crop e confirmar que o
  enquadramento no primeiro/último quadro de cada parte não salta;
  dividir durante movimento **hold** com a mesma conferência.
- [ ] Tentar dividir durante uma curva **ease-in-out** e confirmar que a
  operação é **bloqueada** em vez de alterar silenciosamente a curva.
- [ ] Aparar início e fim de um corte com legendas, palavras, câmeras,
  keyframes e B-roll; salvar/reabrir e confirmar que nenhum item ficou
  fora dos novos limites.
- [ ] Adicionar música de fundo e narração; dividir após ambas
  iniciarem e confirmar que a segunda parte continua do mesmo ponto de
  origem; dividir antes da narração iniciar e confirmar que o atraso
  restante é mantido; confirmar que a música continua em loop e que a
  narração para ao atingir o fim real do arquivo.
- [ ] Verificar que dividir dentro de fade-in ou fade-out (música,
  narração ou áudio original) é bloqueado; verificar que offsets
  persistem ao salvar, fechar e reabrir o projeto; exportar cada parte
  e comparar a continuidade do áudio com a prévia.
- [ ] Repetir em Chrome desktop e Chrome Android.

**Passa quando:** divisão/aparo preservam câmera, crop, legendas, B-roll
e áudio; ease-in-out e fades bloqueiam a divisão como esperado; offsets
persistem após salvar/reabrir; áudio exportado é contínuo com a prévia.
**Falha quando:** qualquer item some ou sai dos limites; curva ease-in-out
é alterada silenciosamente; divisão em fade é permitida; áudio exportado
descontinua.
**Evidência:** data/hora — desktop + Android — pontos de divisão
testados (tempo/motivo) — resultado por caso (permitido/bloqueado).

## 11.10 — Análise YouTube (condicional) e matriz de dispositivos/navegadores

**Este item só pode ser executado depois do 11.1 aprovado.**

- [ ] Com a sessão privada ativa, inserir um link público válido
  (watch, youtu.be ou Shorts) e confirmar que o player oficial carrega.
- [ ] Iniciar a análise e confirmar que a chamada autenticada chega ao
  Gemini somente após validar o consentimento (vídeo público + nível
  gratuito); confirmar que a análise considera o vídeo inteiro, não
  apenas o timestamp compartilhado.
- [ ] Sem sessão privada válida, confirmar resposta 401 antes de
  qualquer chamada ao Gemini; não pode haver fallback anônimo.
- [ ] Confirmar que a tela de resultados aparece mesmo sem arquivo
  local, lista todos os cortes, e que selecionar um corte atualiza o
  player oficial para o intervalo correto; conferir início/fim,
  duração, título, gancho e score de cada corte (nenhum intervalo pode
  ultrapassar a duração informada pelo provedor).
- [ ] Salvar o projeto, voltar à biblioteca, reabrir e confirmar que
  URL, duração e cortes permanecem.
- [ ] Confirmar que o app **não baixa nem armazena** o vídeo do YouTube;
  enviar o arquivo original autorizado para habilitar edição quadro a
  quadro e exportação.
- [ ] Repetir com link inválido, vídeo privado/restrito, vídeo acima de
  30 minutos, credencial Gemini ausente e falha temporária do provedor;
  as mensagens devem ser claras e não expor segredos.
- [ ] **Matriz de dispositivos/navegadores:** registrar o resultado
  geral desta Etapa 11 separadamente para (a) Chrome desktop atualizado,
  (b) Chrome Android atualizado e (c) Firefox e Safari, **somente se
  forem navegadores oficialmente pretendidos** para suporte — se não
  forem alvo oficial, registrar "fora de escopo" em vez de aprovar ou
  reprovar. Para cada falha, anotar passo, navegador, dispositivo,
  tamanho/duração do arquivo e mensagem observada.

**Passa quando:** a análise autenticada retorna cortes válidos, a tela
de resultados renderiza sem Blob local, a prévia oficial salta para o
intervalo correto, o projeto reabre corretamente, nada do YouTube é
baixado/armazenado, e a matriz mínima (Chrome desktop + Chrome Android)
está registrada.
**Falha quando:** qualquer chamada sem sessão, intervalo além da duração
do provedor, vídeo baixado/armazenado, ou matriz incompleta sem
justificativa de escopo.
**Evidência:** data/hora — dispositivo/navegador por linha da matriz —
URL pública de teste usada — cortes retornados (início/fim) — resultado
geral da Etapa 11: PENDENTE / APROVADO / FALHOU.

---

## Encerramento da Etapa 11

- [ ] Todos os itens 11.1–11.10 marcados com resultado e evidência.
- [ ] Nenhum item marcado como aprovado sem execução real.
- [ ] Falhas registradas com passo, navegador, dispositivo, arquivo e
      mensagem; correções re-testadas no item correspondente.
- [ ] Resultado geral da Etapa 11: PENDENTE / APROVADO / FALHOU.
- [ ] A Etapa 12 (publicação/entrega) continua 0/7 e **não** é iniciada
      por esta checklist — exige autorização explícita separada.
