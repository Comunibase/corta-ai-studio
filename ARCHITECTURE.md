# Arquitetura técnica — Corta AI Studio

Status: desenho de arquitetura baseado na branch `preview/novo-visual-roxo`. Este documento não declara serviços externos provisionados nem funcionalidades homologadas.

## 1. Estado comprovado

- Aplicação web em React + TanStack Start, com endpoints server-side.
- Upload de vídeo local e processamento inicial no navegador.
- Extração de áudio em blocos, transcrição e seleção de cortes por IA.
- Editor com timeline, legendas, reenquadramento/crop, multicâmera, B-roll, música e narração.
- Prévia e exportação atuais executadas no navegador; o MP4 é produzido/conferido pelo fluxo Mediabunny.
- Biblioteca e checkpoints locais em IndexedDB; backup portátil `.corta`.
- Análise YouTube por rota server-side Gemini, com consentimento e vídeo público; o resultado é um conjunto de cortes/timestamps exibido no player oficial. Para edição quadro a quadro e exportação, o arquivo original precisa ser fornecido localmente.
- A transcrição usa atualmente o Lovable AI Gateway (chave lida no servidor). A seleção de cortes de arquivo local usa Gemini 3.5 Flash-Lite via `POST /api/find-clips` (decisão P0-1); a server function `findClips` (Lovable AI Gateway) está congelada na fase privada.
- Há contratos/helpers para armazenamento remoto e ciclo de vida de uploads, mas nenhum bucket, endpoint de upload ou sincronização está ativo.
- O Supabase dedicado existe, mas a integração do runtime não está concluída; o README e o roadmap registram schema público sem tabelas/migrations de aplicação na última auditoria.
- O runtime de homologação é o preview Lovable (ver decisão P0-2 em HANDOVER.md §3). O destino de produção/hospedagem definitiva ainda não foi identificado; o target Cloudflare do Nitro é configuração de build e não comprova publicação em Cloudflare.
- Não há evidência de worker FFmpeg, fila durável de renderização ou armazenamento remoto de arquivos finais.

## 2. Arquitetura lógica desejada

```text
[Web App / Editor]
  |-- upload e leitura local
  |-- biblioteca IndexedDB + checkpoints
  |-- player / timeline / legendas / composição
  |
  +--> [API de análise]
  |      |-- transcrição em blocos
  |      |-- seleção editorial de cortes
  |      +-- análise YouTube (rota separada e consentida)
  |
  +--> [API de projetos e jobs - futura]
           |
           +--> [Banco transacional: Supabase - após configuração]
           |       projetos, jobs, estados, propriedade, tentativas
           |
           +--> [Object Storage privado: R2 ou alternativa autorizada]
           |       mídia fonte, proxies, assets, MP4 final
           |
           +--> [Fila durável - a escolher conforme runtime]
                   |
                   +--> [Worker de mídia isolado]
                           FFmpeg, composição, legendas,
                           crop, áudio e codificação MP4
```

A aplicação web continua sendo a interface e o plano de controle. O worker é o plano de execução de mídia. Não executar FFmpeg pesado dentro de uma requisição HTTP curta nem depender do navegador para trabalhos longos.

## 3. Responsabilidades por módulo

### A. Web app e editor
- Manter o editor e os recursos já construídos.
- Validar formato, tamanho, duração e parâmetros antes de iniciar tarefas.
- Mostrar progresso, estado, falhas recuperáveis e ações de cancelar/retomar.
- Manter a biblioteca local e os backups como capacidade independente da nuvem.
- Não armazenar chaves privadas nem credenciais de provedores no bundle do navegador.

### B. API server-side
- Autenticar a sessão privada de homologação no estágio atual.
- Validar origem, payload, limites e propriedade do recurso.
- Criar/consultar/cancelar jobs e emitir URLs temporárias somente quando o armazenamento remoto estiver aprovado.
- Orquestrar chamadas de IA por adaptadores de provedor; não acoplar a lógica editorial a um gateway específico.
- Não aceitar ownerId, caminho de storage ou endpoint de provedor arbitrários vindos do cliente.

