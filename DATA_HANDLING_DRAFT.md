# Tratamento de dados — rascunho técnico (não é política publicada)

> **Status: RASCUNHO INTERNO.** Este documento registra o comportamento atual e os controles necessários antes de qualquer publicação. Não representa uma promessa de retenção, privacidade ou segurança de um provedor externo. Os itens marcados como decisão pendente precisam ser aprovados antes de ativar contas, nuvem ou análise Gemini real.

## 1. Comportamento atual conhecido

### Arquivos e projetos locais
- O arquivo de vídeo selecionado é processado no navegador.
- A biblioteca de projetos e os checkpoints de retomada usam IndexedDB no navegador/dispositivo.
- Os checkpoints podem conter o Blob do vídeo, transcrição, trechos de áudio concluídos e cortes.
- A biblioteca local não é backup, não sincroniza entre dispositivos e pode ser apagada pelo usuário ao limpar os dados do site/navegador.
- Projetos do YouTube guardam URL/ID e metadados. A reprodução usa o player oficial; o app não baixa nem armazena o audiovisual do YouTube.

### Serviços de IA já presentes no fluxo de áudio
- O endpoint `POST /api/transcribe` recebe um arquivo WAV, valida o payload e encaminha o áudio ao gateway de IA configurado no servidor.
- A função server-side `findClips` envia transcrição e objetivo do criador ao gateway de IA para selecionar cortes.
- Essas rotas/funções ainda não exigem sessão de usuário autenticada. O endpoint de transcrição exige Origin exato da própria origem ou Fetch Metadata `same-origin`/`none` quando Origin está ausente. Requisições sem ambos são rejeitadas. Isso é somente defesa CSRF, não autenticação; clientes não-browser ainda podem forjar cabeçalhos.
- Por isso, o estado atual é adequado apenas para desenvolvimento/preview controlado. Não publicar para uso geral até implementar autenticação, autorização por usuário, limites distribuídos e cotas.
- O código não deve expor `LOVABLE_API_KEY` ao navegador.

### Gemini e links do YouTube
- Os adaptadores Gemini são preparação técnica server-only. Não há chamada real, chave configurada pelo projeto nem integração ativa com a interface.
- A análise direta por URL deve aceitar somente vídeos públicos e exigir consentimento explícito para as condições do nível gratuito.
- Vídeos privados, não listados ou restritos não devem ser enviados ao Gemini por URL.
- O modo agentic é solicitado pelo adaptador, mas precisa ser validado em vídeo público autorizado antes de uso real.

## 2. Dados tratados por finalidade

| Finalidade | Dados envolvidos | Estado atual |
|---|---|---|
| Decodificar vídeo | Arquivo local, duração, quadros e áudio | Processamento no navegador |
| Transcrever | Trechos WAV e metadados técnicos do envio | Envio ao gateway de IA pelo servidor |
| Encontrar cortes | Transcrição, timestamps e objetivo do criador | Envio ao gateway de IA pelo servidor |
| Biblioteca/retomada | Vídeo Blob, transcrição, cortes, checkpoints | IndexedDB local |
| Prévia YouTube | URL/ID, timestamps e player incorporado | Player oficial; sem download |
| Análise Gemini por URL | URL pública, prompt e consentimento | Adaptador preparado; não conectado |

## 3. Regras obrigatórias antes da publicação

1. Exigir login e validar a sessão no servidor em todas as rotas/funções que consomem IA ou dados privados.
2. Derivar o identificador do proprietário da sessão autenticada; nunca aceitar `ownerId` do corpo enviado pelo navegador.
3. Autorizar cada leitura, gravação, renomeação, exportação e exclusão pelo proprietário.
4. Manter segredos exclusivamente no servidor e rotacionáveis.
5. Aplicar rate limiting distribuído e cotas por conta, além dos limites de tamanho/duração já implementados.
6. Definir política de retenção, exclusão, exportação e recuperação antes de criar bucket, Worker ou sincronização.
7. Informar claramente quais dados são enviados a cada provedor e obter consentimento específico antes do envio.
8. Não enviar vídeos privados/sensíveis ao nível gratuito do Gemini. A documentação do Google informa que URLs do YouTube aceitas devem ser públicas e que o recurso está em prévia; limites e condições podem mudar.
9. Testar exclusão em cascata, expiração de uploads multipart e limpeza de objetos temporários antes de habilitar armazenamento remoto.
10. Registrar apenas metadados operacionais necessários; não registrar chaves, conteúdo integral de áudio/vídeo, transcrições ou payloads sensíveis em logs.

## 4. Decisões ainda necessárias

| Decisão | Estado |
|---|---|
| Retenção de projetos e vídeos na nuvem | Pendente de aprovação |
| Cota de armazenamento por conta | Pendente de aprovação |
| Prazo de expiração de upload incompleto | Pendente de aprovação |
| Exclusão definitiva e eventual janela de recuperação | Pendente de aprovação |
| Provedor, região e contrato de armazenamento | Pendente de autorização/configuração |
| Política de retenção dos provedores de IA | Precisa ser revisada por provedor e modalidade |
| Exportação/portabilidade de projetos | Definir escopo antes da publicação |

