## Auditoria do modo de testes sem conta — 03/12/2026

- [x] Confirmado no código: `/api/youtube-analysis`, `/api/transcribe` e a server function `findClips` exigem sessão Supabase; hoje retornam 401 quando não há usuário autenticado.
- [x] Confirmado no frontend: a análise YouTube abre a tela de login após 401; a tela de login/cadastro está embutida na rota principal e os handlers chamam `/api/auth/login` e `/api/auth/signup`.
- [x] Os segredos `GEMINI_API_KEY` e `LOVABLE_API_KEY` são lidos no servidor; não há evidência nos arquivos inspecionados de que sejam enviados ao navegador.
- [x] A verificação de mesma origem existente é uma defesa CSRF, não autenticação nem proteção contra clientes automatizados. Limites de tamanho e timeout também não substituem rate limiting.
- [x] A documentação atual do Supabase confirma suporte a usuários anônimos: eles não precisam de e-mail/senha, recebem identidade JWT própria e assumem a role Postgres `authenticated`; são diferentes da chave pública `anon`. O projeto precisa permitir anonymous sign-ins. A Supabase recomenda CAPTCHA/Turnstile e informa limite padrão de 30 criações por IP/hora; contas anônimas não são removidas automaticamente.
- [ ] Arquitetura recomendada para o modo sem login: sessão anônima Supabase invisível ao usuário, mantida em cookie HttpOnly no servidor; não liberar endpoints caros como APIs públicas sem identidade e cotas.
- [ ] Antes de implementar: confirmar/ativar anonymous sign-ins no projeto dedicado; definir limites de uso para Gemini/transcrição por sessão anônima e por IP, mecanismo distribuído/persistente, retenção/limpeza de usuários anônimos e tratamento de CAPTCHA para criação abusiva.
- [ ] Revisar RLS antes de habilitar usuários anônimos, pois eles usam a role `authenticated`; nenhuma tabela de aplicação existe no schema `public` até a última verificação, portanto não criar políticas genéricas.
- [ ] Não foi feita alteração de código nesta auditoria. Autenticação tradicional permanece preservada e adiada; modo anônimo ainda não está implementado nem testado.

## Decisão de produto — testes funcionais sem login (03/12/2026)

- [x] Decisão confirmada pelo usuário: durante a etapa de testes funcionais, o Corta AI Studio não deverá exigir login nem cadastro.
- [ ] Adiar a ativação e os fluxos de autenticação de usuários até que o usuário conclua os testes de funcionamento e autorize essa etapa.
- [ ] Antes de liberar o uso sem conta, revisar no GitHub as rotas e telas que hoje dependem de sessão; não basta esconder a tela de login. Garantir que nenhuma chave privada seja exposta no cliente e que endpoints de IA/armazenamento tenham controles contra abuso compatíveis com o ambiente de teste.
- [ ] Preservar os testes unitários e a implementação existente de autenticação; não remover nem considerar a autenticação validada/concluída.
- [ ] Supabase permanece disponível para preparação do banco e serviços necessários, mas não criar tabelas/políticas sem desenho e necessidade definidos.
- [ ] Lovable permanece exclusivamente como visualização do preview. Todas as alterações de código e documentação devem ocorrer no GitHub.
- [ ] Não publicar, mesclar o PR nem alterar `main` sem autorização explícita.


## Auditoria de destino de execução e dependências — 03/12/2026

- [x] Revalidado no GitHub: a configuração Vite usa `@lovable.dev/vite-tanstack-config`; o comentário de configuração informa que Nitro usa Cloudflare como destino padrão de build. Isso é apenas um default do build, não evidência de hospedagem/deploy efetivo.
- [x] Verificados arquivos de configuração comuns de deploy: não foram encontrados `wrangler.toml/json/jsonc`, `netlify.toml`, `vercel.json` ou `Dockerfile`; o workflow existente é CI de lint, testes e build, não deploy.
- [x] Confirmado que não há ferramenta Supabase conectada para alterar Auth settings/ativar anonymous sign-ins. Não foi feita tentativa de contornar isso via API ou ferramenta não autorizada.
- [x] As rotas `/api/youtube-analysis`, `/api/transcribe` e `findClips` permanecem protegidas por sessão Supabase. Não foram abertas nem alteradas.
- [ ] Bloqueio externo para implementar e validar cookies/sessões: identificar o runtime/host real de testes e configurar nele `SUPABASE_URL` e `SUPABASE_ANON_KEY` de forma segura. Não presumir Cloudflare com base no default Nitro.
- [ ] Confirmar/ativar anonymous sign-ins no projeto Supabase dedicado por meio do painel/controle autorizado; depois testar a criação e renovação de sessão no runtime real.
- [ ] Antes de liberar IA para sessões anônimas, implementar cotas persistentes por identidade e IP, controles de abuso e política de retenção/limpeza. Não usar rate limit apenas em memória.
- [ ] Não foi feita alteração funcional de código nesta auditoria. Autenticação tradicional continua preservada e adiada; modo convidado ainda não está implementado nem validado.
- [x] Mantidas as regras: GitHub é a única fonte de alteração de código; Lovable apenas visualização; PR permanece draft e sem merge; `main` intacta.



