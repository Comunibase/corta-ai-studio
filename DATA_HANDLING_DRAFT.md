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
- As rotas/funções de transcrição e seleção de cortes agora exigem sessão Supabase verificada no servidor. A seleção de cortes também verifica a sessão na server function; a defesa Origin/Fetch Metadata permanece uma camada CSRF adicional, não substituta da autenticação.
- As rotas usam cookies HttpOnly, renovação server-side e limites reais de corpo. Ainda faltam rate limiting distribuído, cotas por usuário, política de retenção/exclusão aprovada e homologação com projeto Supabase dedicado.
- O estado continua restrito a desenvolvimento/preview controlado; não publicar para uso geral antes de concluir esses controles e a validação real.
- O código não deve expor `LOVABLE_API_KEY` ao navegador.

### Gemini e links do YouTube
- O adaptador Gemini server-only está conectado à rota autenticada `POST /api/youtube-analysis` e à interface de resultados. A rota exige sessão Supabase, consentimento explícito para o nível gratuito e confirmação de vídeo público; a chave `GEMINI_API_KEY` permanece exclusivamente no servidor.
- Não há chave configurada nem chamada real ao provedor validada; a execução real continua bloqueada até configurar credenciais autorizadas e testar vídeo público consentido.
- A análise direta por URL aceita somente vídeos públicos e exige consentimento explícito para as condições do nível gratuito.
- Vídeos privados, não listados ou restritos não devem ser enviados ao Gemini por URL.
- O modo agentic é solicitado pelo adaptador, mas precisa ser validado em vídeo público autorizado antes de uso real.

## 2. Dados tratados por finalidade

| Finalidade | Dados envolvidos | Estado atual |
|---|---|---|
| Decodificar vídeo | Arquivo local, duração, quadros e áudio | Processamento no navegador |
| Transcrever | Trechos WAV e metadados técnicos do envio | Sessão Supabase exigida; envio ao gateway de IA pelo servidor |
| Encontrar cortes | Transcrição, timestamps e objetivo do criador | Sessão Supabase exigida; envio ao gateway de IA pelo servidor |
| Biblioteca/retomada | Vídeo Blob, transcrição, cortes, checkpoints | IndexedDB local |
| Prévia YouTube | URL/ID, timestamps e player incorporado | Player oficial; sem download |
| Análise Gemini por URL | URL pública, prompt, objetivo e consentimento | Rota autenticada e interface conectadas; chamada real aguarda chave e homologação |

## 3. Regras obrigatórias antes da publicação

1. Manter login e validação de sessão no servidor em todas as rotas/funções que consomem IA ou dados privados; verificar também novas rotas antes de habilitá-las.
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


## 5. Atualização de implementação — 13/11/2026
- A autenticação Supabase está implementada no código: login por e-mail/senha, verificação do usuário no servidor, renovação de sessão e cookies HttpOnly.
- `POST /api/transcribe`, `findClips` e `POST /api/youtube-analysis` exigem sessão autenticada. O identificador do usuário é obtido da resposta validada do Supabase, não de campos fornecidos pelo cliente.
- A análise YouTube está conectada à interface; os cortes aparecem numa tela própria com player oficial e intervalos selecionáveis, mesmo sem Blob local. A edição quadro a quadro e exportação MP4 ainda exigem o arquivo original autorizado.
- Login e análise YouTube limitam o corpo durante a leitura a 8 KiB, mesmo sem `Content-Length`; cookies renovados são devolvidos inclusive em erros de validação/provedor.
- CI no HEAD de código `b14ec1a389a8739b94775bbca89843069d01cbe2`: 36 arquivos/441 testes, lint e build aprovados (run 43350880038). A tela de resultados YouTube renderiza sem arquivo local, seleciona intervalos no player oficial e permite salvar o snapshot; a edição/exportação MP4 ainda exige o arquivo original autorizado.
- Projeto Supabase exclusivo, chaves de serviço e chamada real ao Gemini continuam pendentes; nenhum projeto de outro aplicativo foi reutilizado.