### C. Banco transacional
Quando ativado, persistir metadados e estados, não blobs grandes:
- projeto e proprietário;
- job, tipo, estado, progresso, timestamps e tentativa;
- referência ao objeto de entrada/saída;
- perfil de exportação e parâmetros validados;
- erros operacionais sanitizados e histórico de transições.

Estados mínimos sugeridos: `queued`, `uploading`, `processing`, `rendering`, `completed`, `failed`, `cancel_requested`, `cancelled`, `expired`.

Toda transição deve ser validada no servidor. A conclusão exige verificação do objeto final no storage, incluindo chave, tamanho e MIME reais; metadados declarados pelo navegador não bastam.

### D. Object storage privado
- Bucket privado, sem leitura pública.
- Chaves geradas pelo servidor e separadas por proprietário/projeto/job.
- Upload simples ou multipart com manifesto validado, idempotência e abort.
- Download por URL assinada de curta duração.
- Limpeza de multipart abandonado, arquivos temporários e saídas expiradas.
- Cotas com reserva atômica no banco para evitar ultrapassagem por uploads concorrentes.

R2 é uma opção já preparada nos contratos do projeto, mas não está autorizado/configurado como serviço ativo. A escolha final depende do runtime, credenciais e política de retenção aprovados.

### E. Fila e worker de mídia
- Fila durável com entrega pelo menos uma vez; handlers idempotentes.
- Worker isolado em runtime compatível com FFmpeg e com limites explícitos de CPU, RAM, disco e duração.
- Buscar mídia por URL assinada ou stream autorizado; validar tamanho e checksum.
- Renderizar em arquivo temporário e só publicar o resultado após validação completa.
- Reportar progresso por etapas; suportar cancelamento cooperativo, timeout, retry limitado e retomada segura.
- Remover temporários em sucesso, falha e cancelamento.

Perfis iniciais: vertical 9:16 e horizontal 16:9; resoluções 720p e 1080p. Preservar a lógica editorial e de composição já existente, evitando duplicar regras entre preview e render final.

### F. Adaptadores de IA
- Separar transcrição, seleção editorial e análise YouTube.
- Manter prompts, schemas e validações no domínio do Corta AI.
- Tornar o provedor configurável por servidor, com timeout, limites, telemetria sanitizada e erros tipados.
- Não trocar o provedor atual nem adicionar uma quarta IA nesta etapa sem teste de qualidade, custo, disponibilidade e autorização.
- A análise de URL YouTube permanece sujeita a acesso público, consentimento e limitações do provedor. Não baixar nem contornar restrições da plataforma.

## 4. Fluxos de produto

### Vídeo local
1. Usuário seleciona arquivo local.
2. App valida arquivo e cria projeto local.
3. Extrai áudio/quadros e gera checkpoints.
4. Transcreve e seleciona cortes.
5. Usuário revisa/edita no editor.
6. Exportação atual no navegador continua disponível como caminho existente, sujeita à homologação.
7. Futuro caminho de renderização remota: upload privado -> job durável -> worker -> validação MP4 -> download assinado.

### Link do YouTube
1. Validar URL e exigir confirmação de vídeo público/consentimento.
2. Chamar o adaptador Gemini server-side.
3. Mostrar cortes e timestamps no player oficial.
4. Para edição completa/exportação, solicitar o arquivo original autorizado.
5. Não alegar que a análise por URL já produziu um MP4.

## 5. Segurança e privacidade

- Fase atual: somente operador privado de homologação; não implementar visitantes, sessões anônimas, multiusuário ou cadastro público.
- Manter segredo de acesso, tokens e chaves exclusivamente no servidor.
- Nenhum endpoint caro pode ser aberto sem autenticação, cotas e proteção contra abuso.
- Aplicar autorização por proprietário em todo acesso futuro a projetos/arquivos.
- Definir retenção, exclusão, exportação, região e política de recuperação antes de ativar nuvem.
- Não registrar conteúdo integral de mídia, transcrições ou segredos em logs.
- Não enviar vídeos privados/sensíveis a provedores externos sem autorização específica.