## Retomada — fluxo de testes funcionais sem conta (03/12/2026)

- [x] Reinspecionada a branch `preview/novo-visual-roxo` e o PR #1; não houve alteração na `main`.
- [x] Auditoria do frontend: biblioteca IndexedDB, abertura de projetos locais, edição dos cortes, timeline, ajustes de legendas e exportação no navegador não dependem de sessão Supabase depois que há um projeto/mídia local disponível.
- [x] Auditoria dos pontos de IA: `/api/transcribe`, `findClips` e `/api/youtube-analysis` validam sessão Supabase no servidor. Sem sessão, transcrição, seleção de cortes e análise de YouTube não executam.
- [x] Confirmado que a tela de login é acionada pelo frontend após resposta 401; esconder apenas essa tela não habilitaria o processamento e deixaria o usuário sem explicação funcional.
- [x] Confirmado que as chaves Gemini e Lovable continuam sendo lidas no servidor; não foi encontrada justificativa para expor credenciais no navegador.
- [ ] Implementar modo de testes sem conta para IA somente depois de existir identidade temporária verificável e cotas persistentes por identidade/IP. Não remover a autenticação dos endpoints nem aceitar chamadas anônimas irrestritas.
- [ ] Definir backend de quota persistente e política de expiração/limpeza; rate limiting em memória não é suficiente para ambiente serverless/múltiplas instâncias.
- [ ] Identificar e autorizar o runtime/host real do preview e configurar nele as variáveis do projeto Supabase exclusivo, caso a solução aprovada use identidade anônima Supabase.
- [ ] Revisar CAPTCHA/limites de criação de identidade temporária e RLS antes de ativar sign-ins anônimos; não criar tabelas nem políticas genéricas sem desenho.
- [ ] Depois da implementação, adicionar testes automatizados para sessão temporária, limites concorrentes, expiração, falha fechada quando o storage de cotas estiver indisponível e isolamento por identidade/IP.
- [ ] Homologar no preview sem login: biblioteca, edição, timeline, legendas, backup e exportação local. Registrar dispositivo/navegador no runbook; não marcar testes físicos como aprovados sem execução.
- [ ] Homologar transcrição, seleção de cortes e YouTube sem login somente após o controle de abuso persistente estar ativo e com credenciais autorizadas.
- [x] Nenhuma autenticação foi removida, nenhum endpoint foi aberto, nenhum serviço externo/segredo foi configurado e nenhum teste real de provedor foi alegado.
- [x] PR #1 permanece draft e sem merge; Lovable continua somente como visualização; `main` permanece intacta.

**Bloqueio atual:** não é seguro liberar as rotas de IA sem login enquanto não houver identidade temporária e quota persistente. A próxima implementação funcional depende da escolha/autorização do backend de quota e do ambiente real de execução; até lá, avançar somente nos testes locais que não chamam serviços de IA.


## Auditoria Supabase — confirmação do projeto dedicado (03/12/2026)

- [x] Confirmado na organização Supabase o projeto exclusivo `corta-ai-studio` (ref `iervzrytwkkebdgksguc`), região `sa-east-1`, status `ACTIVE_HEALTHY` e URL `https://iervzrytwkkebdgksguc.supabase.co`.
- [x] Confirmado que o projeto `hitmaker-studio-ai` é outro projeto, com ref distinta; não reutilizar nem migrar dados entre eles.
- [x] Confirmada a existência de chave publishable ativa para o Corta AI; não copiar chave de serviço/segredo para cliente ou repositório.
- [x] Confirmado que o projeto Supabase está provisionado, mas ainda não inicializado para o app: schema `public` sem tabelas, sem migrations aplicadas e sem Edge Functions.
- [x] Confirmado no código da branch que a autenticação server-side depende de `SUPABASE_URL` e `SUPABASE_ANON_KEY`; o arquivo `.env.example` agora aponta para a URL correta do projeto exclusivo.
- [ ] Configurar `SUPABASE_URL` e `SUPABASE_ANON_KEY` no ambiente de execução real do servidor Corta AI. O acesso disponível nesta sessão não permite gravar secrets no host; não colocar credenciais privadas no GitHub nem usar Lovable como ambiente de desenvolvimento.
- [ ] Verificar/ativar o provedor de autenticação anônima no Supabase e configurar proteção antiabuso (CAPTCHA/Turnstile e limites), após definir a experiência temporária.
- [ ] Desenhar e aplicar migrations de cotas persistentes com RLS e isolamento por identidade antes de liberar endpoints de IA sem login.
- [ ] Testar cadastro, login, refresh, logout e identidade temporária no ambiente real, sem marcar a conexão como concluída antes dos testes.
- [x] Não foi criado outro projeto Supabase; o projeto dedicado existente foi preservado.

