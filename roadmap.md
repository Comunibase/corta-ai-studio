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