## 6. Dependências externas que bloqueiam a implementação do worker

1. Identificar e autorizar o runtime/host real de hospedagem. Para a homologação (Etapa 11), o runtime é o preview Lovable — decisão P0-2 (10/12/2026). O item continua aberto apenas para o runtime de produção/worker.
2. Confirmar que esse runtime aceita processos de mídia longos ou escolher um worker/container separado.
3. Definir banco e migrations mínimas para jobs/propriedade/quotas.
4. Escolher e autorizar storage privado; definir região, retenção, limites e exclusão.
5. Escolher fila durável compatível com o runtime.
6. Cadastrar segredos no ambiente real, nunca no Git.
7. Definir política de custo/limites por vídeo, duração e resolução.

Não presumir Cloudflare Workers, Supabase Edge Functions, R2 ou qualquer outro serviço como já conectado. O target de build, por si só, não confirma runtime operacional.

## 7. Plano de implementação sem retrocesso

### Etapa A — fechar base e inventário
- [x] CI do commit `2983a9d047b9c6aea207dd60721484dad57b4d91`: lint, testes unitários e build aprovados.
- [x] Inventariar os fluxos locais, YouTube, IndexedDB, exportação browser e contratos de storage.
- [x] Registrar limites reais e dependências ainda ausentes neste documento.
- [ ] Confirmar o estado do preview após a CI e executar a homologação manual no dispositivo-alvo.

### Etapa B — estabilizar o produto atual
- [ ] Executar o roteiro manual de upload, transcrição, seleção, editor, legendas, retomada, backup e exportação em desktop e Android.
- [ ] Registrar falhas com arquivo de teste, navegador, etapa e evidência; corrigir sem reimplementar o que já está coberto.
- [ ] Homologar o fluxo YouTube separadamente, com vídeo público e consentimento, sem confundir timestamps com arquivo exportável.
- [ ] Remover a dependência do Lovable AI Gateway somente após escolher e testar uma rota de provedor autorizada, preservando contratos e prompts.

### Etapa C — preparar runtime e serviços
- [ ] Identificar runtime efetivo e seus limites.
- [ ] Aprovar storage, banco, fila, região, retenção e política de custos.
- [ ] Criar migrations e políticas mínimas somente depois das decisões.
- [ ] Configurar segredos no ambiente real e validar acesso privado.

### Etapa D — worker e renderização remota
- [ ] Implementar fila durável e máquina de estados idempotente.
- [ ] Implementar worker FFmpeg isolado e pipeline de upload/download privado.
- [ ] Renderizar MP4 9:16/16:9 em 720p/1080p.
- [ ] Validar áudio, legendas, crop, multicâmera e B-roll contra a prévia.
- [ ] Testar cancelamento, retry, retomada, concorrência, arquivos grandes e limpeza.

### Etapa E — homologação e abertura
- [ ] Homologar em Android e desktop com arquivos reais autorizados.
- [ ] Corrigir regressões até todos os fluxos prioritários passarem.
- [ ] Só após aceite explícito, desenhar login/cadastro público, multiusuário, cotas e publicação.

## 8. Critério de conclusão

O Corta AI não será considerado pronto porque a CI passou ou porque o preview abre. A conclusão exige: fluxos ponta a ponta aprovados com mídia real; MP4 reproduzível fora do navegador; áudio/legendas/enquadramento consistentes com a prévia; retomada/cancelamento seguros; isolamento de dados; e execução comprovada no runtime escolhido.

## 9. Regras de trabalho do repositório

- Alterações de código e documentação somente pelo GitHub.
- Lovable somente para visualizar o preview.
- Trabalhar na branch `preview/novo-visual-roxo` ou em feature branch derivada dela.
- Não alterar `main`, publicar ou mesclar PR sem autorização explícita.
- Não repetir etapas concluídas nem declarar homologação sem evidência.