**Estado correto:** Supabase dedicado existe e está saudável; integração do Corta AI ainda não está concluída porque as variáveis do servidor não foram configuradas e o banco permanece vazio.


## Diretriz atualizada — testes funcionais privados antes de login/usuários (04/12/2026)

- [x] Decisão mais recente do usuário prevalece sobre as notas anteriores: durante a homologação, o Corta AI será utilizado exclusivamente pelo próprio usuário.
- [x] Não configurar visitantes, sessões anônimas, cadastro público, múltiplos usuários nem cotas de usuários nesta fase.
- [x] PR #2 (`fix/transcription-guest-session`) fechado sem merge por mudança de escopo. Branch preservada como histórico; não incorporar suas alterações ao preview ou à main.
- [x] A migration de cotas já aplicada no Supabase permanece inativa/não utilizada pelo app; não habilitar recursos ou segredos adicionais por causa dela.
- [ ] Definir e implementar somente o acesso privado necessário ao operador de testes, sem abrir endpoints de IA ao público e sem expor chaves no navegador.
- [ ] Testar ponta a ponta todas as funcionalidades: upload local, transcrição, análise/seleção inteligente, edição de cortes, legendas, exportação, retomada de tarefas, biblioteca local e análise via YouTube (respeitando consentimento e disponibilidade dos provedores).
- [ ] Corrigir regressões e repetir os testes até que cada fluxo esteja comprovadamente funcional.
- [ ] Somente após aceite explícito do usuário, planejar e implementar login/cadastro de usuários, perfis, cotas e controles de abuso para a futura abertura do app.

**Regra de execução:** durante a fase atual, não implementar infraestrutura de visitantes nem sistema multiusuário. Priorizar a validação funcional do produto em ambiente privado. GitHub permanece como fonte das alterações; Lovable apenas para visualizar o preview; não alterar a `main` nem publicar sem autorização.


## Acesso privado para homologação — PR #3 (04/12/2026)

- [x] Criada branch isolada `feature/private-test-mode` a partir de `preview/novo-visual-roxo`.
- [x] Implementada chave de acesso exclusiva do operador, validada somente no servidor.
- [x] Implementada sessão assinada com HMAC-SHA256, cookie HttpOnly/SameSite=Strict/Secure em HTTPS e expiração em 8 horas.
- [x] Integrado o modo privado ao autenticador compartilhado pelas rotas de transcrição, seleção inteligente de cortes e análise YouTube.
- [x] Criada tela inicial de chave privada; sem e-mail, senha, cadastro de visitantes ou multiusuário.
- [x] Adicionado comando para bloquear a sessão no navegador.
- [x] Login/cadastro Supabase retornam 404 enquanto o segredo privado de homologação estiver configurado.
- [x] Adicionados testes unitários para segredo, comparação da chave, assinatura, adulteração do cookie e autenticação do operador sem conta Supabase.
- [x] Criado PR #3 como draft para `preview/novo-visual-roxo`; sem merge e sem alterações na `main`.
- [ ] Aguardar CI completo (lint, testes e build) e corrigir qualquer falha antes de pedir merge no preview.
- [ ] Configurar `CORTA_PRIVATE_TEST_SECRET` como segredo no runtime efetivo do preview. Gerar valor aleatório forte (ex.: `openssl rand -hex 32`); nunca colocar o valor no GitHub nem em variável `VITE_*`.
- [ ] Confirmar que o preview recebe a variável server-side e mostra a tela de acesso privado.
- [ ] Após merge autorizado na branch de preview e atualização do preview, operador informa a chave na tela; sessão dura até 8 horas.
- [ ] Testar ponta a ponta upload, transcrição, seleção de cortes, análise YouTube, edição, legendas, retomada, biblioteca local e exportação.
- [ ] Somente depois de aceite funcional explícito do usuário, planejar login/cadastro público e multiusuário.

**Escopo:** este acesso é apenas uma chave privada de homologação, não é sistema de contas. Não habilitar visitantes, usuários anônimos, cotas públicas ou login/cadastro de usuários durante a fase de testes. GitHub continua como fonte de código e Lovable somente para visualização do preview.


### Atualização — PR #3 integrado ao preview (04/12/2026)