Não inventar valores padrão para as decisões acima. O contrato técnico de nuvem recebe limites e cotas explícitos, mas ainda não cria recursos nem escolhe uma política por conta própria.

## 5. Referências de implementação

- `src/routes/api/transcribe.ts`
- `src/lib/transcription-upload.server.ts`
- `src/lib/clips.functions.ts`
- `src/lib/request-origin.server.ts`
- `src/lib/local-projects.ts`
- `src/lib/local-jobs.ts`
- `src/lib/cloud-video-storage.ts`
- `src/lib/gemini-youtube.server.ts`

## 6. Fontes externas relevantes

- [Google Gemini — compreensão de vídeo e URLs do YouTube](https://ai.google.dev/gemini-api/docs/video-understanding)
- [Google Gemini — Interactions API](https://ai.google.dev/api/interactions-api)

**Regra de liberação:** este rascunho não autoriza publicar, ativar integrações, criar serviços externos ou enviar mídia real. A publicação continua bloqueada até que as decisões e controles acima sejam implementados, testados e aprovados.


## Etapa 6 — verificação de objeto armazenado
O contrato agora inclui `completeCloudVideoRecord`, que só aceita concluir após receber fatos observados no servidor/provedor: chave exata, tamanho exato e Content-Type correspondente. A futura integração deve obter esses fatos por API server-side do provedor (por exemplo, HEAD após PUT ou resposta verificada após completar multipart). Não usar metadados enviados pelo navegador como prova de que o objeto foi armazenado corretamente. A privacidade do bucket e a autorização continuam pendentes.


## Etapa 6 — cotas e idempotência de upload
O helper `assertStorageQuota` valida somente a aritmética de uma fotografia da cota. Ele não reserva bytes nem evita que duas requisições concorrentes ultrapassem o limite. A implementação remota deverá usar uma operação atômica no banco para reservar `pendingBytes`, associada a uma chave de idempotência única por usuário/upload. Repetir a mesma iniciação deverá retornar o mesmo registro sem criar uma segunda reserva ou multipart. A reserva deverá ser liberada apenas depois de confirmar a limpeza do objeto/upload incompleto; após conclusão verificada no provedor, deverá ser convertida em bytes usados. Essas regras ainda não estão implementadas e exigem autenticação, banco e provedor autorizados.

A validação dos metadados também verifica tipos em runtime, pois dados recebidos por JSON não herdam a segurança dos tipos TypeScript.


## Autorização e isolamento por proprietário
O contrato agora oferece `validateCloudVideoMetadataForOwner` para comparar o proprietário dos metadados com a identidade autenticada resolvida no servidor. A rota de upload deverá fornecer a esse helper o UUID da sessão validada, nunca o valor informado pelo navegador. A função não autentica usuários e não substitui autorização no banco/provedor; isolamento de objetos e operações deverá ser imposto também pelas credenciais/controles server-side.

## Auditoria de endpoints de IA — bloqueio de publicação
A auditoria de 11/11/2026 identificou duas superfícies server-side que precisam receber autenticação antes de uso público:

- `POST /api/transcribe`: protege contra algumas submissões cross-origin e limita o corpo/WAV, mas não valida sessão. A defesa Origin/Fetch Metadata é somente CSRF best-effort; clientes não-browser podem omitir esses cabeçalhos, portanto isso não é controle de acesso.
- Server function `findClips` em `src/lib/clips.functions.ts`: valida formato, cronologia e tamanho da transcrição e limita tokens/retries, mas não valida sessão nem aplica cota/rate limit por conta.

Consequência: enquanto a chave do gateway estiver configurada e os endpoints acessíveis, não se deve presumir que chamadas anônimas estejam bloqueadas ou que o consumo de IA esteja limitado por usuário. A prévia deve permanecer controlada e o lançamento público bloqueado até a etapa 9 adicionar autenticação/autorização server-side e a etapa 10 implementar rate limiting/cotas. Não considerar Origin, Fetch Metadata, validação Zod ou limites de payload como substitutos de autenticação.


## Atualização da defesa CSRF — 11/11/2026
O helper `src/lib/request-origin.server.ts` deixou de aceitar requisições sem Origin e sem Fetch Metadata. Quando Origin está ausente, somente `Sec-Fetch-Site: same-origin` ou `none` é aceito; `same-site`, `cross-site`, valores desconhecidos e ausência de metadados são rejeitados. Testes automatizados cobrem os caminhos permitidos e negados. Essa mudança reduz a aceitação acidental de chamadas sem metadados, mas **não autentica**: clientes automatizados podem construir cabeçalhos, portanto sessão/autorização server-side e rate limiting distribuído continuam obrigatórios antes de publicação. CI desta revisão ainda pendente.