## 10. Decisões P0-1 e P0-2 (10/12/2026)

### P0-1 — Seleção de cortes oficial

Na fase privada, a seleção de cortes de arquivo local usa exclusivamente
`POST /api/find-clips` com Gemini 3.5 Flash-Lite, sessão privada do
operador e consentimento explícito por execução
(`videoVisibility: "test"`). A server function `findClips`
(`src/lib/clips.functions.ts`, Lovable AI Gateway /
`openai/gpt-6-astra`) está congelada e não deve ser chamada pela UI; sua
autenticação foi alinhada para sessão privada apenas e seu schema carrega
`consent` opcional com verificação obrigatória no handler, sem apagar os
builders/schema compartilhados com a rota oficial. O piloto multimodal
(`src/lib/gemini-pilot.server.ts`) é adaptador de teste sem chamador em
produção e não deve ser exposto em rota sem decisão explícita. A
transcrição (`POST /api/transcribe`, Lovable AI Gateway) e a análise
YouTube (`POST /api/youtube-analysis`, Gemini 3.5 Flash-Lite) são
caminhos separados e não são alterados por esta decisão.

### P0-2 — Runtime oficial de homologação: preview Lovable

O runtime oficial da Etapa 11 é o preview Lovable
`https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app`
(projeto `bc476874-6ce5-4433-8dd7-e050cd3561a5`, `is_published=false`),
sincronizado com o HEAD da branch `preview/novo-visual-roxo`. Limites:
sem FFmpeg server-side, sem fila durável, sem storage remoto (R2) e sem
sincronização entre dispositivos; segredos server-side somente no painel
do Lovable; sessão privada de 8 horas. O runtime de produção e o worker
de mídia continuam sem decisão — não presumir Cloudflare Workers,
Supabase Edge Functions ou R2 como conectados. Detalhes e evidências em
HANDOVER.md §3.

## Auditoria do runtime efetivo — 05/12/2026

- O projeto Lovable `bc476874-6ce5-4433-8dd7-e050cd3561a5` aponta para o preview `https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app` e informa `latest_commit_sha` igual ao HEAD da branch de preview no momento da consulta.
- O projeto Lovable está com `is_published=false`; o agente está `needs_attention` por `out_of_credits`. Portanto, não há publicação de produção confirmada nem rebuild disponível confirmado nesta auditoria.
- O preview não pôde ser aberto pela ferramenta de inspeção web nesta sessão; isso não prova indisponibilidade para o usuário, apenas ausência de verificação externa por esse canal.
- `vite.config.ts` usa `@lovable.dev/vite-tanstack-config`; o comentário do pacote informa Nitro com Cloudflare como target padrão de build. Isso descreve o target de build, não comprova Worker publicado, domínio, bindings, secrets ou limites do runtime ativo.
- `src/server.ts` exporta um handler compatível com `fetch(request, env, ctx)`, mas esse formato também não comprova implantação ou configuração de Cloudflare.
- `package.json` contém scripts de desenvolvimento, teste e build; o workflow `.github/workflows/ci.yml` executa somente lint, testes e build. Não existe workflow de deploy identificado nessa branch.
- Não foram encontrados `wrangler.toml/json/jsonc`, `Dockerfile`, `fly.toml`, `render.yaml` ou configuração equivalente nos arquivos inspecionados. Não há evidência suficiente para atribuir a hospedagem a Cloudflare, Render, Railway, Fly.io ou outro host.

### Decisão operacional

1. Manter Lovable somente como preview visual, sem tentar transformá-lo em ambiente de execução do worker.
2. Não instalar FFmpeg nem criar fila/worker ainda.
3. Antes de escolher o runtime, obter confirmação do host que realmente serve as rotas server-side do preview e se ele oferece configuração de secrets, logs, limites de duração, memória, disco e deploy de funções.
4. Se o preview não oferecer processamento longo e controlável, manter o app web separado e hospedar o worker FFmpeg em runtime de container próprio, conectado por API autenticada e fila durável.
5. Não publicar, configurar credenciais ou criar serviços externos sem confirmação do usuário e acesso autorizado.