- [x] CI do PR #3 no HEAD `774075361f14214ec91726c6c2b061bf94384a38`: lint, testes e build de produção aprovados.
- [x] PR #3 mesclado por squash exclusivamente em `preview/novo-visual-roxo`; merge commit `0e472e0126b1c88f1ae1425c6f23c8e1b79bb5e6`.
- [x] CI pós-merge do commit `0e472e0126b1c88f1ae1425c6f23c8e1b79bb5e6`: lint, testes e build de produção aprovados.
- [x] Projeto Lovable Corta AI Studio identificado (ID `bc476874-6ce5-4433-8dd7-e050cd3561a5`) e `latest_commit_sha` confirmado igual ao merge commit; status do preview Lovable `ready`.
- [ ] Runtime efetivo de hospedagem ainda precisa ser identificado antes de cadastrar variáveis server-side. O README informa que o host/runtime real não está confirmado; o plugin de build Nitro usa Cloudflare como target padrão, mas isso, sozinho, não comprova que exista um Worker publicado ou que esse seja o host ativo.
- [ ] Configurar no runtime correto `CORTA_PRIVATE_TEST_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `GEMINI_API_KEY` (e validar se a transcrição usa `LOVABLE_API_KEY`) sem expor valores no repositório ou no navegador.
- [ ] Confirmar que a rota `/api/test-session` responde no preview e que a tela privada permite sessão somente após a chave server-side ser configurada.
- [ ] Iniciar homologação funcional ponta a ponta com mídia própria/autorizada. Não declarar transcrição, análise YouTube ou seleção por IA aprovadas apenas com CI.


## Estrutura da arquitetura técnica — 05/12/2026

- [x] Inventariados os fluxos e limites atuais da aplicação, análise local, análise YouTube, biblioteca IndexedDB, exportação browser e contratos de armazenamento.
- [x] Criado `ARCHITECTURE.md` com arquitetura lógica, responsabilidades, estados de job, fluxos de produto, segurança, dependências externas, plano de implementação e critérios de conclusão.
- [x] Confirmado que o commit `2983a9d047b9c6aea207dd60721484dad57b4d91` passou em lint, testes unitários e build nas execuções de push e pull request.
- [ ] Próxima etapa: homologar o fluxo local atual no preview e identificar o runtime real antes de implementar fila, storage remoto ou worker FFmpeg.
- [x] Nenhum serviço externo foi provisionado, nenhuma credencial foi criada e nenhum worker foi declarado como existente.
- [x] PR #1 permanece aberto em rascunho; `main` não foi alterada. GitHub segue como fonte de código e Lovable somente como visualização.


## Auditoria do runtime — 05/12/2026

- [x] Consultado o projeto Lovable: preview associado ao projeto correto e `latest_commit_sha` sincronizado com o HEAD da branch no momento da consulta.
- [x] Confirmado `is_published=false` e status do agente `needs_attention/out_of_credits`; não há publicação de produção confirmada nem rebuild confirmado.
- [x] Reinspecionados `vite.config.ts`, `src/server.ts`, `package.json` e `.github/workflows/ci.yml`: target Nitro Cloudflare é apenas default de build; workflow é CI, sem deploy.
- [x] Não há configuração de deploy/worker/container identificada nos arquivos inspecionados; runtime efetivo das rotas server-side continua sem confirmação.
- [x] Registrados os achados e a decisão operacional em `ARCHITECTURE.md`.
- [ ] Identificar, com evidência do painel/host, onde o preview executa as rotas server-side e quais limites/secrets/logs esse runtime oferece.
- [ ] Se não houver execução longa e controlável no runtime do app, selecionar um host separado de container para o worker FFmpeg; só então definir fila e storage.
- [x] Nenhum FFmpeg, worker, bucket, fila, segredo ou serviço externo foi instalado/configurado nesta auditoria.
- [x] PR #1 continua draft; `main` não foi alterada; Lovable permanece somente visualização.


## Revisão de autenticação privada e roteiro de IA — 05/12/2026

- [x] Reinspecionadas as rotas atuais: `/api/transcribe`, `findClips` e `/api/youtube-analysis` validam diretamente a sessão privada assinada do operador. Nenhuma dessas rotas de IA aceita uma sessão Supabase comum nesta fase.
- [x] Corrigida a autenticação da análise YouTube para seguir o mesmo acesso privado de operador usado pela transcrição e seleção de cortes; sessão Supabase comum não libera chamadas de IA durante a homologação.
- [x] Corrigida a descrição da fase atual: o acesso de IA é privado, exclusivo do operador, não é acesso público/visitante e não implementa multiusuário.
- [x] Atualizado `.env.example` para documentar `LOVABLE_API_KEY`, exigida no servidor por transcrição e seleção de cortes, além de `GEMINI_API_KEY` para análise YouTube.
- [x] Mantidos os testes unitários da sessão privada e a validação direta nas três rotas de IA; não foi criada uma segunda implementação de autenticação nem habilitado login comum para homologação.
- [ ] Identificar o runtime real do preview e configurar nele, de forma privada, `CORTA_PRIVATE_TEST_SECRET`, `GEMINI_API_KEY` e `LOVABLE_API_KEY`; não colocar valores no repositório.
- [ ] Executar no preview os testes ponta a ponta de transcrição, seleção inteligente e YouTube com mídia autorizada. CI não substitui chamadas reais aos provedores.
- [ ] Rate limiting distribuído/cotas por usuário permanecem fora do escopo da homologação privada de operador; serão necessários antes de qualquer abertura pública/multiusuário.
- [x] Nenhuma autenticação foi removida, nenhum endpoint foi aberto ao público, nenhum segredo foi configurado, Lovable não foi alterado, PR #1 permanece draft e `main` permanece intacta.


### Alinhamento das rotas de IA ao operador privado — 05/12/2026

- [x] A auditoria do código encontrou uma diferença: a rota YouTube ainda aceitava sessão Supabase comum, enquanto transcrição e seleção de cortes exigiam a sessão privada do operador.
- [x] `/api/youtube-analysis` agora valida diretamente `hasValidPrivateTestSession`, alinhada às outras duas rotas de IA.
- [x] Resposta 401 da análise YouTube orienta liberar o acesso privado de testes; cookies Supabase não são emitidos nessa rota.
- [x] Nenhuma rota de IA aceita login/cadastro Supabase comum durante esta fase privada.
- [ ] Validar a sessão no preview real após identificar o runtime e configurar o segredo server-side; teste real de provedor continua pendente.
- [x] Nenhuma credencial foi adicionada ao repositório; PR #1 segue draft e `main` permanece intacta.


## Etapa 5 — cobertura automatizada das requisições (08/12/2026)

- [x] Adicionados testes de integração para login com corpo acima de 8 KiB sem `Content-Length` (413), JSON malformado (400) e cancelamento (499), sem chamada ao Supabase.
- [x] Adicionado teste para JSON malformado na análise YouTube (400, sem chamada ao Gemini); os testes existentes já cobrem corpo excessivo sem `Content-Length`, cancelamento e consentimento.
- [x] CI no commit `f30b3f4e5a2c77d8e77c41d330e8c2a0973f52e8`: **46 arquivos de teste, 536 testes aprovados, lint com 0 erros e build de produção aprovado**. Lint reportou 7 avisos; run de push: https://github.com/Comunibase/corta-ai-studio/actions/runs/47986962757.
- [ ] Teste real Gemini/YouTube no preview continua bloqueado: runtime não identificado e nenhuma chave de provedor configurada. Não configurar serviços pagos nesta fase.
- [x] Percentuais preservados: etapas 1, 2 e 4 continuam em 100%; etapa 5 está em 5/8 = 62,5% pela checklist atualizada. Nenhuma regressão observada nessas etapas.
- [x] Trabalho restrito a `preview/novo-visual-roxo`; `main` intacta, sem merge nem publicação.


## Continuação — etapas 6 e 7 (08/12/2026)

- [x] Auditoria do código confirmou que a configuração R2, URL guard e validador multipart já tinham testes puros; nenhum bucket, chave ou conexão externa foi criado.
- [x] Reforçado o teste de URL de upload para aceitar exatamente o TTL de 5 minutos e rejeitar expiração acima do limite.
- [x] Busca da biblioteca cobre os dois sentidos da normalização de acentos; o teste de integridade confirma que linhas inválidas são contadas e preservadas pela leitura somente readonly.
- [x] CI do commit `9707d15857944c6666e947ddad93abb52fc2b80f`: **46 arquivos de teste, 537 testes aprovados, lint com 0 erros e build de produção aprovado**; lint reportou 7 avisos. Push: https://github.com/Comunibase/corta-ai-studio/actions/runs/48115943111. PR: https://github.com/Comunibase/corta-ai-studio/actions/runs/48115964026.
- [ ] Permanecem pendentes as operações reais de R2, inspeção de segredos em runtime e homologações em navegador/dispositivo.
- [x] Etapas 1, 2 e 4 preservadas em 100%; Etapa 5 em 5/8 (62,5%); Etapa 6 em 6/9 (66,7%); Etapa 7 em 7/14 (50%).
- [x] Sem bucket, chave, usuário público, merge ou publicação; `main` permanece intacta.

## Continuação — Etapa 8 (08/12/2026)

- [x] Teste de retomada na suíte unitária cobre fallback desde o início, reuso por timestamp e bloco silencioso sem chamada ao provedor; nenhum áudio real foi enviado.
- [x] CI no commit `ba1311f1603fd7e227197fcd956ebafe6baac1e3`: 46 arquivos/538 testes aprovados, lint sem erros (7 avisos) e build de produção aprovado. [Push run 48117969218](https://github.com/Comunibase/corta-ai-studio/actions/runs/48117969218); [PR run 48117984021](https://github.com/Comunibase/corta-ai-studio/actions/runs/48117984021).
- [ ] A Etapa 8 continua em 1/7 (14,3%) pela QA checklist: vídeo real interrompido, Mediabunny/OfflineAudioContext em navegador real, fechamento da aba durante checkpoint, reabertura de cortes e homologação desktop/Android seguem pendentes.
- [x] Etapas 1, 2 e 4 mantidas em 100%; Etapa 5 em 5/8 (62,5%); Etapa 6 em 6/9 (66,7%); Etapa 7 em 7/14 (50%).
- [x] Nenhum serviço pago, usuário público, merge ou publicação configurado; `main` permanece intacta.

## Segurança server-side — cache da resposta de transcrição (08/12/2026)

- [x] A rota mantém respostas de transcrição com `Cache-Control: no-store, no-transform` e erros com `no-store`; teste de integração cobre ambos os caminhos usando provedor mockado.
- [x] CI no commit `e99063793c810f5e070e15d3e61964bb8fe4f39b`: 46 arquivos/539 testes, lint sem erros (7 avisos), build de produção aprovado. Push: https://github.com/Comunibase/corta-ai-studio/actions/runs/48121099448. PR: https://github.com/Comunibase/corta-ai-studio/actions/runs/48121117856.
- [ ] Homologação real da política de cache no host de preview e chamadas a provedores permanecem pendentes; nenhum provedor real foi chamado nesta rodada.
- [x] Etapas 1, 2 e 4 preservadas em 100%; Etapa 5 em 5/8 (62,5%); Etapa 6 em 6/9 (66,7%); Etapa 7 em 7/14 (50%); Etapa 8 em 1/7 (14,3% dos cenários listados).

## Validação de TypeScript estrito — 08/12/2026
- [x] O CI agora executa `bun run typecheck` (`tsc --noEmit`) sem desativar as opções estritas. Foram corrigidos os diagnósticos que a verificação revelou, incluindo valores opcionais limpos pelo editor, dados de resposta serializáveis e acessos potencialmente ausentes.
- [x] No commit [0422cd1](https://github.com/Comunibase/corta-ai-studio/commit/0422cd124daed16a45caed972898a3a82659b114), CI do push [48209421901](https://github.com/Comunibase/corta-ai-studio/actions/runs/48209421901) e do PR [48209427651](https://github.com/Comunibase/corta-ai-studio/actions/runs/48209427651): lint aprovado (0 erros; 7 avisos já existentes), TypeScript aprovado, 46 arquivos/539 testes aprovados e build de produção aprovado.
- [x] Percentuais preservados: etapas 1, 2 e 4 em 100%; etapa 5 em 5/8 (62,5%); etapa 6 em 6/9 (66,7%); etapa 7 em 7/14 (50%); etapa 8 em 1/7 (14,3%). A validação do compilador não foi contabilizada como homologação manual ou integração real.
- [x] Nenhum provedor real foi chamado e nenhum crédito Lovable foi usado nesta validação; a PR segue em rascunho, sem merge/publicação.

## Evidência de runtime do preview — 08/12/2026

- [x] Consulta somente leitura do projeto Lovable identificou o host efetivo do preview: `https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app`, com `project.status=ready`, `agentFinished=true` e `is_published=false`.
- [x] O host está atualizado para o HEAD da branch `preview/novo-visual-roxo`: `latest_commit_sha=bb78893e6751429598bd94ef83955be5e8debf66`. Essa confirmação não usa o destino Nitro/Cloudflare como prova.
- [x] Etapa 5 atualizada para 6/8 (75,0%); Etapas 1, 2 e 4 permanecem em 100%.
- [ ] Configurar secrets server-side autorizados e executar a homologação real Gemini/YouTube no preview continuam bloqueados por ausência de autorização/credenciais e pela regra de não configurar serviço pago.



## CI da confirmação do preview — 08/12/2026

- [x] O commit documental `dad8be01fa1808a393b61e2957afdca6b3b1ce33` passou na CI de push ([run 48210838602](https://github.com/Comunibase/corta-ai-studio/actions/runs/48210838602)) e na CI de pull request ([run 48210846897](https://github.com/Comunibase/corta-ai-studio/actions/runs/48210846897)); lint, TypeScript estrito, testes e build de produção foram aprovados.
- [x] Preview Lovable atualizado para esse commit, pronto e não publicado; nenhum crédito de implementação foi usado.


## Sessão privada confirmada no preview — 08/12/2026

- [x] O usuário confirmou os secrets server-side `CORTA_PRIVATE_TEST_SECRET` e `GEMINI_API_KEY`; os valores não foram expostos nem registrados.
- [x] O preview aceitou o segredo privado e abriu o app com o botão `Bloquear acesso`, confirmando a sessão do operador e o cookie HttpOnly de até 8 horas.
- [x] Etapa 5 atualizada para 7/8 (87,5%); Etapas 1, 2 e 4 permanecem em 100%.
- [ ] A chamada real Gemini/YouTube e a homologação com mídia autorizada, consentimento e salvar/reabrir continuam pendentes; nenhuma chamada externa foi disparada nesta rodada.


## Integração da análise YouTube no preview — 09/12/2026

- [x] A ação `Analisar com Gemini` foi ligada a `POST /api/youtube-analysis`, enviando URL, limites, estratégia e consentimento explícito; os cortes retornados são normalizados e entram no fluxo de resultados/salvamento local.
- [x] CI do commit [e14f8fd](https://github.com/Comunibase/corta-ai-studio/commit/e14f8fd838a7d5425fa110d23fd2c0965f5ae9dc) aprovada no push ([48217343147](https://github.com/Comunibase/corta-ai-studio/actions/runs/48217343147)) e no PR ([48217349290](https://github.com/Comunibase/corta-ai-studio/actions/runs/48217349290)).
- [x] Etapa 5 permanece em 7/8 (87,5%); Etapas 1, 2 e 4 continuam em 100%.
- [ ] Continua pendente apenas a execução externa Gemini/YouTube e homologação manual com mídia autorizada; não houve chamada real nesta rodada.


## Teste real Gemini/YouTube — 09/12/2026

- [x] Sessão privada ativa: o preview chamou o Gemini com um link público de teste e recebeu 2 sugestões válidas (`18,0–48,0 s` e `40,0–70,0 s`); o player oficial abriu os intervalos.
- [x] Confirmado no comportamento real: link do YouTube gera timestamps/sugestões; não baixa nem cria MP4. A mensagem da interface foi corrigida para explicar que o arquivo original autorizado é necessário para edição/exportação.
- [x] Etapa 5 permanece em 7/8 (87,5%); Etapas 1, 2 e 4 continuam em 100%.
- [ ] Falta repetir com mídia própria/autorizada e salvar/reabrir o projeto para fechar a homologação manual.


## Corte local renderizado no preview — 09/12/2026

- [x] O usuário autorizou explicitamente o envio do transcript/quadros do arquivo local `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4` ao Gemini; a retomada concluiu e retornou 5 cortes.
- [x] O editor local exibiu o vídeo original, 5 intervalos sugeridos, timeline de legendas e controle de exportação vertical.
- [x] Exportação real em 1080p concluída: MP4 `corta-comentarios-sobre-mayara-e-maraisa.mp4` baixado no navegador (1.714.203 bytes). Nenhum arquivo de mídia foi enviado ao repositório.
- [x] Projeto salvo no IndexedDB do preview; a seção de exportação em lote apareceu após salvar.
- [ ] A biblioteca `Meus projetos` ainda não reabre o projeto salvo: o preview mostra “Volte à visão geral para acessar sua biblioteca”. A homologação final da Etapa 5 segue pendente apenas desse caminho de reabertura.
- [x] Percentuais: Etapas 1, 2 e 4 em 100%; Etapa 5 em 7/8 (87,5%); Etapa 6 em 6/9 (66,7%); Etapa 7 em 7/14 (50%); Etapa 8 em 1/7 (14,3%).
- [x] Sem merge, publicação, serviço pago ou usuário público; trabalho restrito a `preview/novo-visual-roxo`.


## Reabertura confirmada da biblioteca local — 09/12/2026

- [x] Após retornar à visão geral, a biblioteca do preview listou 1 projeto salvo no armazenamento local do navegador.
- [x] Abrir o card `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4` restaurou o vídeo original, os **5 cortes** e o editor do primeiro corte `0:00–0:30`.
- [x] O fluxo local de ponta a ponta — análise autorizada pelo Gemini, edição, exportação vertical 1080p, salvar e reabrir — está comprovado no preview desktop.
- [x] Etapa 5: **8/8 (100% no escopo do preview desktop)**. Etapas 1, 2 e 4 preservadas em 100%.
- [x] Android continua pendente apenas na matriz transversal de compatibilidade do manual de QA; não foi simulado.
- [x] Nenhum merge, publicação, serviço pago ou usuário público foi configurado; `main` permanece intacta.


## Etapa 7 — duplicação e backup portátil no preview — 09/12/2026

- [x] A biblioteca local duplicou o projeto salvo, criando `OS MELHORES COMENTÁRIOS DOS BRASILEIROS PELO XAXA.mp4 (cópia)` como segundo registro.
- [x] A cópia foi reaberta e preservou os 5 cortes, vídeo original, intervalos e editor; o original permaneceu intacto.
- [x] O backup portátil foi baixado para `C:\\Users\\souza\\Downloads\\OS-MELHORES-COMENT-RIOS-DOS-BRASILEIROS-PELO-XAXA-mp4.corta` com 38.196.560 bytes.
- [ ] Renomear/excluir, importar o backup, transferir entre navegadores/dispositivos, testar quota baixa e concorrência real entre abas permanecem pendentes.
- [x] Etapa 7 continua em **7/14 (50%)**, pois a checklist contabiliza os fluxos completos de CRUD e importação.


## Enquadramento de composição e orientação de exportação — 09/12/2026

- [x] O enquadramento deixou de ser somente `object-cover` centralizado: **Composição total** é o padrão para preservar planos abertos, com **Foco no assunto** como opção para cortes verticais mais fechados.
- [x] Preview e canvas usam o mesmo modo; keyframes horizontais ficam desabilitados em Composição total para não contradizer a preservação da cena.
- [x] Cada corte permite escolher **Vertical 9:16** ou **Horizontal 16:9**, atualizando preview, dimensões de resolução e ação de exportação.
- [x] A entrega permanece MP4: `ensureMp4Export` converte o render local e `ClipStudio` rejeita qualquer resultado que não tenha MIME `video/mp4`.
- [x] Commit [f5b2718](https://github.com/Comunibase/corta-ai-studio/commit/f5b2718374bd683fa3eeab7495a0772394d6eb55) sincronizado no preview; CI push [2004](https://github.com/Comunibase/corta-ai-studio/actions/runs/48228645467) e PR [2005](https://github.com/Comunibase/corta-ai-studio/actions/runs/48228650612) verdes.
- [x] Escopo preservado: Etapas 1, 2 e 4 em 100%; Etapa 5 em 100% no preview desktop; Etapa 6 em 66,7%; Etapa 7 em 50%; Etapa 8 em 14,3%.
- [ ] Falta a exportação horizontal real em dispositivo/reprodutor independente e a matriz Android; não são bloqueios para o código entregue, mas permanecem pendências de QA.
- [x] Branch exclusiva `preview/novo-visual-roxo`; sem merge, publicação, serviço pago ou usuários públicos.

## Exportação em lote e MP4 obrigatório — 09/12/2026

- [x] A escolha de orientação foi propagada para o fluxo de lote; cada item renderiza na mesma proporção selecionada.
- [x] `ensureMp4Export` agora também é aplicado no lote, com persistência estritamente `video/mp4`/`.mp4`.
- [x] Commit [208a382](https://github.com/Comunibase/corta-ai-studio/commit/208a3821f2b401049c596ef9ea091608e462902f) aprovado no push [2020](https://github.com/Comunibase/corta-ai-studio/actions/runs/48361868326) e PR [2021](https://github.com/Comunibase/corta-ai-studio/actions/runs/48361883104).
- [x] QA real no preview Lovable: lote `Horizontal · 16:9` em 720p concluiu 5/5 cortes, 0 falhas; os cinco resultados foram persistidos como `MP4`/`.mp4`.
- [x] Commit [56d19cc](https://github.com/Comunibase/corta-ai-studio/commit/56d19cc04b6b6098fe44b28b64b8964478604a04) aguarda a limpeza de mídia/AudioContext entre exportações; CI push [48368800714](https://github.com/Comunibase/corta-ai-studio/actions/runs/48368800714) e PR [48368817788](https://github.com/Comunibase/corta-ai-studio/actions/runs/48368817788) verdes.
- [ ] Reprodução em player independente e Android permanecem pendentes; percentuais não mudam.
## Passo 66b — pendências da avaliação humana — 16/12/2026

- [x] Efeito Preto e branco (e demais efeitos de imagem/gancho) alterna ao tocar de novo no efeito ativo; causa raiz corrigida em `normalizeVideoAdjust`, que descartava `effect`.
- [x] Com tela dividida ativa (modo exclusivo, sem sobreposição), zoom/posição gerais da cena e do vídeo ficam ocultos; ajuste só em cada metade.
- [x] Teste mobile (390x844, toque) no editor: arrastar na prévia, sliders, Preto e branco liga/desliga/religa e tela dividida sem duplicados.
- [x] Exportação final conferida com vídeo de 15 s: arquivo 1080x1920, ~15,3 s, com áudio; saturação média do quadro ~1,1 (preto e branco aplicado). No Chromium de teste o contêiner foi WebM/VP9+Opus; MP4 depende do suporte do navegador.
- Limite honesto: teste em emulação mobile/Chromium local, não em aparelho físico; prévia fixa pode interceptar toques em botões rolados para baixo dela.
