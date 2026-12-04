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


## Correção da transcrição sem cadastro — 04/12/2026

- [x] Confirmada a causa: `POST /api/transcribe` exige sessão Supabase verificada; o frontend não criava uma sessão temporária antes de iniciar o processamento.
- [x] Criado `POST /api/auth/guest` com criação de usuário anônimo Supabase, verificação de identidade no servidor e cookies HttpOnly.
- [x] A criação de sessão convidada fica desabilitada por padrão via `CORTA_GUEST_TRANSCRIPTION_ENABLED=false`; não abre endpoints sem autenticação.
- [x] O frontend solicita uma sessão válida antes de iniciar transcrição ou análise YouTube.
- [x] Criado controle persistente de cotas por usuário e ação para transcrição, seleção de cortes e análise YouTube; falha fechada quando a função RPC/segredo de servidor não está disponível.
- [x] Migration aplicada no projeto Supabase dedicado: `20261204015407_corta_ai_ai_quotas`.
- [x] Verificado no banco: tabela existe, RLS ativo, função RPC executável por `service_role` e não executável por `anon` nem `authenticated`; verificação de segurança não retornou avisos.
- [x] Criados testes unitários para classificação de usuário anônimo, criação de sessão e cliente de cotas.
- [x] Branch isolada `fix/transcription-guest-session`; PR #2 aberto como draft direcionado à branch `preview/novo-visual-roxo`. Nenhuma alteração na `main`.
- [ ] Aguardar/validar CI do PR #2 (lint, testes e build); não declarar aprovado antes do resultado.
- [ ] Habilitar Anonymous Sign-Ins no Supabase Auth e configurar CAPTCHA/Turnstile com token no cliente. O endpoint já aceita token, mas o widget ainda não foi integrado.
- [ ] Configurar no runtime real os segredos `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `LOVABLE_API_KEY`; habilitar `CORTA_GUEST_TRANSCRIPTION_ENABLED=true` somente depois da proteção antiabuso.
- [ ] Identificar o host/runtime efetivo do preview; não presumir que o alvo padrão Cloudflare do build seja o ambiente publicado.
- [ ] Homologar no preview com um vídeo real e confirmar a transcrição ponta a ponta, a seleção de cortes e o bloqueio ao atingir a cota.
- [ ] Planejar limpeza periódica de usuários anônimos antigos; Supabase não os remove automaticamente.

**Limite atual:** o código e a quota persistente estão preparados, mas o modo visitante permanece intencionalmente desativado até a configuração de Auth/CAPTCHA e dos segredos no host real. Não publicar nem mesclar na `main`.