## Auditoria complementar de sessão privada e rotas de IA — 05/12/2026

- [x] Reconfirmado no HEAD atual que `/api/transcribe`, `/api/find-clips` e `/api/youtube-analysis` verificam a sessão HMAC privada do operador antes de chamar os provedores; as três também aplicam verificação same-origin.
- [x] O endpoint `/api/test-session` limita o corpo de autenticação a 1 KiB, aplica timeout de leitura de 5 segundos, usa comparação de chave sem saída antecipada e emite cookie HttpOnly/SameSite=Strict com validade de 8 horas.
- [x] A sessão falha fechada quando o segredo está ausente/inválido, o cookie está malformado/expirado/adulterado ou a operação criptográfica falha.
- [x] A suíte cobre assinatura, expiração, adulteração, segredo mínimo, comparação da chave e limpeza do cookie. Os handlers HTTP das três rotas de IA também são invocados diretamente por testes de integração com provedores simulados; cobertura e limites estão detalhados na seção “Testes de integração HTTP das rotas de IA”.
- [ ] O endpoint de autenticação privada ainda não possui rate limiting. Para a homologação exclusiva de um operador, manter o segredo gerado aleatoriamente com alta entropia (mínimo de 32 caracteres); antes de qualquer exposição pública, aplicar limite de tentativas no host/edge ou em mecanismo compartilhado e persistente. Não simular proteção distribuída com contador em memória.
- [ ] O runtime que executa as rotas server-side continua sem identificação comprovada. Portanto, não é possível aplicar ou validar configuração de secrets, limite na borda, logs ou métricas do host nesta etapa.
- [x] CI do HEAD `d5a50cc357769b75d3c5ceae5122a22659973942`: workflow run `47483077944` concluído com sucesso; job de lint, testes unitários e build de produção aprovado.
- [x] PR #1 continua aberto em rascunho, sem merge; `main` permanece intacta. Nenhum segredo, serviço externo ou configuração de hospedagem foi alterado.

**Próxima dependência real:** identificar o host que serve as rotas do preview e obter acesso autorizado à configuração server-side. Só então configurar a chave privada e os provedores e iniciar os testes ponta a ponta com mídia autorizada.

## Revisão estática complementar das entradas de IA — 05/12/2026

- [x] Reinspecionada a leitura limitada de corpos: o limite é aplicado durante o consumo do stream, inclusive sem `Content-Length` ou com valor declarado incorreto; cancelamento é propagado ao leitor.
- [x] Reinspecionada a transcrição: aceita somente multipart, um único arquivo no campo `file`, WAV PCM mono canônico de 16 kHz/16-bit, tamanho entre 46 bytes e 8 MiB; o conteúdo é validado antes de ser encaminhado ao gateway.
- [x] Reinspecionada a seleção de cortes: exige JSON, valida entrada por schema, limita o corpo a 6 MiB, aplica timeout/cancelamento e limita retries do SDK a zero.
- [x] Reinspecionada a análise YouTube: limita corpo a 8 KiB, exige vídeo público e consentimento explícito, valida URL pelo parser YouTube, aplica timeout de 180 s e valida duração/estrutura/timestamps do resultado antes de retornar.
- [x] O adaptador Gemini não inclui o corpo de erro do provedor na exceção pública; retries ficam restritos a status transitórios e no máximo três tentativas.
- [x] A lacuna de testes de handlers HTTP foi fechada na rodada de 05/12/2026; ver a seção “Testes de integração HTTP das rotas de IA” abaixo. A cobertura adicionada não substitui homologação do runtime nem chamadas reais aos provedores.
- [ ] Ainda falta homologação real no preview com sessão privada e chaves server-side; os testes unitários e a revisão estática não comprovam conectividade nem comportamento do runtime.
- [ ] O diagnóstico detalhado de erro da rota de seleção de cortes deve permanecer restrito ao operador privado; antes de expor qualquer interface pública, remover detalhes internos da resposta ao cliente e manter apenas códigos/IDs de correlação sanitizados.

**Resultado da revisão estática:** não foi encontrada evidência suficiente para alterar a lógica de entrada sem risco de duplicar validações já existentes. A cobertura de handlers HTTP foi adicionada posteriormente e está registrada na seção abaixo. A dependência restante é identificar o runtime efetivo para executar homologação ponta a ponta. Nenhum segredo ou serviço externo foi configurado.


## Testes de integração HTTP das rotas de IA — 05/12/2026

- [x] Adicionado `src/routes/api/ai-routes.integration.test.ts`, invocando os handlers HTTP de transcrição, seleção de cortes e análise YouTube com dependências externas simuladas.
- [x] Coberta a exigência de sessão privada antes de qualquer chamada ao provedor nas três rotas; também são verificados same-origin, limite de corpo YouTube sem depender de `Content-Length`, consentimento explícito e rejeição de entradas inválidas.
- [x] A verificação de ausência de chamada à IA na seleção de cortes foi conectada aos spies reais de criação do provider e de `generateText`, evitando uma asserção sem efeito.
- [x] CI no HEAD `6e5721a801a07a2f6ee0fdeb370715a5e2e13d1c`: **43 arquivos de teste, 508 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/47545111702.
- [ ] Estes testes são de handlers com provedores simulados; não comprovam chamadas reais a Gemini/Lovable AI Gateway, configuração de segredos, navegador ou ambiente de hospedagem.
- [ ] O runtime que serve as rotas continua sem identificação comprovada. A árvore do repositório não contém configuração de deploy identificável; o target Cloudflare padrão do Nitro continua sendo somente uma configuração de build.
- [ ] O projeto Lovable aponta para o HEAD `6e5721a`, mas está `needs_attention/out_of_credits`; não há rebuild/atualização da prévia confirmado nesta consulta.

**Próxima ação segura:** obter evidência do host/runtime efetivo e seus controles de ambiente. Não configurar segredo, serviço, worker ou deploy até esse runtime estar identificado e autorizado. A homologação real no preview continua pendente.

## Redesign profissional — 11/12/2026

Onde mora cada peça do redesign (branch `preview/novo-visual-roxo`):

- Identidade: logo real do usuário em `public/logo-full.png`, `logo-mark.png`, `logo-watermark.png` e `favicon.png` (recortes da arte dele, sem redesenho); paleta violeta→ciano (#7C3AED → #22D3EE) sobre fundo escuro, tema escuro no app inteiro.
- Legendas: `caption-presets.ts` guarda a tabela de presets (10 presets + Fina legada, fontes Google, karaokê, MAIÚSCULAS, palavras por bloco 2–5) e o `drawCaptionLine` compartilhado entre prévia e export, garantindo paridade de desenho no canvas; a galeria fica na aba Legendas, com "Voltar ao texto falado".
- Modos de vídeo: `videoMode`/`videoModeFromLegacy`/`applyVideoMode` em `clips.ts` (Fundo desfocado / Recortado / Original, cartões na aba Vídeo; "Seguir rosto" só no modo Recortado).
- Fundo desfocado: segundo `<video>` sincronizado na prévia e desenho cover com `ctx.filter` + fallback sem blur no export.
- Gancho: overlay DOM na prévia e desenho no canvas nos primeiros 3s, liga/desliga por `hookEnabled`, texto editável.

Regras que continuam valendo: P0-1 — só Gemini 3.5 Flash-Lite na seleção de cortes, sem fallback multi-IA; sem download de YouTube; entrega final sempre MP4; operador privado, sem login público/multiusuário antes dos testes funcionais. Nada do redesign foi homologado com vídeo real ainda (Etapa 11 pendente).
