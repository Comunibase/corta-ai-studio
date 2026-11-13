# CortaAI roadmap

## Painel geral — plano de conclusão

Este é o roteiro mestre do projeto. As etapas abaixo permanecem numeradas até a conclusão; os status serão atualizados conforme cada entrega for implementada e validada. Uma etapa só será marcada como concluída quando houver evidência suficiente (código, testes ou validação prática, conforme o caso).

**Progresso global:** 5 de 12 etapas concluídas; 5 em andamento; 1 bloqueada para configuração externa; 1 pendente de homologação/aprovação.  
**Última atualização:** 13/11/2026 (etapa 10: limpeza de sessões inválidas, logout remoto best-effort, timeouts de autenticação/login/YouTube/transcrição, limites de corpo em stream e mapeamento correto de erros do provedor; CI no HEAD `808310e7b1b599c5f420a6f8392924e75cbe054e` concluída com sucesso; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/43360161559).  
**Branch de trabalho:** `preview/novo-visual-roxo`. A branch `main` continua preservada.

| Nº | Etapa | Status | O que define a conclusão |
|---:|---|---|---|
| 1 | Fundação do produto e interface | **CONCLUÍDA** | Interface principal, identidade visual, upload local, navegação básica e estrutura do editor |
| 2 | Pipeline de áudio e transcrição | **CONCLUÍDA** | Decodificação incremental para MP4/MOV/WebM, janelas limitadas, timestamps, cancelamento, fallback e testes automatizados |
| 3 | Editor de cortes e exportação | **CONCLUÍDA (IMPLEMENTAÇÃO)** | Edição de cortes, reenquadramento com keyframes e easing, exportação vertical 720p/1080p, legendas visuais e SRT, áudio multifaixa, multicâmera e B-roll; homologação real permanece na etapa 11 |
| 4 | Entrada e fluxo do YouTube | **CONCLUÍDA (FLUXO DE ENTRADA)** | Validação, prévia oficial, preservação de timestamp, salvamento, reabertura e atualização de links existentes; análise por URL pertence à etapa 5 |
| 5 | Inteligência multimodal (áudio + imagem) | **ANÁLISE YOUTUBE AUTENTICADA E RESULTADOS NO EDITOR; CI VERDE; CONFIGURAÇÃO EXTERNA E TESTE REAL PENDENTES** | Captura WAV/JPEG, adaptadores Gemini, rota server-only protegida por sessão Supabase, consentimento explícito e resultados conectados ao editor; faltam projeto Supabase exclusivo, variáveis autorizadas e validação real em vídeo público |
| 6 | Armazenamento em nuvem | **EM ANDAMENTO — CONTRATO, TESTES E CONFIGURAÇÃO R2 SERVER-ONLY PREPARADOS; INTEGRAÇÃO REAL BLOQUEADA POR AUTENTICAÇÃO/AUTORIZAÇÃO E SERVIÇO EXTERNO** | Validação de metadados/lifecycle/cotas/multipart e leitura tipada das variáveis R2 sem conexão externa; faltam sessão da etapa 9, adaptador S3/R2 operacional, rotas privadas, reserva transacional, retenção/cotas aprovadas e testes reais de upload/download/delete/abort/expiração |
| 7 | Biblioteca e gestão de projetos | **IMPLEMENTAÇÃO LOCAL E BACKUP PORTÁTIL; CI VERDE; HOMOLOGAÇÃO PENDENTE** | CRUD local, pesquisa sem acento, validação defensiva, reabertura de projetos, duplicação e backup versionado com mídia; faltam testes reais de quota, concorrência, transferência entre dispositivos e recuperação em navegadores diferentes; sincronização cloud pertence à etapa 6 |
| 8 | Jobs persistentes e retomada local | **IMPLEMENTAÇÃO LOCAL E TESTES AUTOMATIZADOS VERDES; HOMOLOGAÇÃO PRÁTICA PENDENTE** | Checkpoints por bloco, retomada do prefixo contíguo com revalidação de timestamp no Mediabunny, reaproveitamento por timestamp no fallback OfflineAudioContext, gravação aguardada antes de marcar resultados prontos e recuperação de cortes concluídos; homologação prática fica na etapa 11 e persistência remota na etapa 6 |
| 9 | Login, contas e autorização | **IMPLEMENTAÇÃO SERVER-SIDE, RENOVAÇÃO E COOKIES NAS ROTAS; CI VERDE; CONFIGURAÇÃO DO PROJETO EXCLUSIVO PENDENTE** | Login por e-mail/senha via Supabase Auth, cookies HttpOnly, verificação e renovação de sessão; falta provisionar/configurar projeto Supabase exclusivo do Corta AI Studio e validar com conta real. O projeto Supabase de outro app não será reutilizado |
| 10 | Segurança, privacidade e custos | **EM ANDAMENTO — ENDPOINTS DE IA PROTEGIDOS, LIMITES DE CORPO REFORÇADOS; LANÇAMENTO PÚBLICO BLOQUEADO** | Login, análise YouTube, transcrição e seleção de cortes verificam sessão Supabase no servidor; cookies HttpOnly, limites de entrada, cancelamento, validação de payload, WAV estrito, CSRF, máximo de 8 cortes e limites de tokens; faltam rate limiting distribuído, cotas por usuário, políticas aprovadas de retenção/exclusão e configuração/validação real do provedor |
| 11 | Testes completos e homologação | **EM ANDAMENTO — HEAD `b14ec1a` COM CI VERDE (441 TESTES); HOMOLOGAÇÃO MANUAL PENDENTE** | CI aprovada no HEAD `ccf9b43`: 35 arquivos de teste, 426 testes, lint e build; documentação sincronizada no HEAD `5165541`; faltam execução manual em desktop/Android, gravações multicâmera/B-roll reais, arquivos longos, restauração de backup grande, retomada após encerramento forçado e fluxos ponta a ponta |
| 12 | Publicação e entrega final | **PENDENTE — APROVAÇÃO** | Revisão final, documentação, configuração autorizada, aprovação do usuário e só então liberar/mesclar |

### O que já foi validado nesta rodada
- [x] CI no HEAD `b2396a8abe8970192feb5a4e1a3a3a66c97686db`: lint aprovado, 35 arquivos/359 testes aprovados e build de produção aprovado. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43139295816.
- [x] Biblioteca e checkpoints aguardam o evento `complete` das transações readonly antes de disponibilizar dados; testes unitários aprovados.
- [x] Erros de quota IndexedDB são reconhecidos por `name`, sem depender de `instanceof DOMException`; inclui o nome legado do Firefox.
- [x] Estados `finding`/`reviewing` exigem transcrição persistida e a interface bloqueia um segundo worker para o mesmo job ativo na aba.
- [x] Reenquadramento manual por keyframes com interpolação linear, suave e manter posição; os pontos preservam o modo ao ajustar a posição.
- [x] Exportação de legendas `.srt` com timestamps relativos ao corte, recorte de limites, acentos e quebras de linha.
- [x] Backup portátil `.corta` para exportar/importar metadados e Blobs sem base64; importação cria um novo ID e valida o snapshot antes de salvar.
- [x] Detecção local de possíveis mudanças de cena a partir dos quadros capturados, com comparação visual reduzida, limite de quadros, separação mínima entre sugestões e testes automatizados. É uma heurística de troca de plano, não reconhecimento por IA nem rastreamento de rosto.
- [x] CI no HEAD `88a7d70f2dd49a7eb88248591e4291d5a05e79c3`: instalação, lint, testes unitários e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43135084788. A suíte de backup cobre vídeo original, câmeras, B-roll, música e narração. Execução anterior: https://github.com/Comunibase/corta-ai-studio/actions/runs/43088178273.
- [x] Corrigido o teste de cancelamento de requisições concorrentes na transcrição.
- [x] Etapa 8 (implementação local): teste de regressão adicionado para cobrir o fallback legado que decodifica desde o início, o reaproveitamento de checkpoints por timestamp (inclusive bloco silencioso) e o envio somente da janela pendente; execução da suíte aguarda CI.
- [x] GitHub Actions da revisão `dcfd1495a5c3abcf2a97e4eecd8649fff3d4a36d` concluído com sucesso: lint, testes unitários e build de produção.
- [x] Implementado o pipeline incremental com Mediabunny 1.65.2 e `bun.lock` reproduzível; testes unitários, lint e build de produção aprovados na branch de trabalho.
- [ ] Validação de arquivos reais em Chrome desktop/Android e medição de memória/latência permanecem na etapa 11; roteiro detalhado em `MANUAL_QA_RUNBOOK.md`; não foram simuladas como testes de dispositivo.
- [ ] A etapa 8 está concluída quanto à implementação local; homologação forçada de encerramento/retomada em desktop e Android continua na etapa 11. Persistência remota de jobs continua vinculada à integração cloud da etapa 6.

- [x] Editor de legendas: blocos podem ser arrastados na timeline por mouse/toque e reposicionados pelo teclado (setas: 0,1 s; Shift + setas: 0,5 s), preservando duração e impedindo sobreposição.
- [x] Inserção de legenda manual no próximo intervalo livre, com seleção automática e posicionamento da prévia.
- [x] Remoção individual de legenda, preservando os demais trechos e ajustando a seleção após a exclusão.
- [x] CI no HEAD `d4e772e9ae8ed574109e879acc7d66ba5cb7cc0b`: lint, **35 arquivos de teste, 376 testes aprovados e build de produção aprovado**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43145480807.
- [x] Ajuste direto das extremidades dos blocos na timeline: arrastar início/fim aplica os limites dos trechos vizinhos e mantém a duração mínima de 0,1 s.
- [x] CI no HEAD `20f4904e3d50b20fbcd57d639d34d493d8832718`: lint, testes unitários e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43145750088.
- [ ] Homologar inserção, edição, remoção, arraste do centro/extremidades e teclado em desktop e Android; CI não substitui teste de interação real.

### Regras para atualização do painel
- Marcar uma etapa como **CONCLUÍDA** somente quando todos os critérios daquela etapa estiverem cumpridos.
- Se uma etapa tiver parte pronta e parte faltante, mantê-la **EM ANDAMENTO** e registrar os itens específicos.
- Marcar como **BLOQUEADA** quando depender de autorização, credencial, serviço externo ou decisão do usuário.
- CI aprovado não significa que recursos de mídia foram testados em aparelhos reais.
- Login permanece na etapa 9, conforme decisão do usuário; o aplicativo não deve ser disponibilizado publicamente antes da autenticação e autorização estarem concluídas.
- Desenvolvimento de código continua no GitHub, somente na branch `preview/novo-visual-roxo`; Lovable é apenas para prévia visual. Não mesclar na `main` nem publicar sem autorização.

---

## Produto e escopo atual

- [x] Interface principal do estúdio, identidade visual, upload local, prévia, edição e exportação vertical no navegador.
- [x] Pipeline de áudio incremental, transcrição por blocos, timestamps e retomada local com checkpoints.
- [x] Entrada por link do YouTube, validação, player oficial e salvamento/reabertura local de projetos e cortes analisados.
- [ ] Análise multimodal real ainda não está conectada à interface; adaptadores Gemini estão preparados, sem chave e sem chamadas reais.
- [ ] Sincronização e armazenamento em nuvem ainda não estão conectados; somente contratos, regras e testes locais foram preparados.
- [ ] Login e contas reais permanecem para a etapa 9, deliberadamente deixada por último.
- [ ] Homologação manual em desktop/Android e publicação continuam pendentes.

## Decisões e limites que permanecem válidos

- Priorizar solução simples e gratuita/baixo custo; não ativar serviços pagos nem assumir custos recorrentes.
- Não reutilizar o projeto Supabase existente do outro aplicativo. Não conectar nem alterar serviços externos sem autorização explícita.
- Não criar/alterar projetos externos, buckets, Workers, CORS, credenciais, chaves ou planos sem aprovação explícita.
- Não implementar download, scraping ou cache de vídeos do YouTube. Usar o player oficial; analisar URL apenas por mecanismo permitido e para vídeos públicos.
- O piloto Gemini preparado usa exclusivamente `gemini-3.5-flash-lite`, com consentimento explícito para o nível gratuito, vídeo público, `store: false`, limites de saída e cancelamento. Não há chave configurada nem chamada real.
- Não enviar mídia privada/sensível a serviços externos sem decisão informada sobre privacidade e autorização.
- A biblioteca e os checkpoints atuais são locais ao navegador; o backup `.corta` é uma exportação manual independente por projeto, não sincroniza automaticamente e pode ser removido junto com os dados do site se o usuário não guardar uma cópia externa.
- A integração de nuvem depende de política aprovada de retenção, cotas, expiração, exclusão/recuperação, autenticação e autorização para configurar o serviço.
- A branch `main` permanece intocada. Todo código continua somente em `preview/novo-visual-roxo`, via GitHub. Lovable é apenas para prévia visual.
- Não mesclar o PR nem publicar sem autorização explícita.

## Revisão da etapa 6 — 11/11/2026

- [x] Ampliada a suíte do contrato de armazenamento para validar faixas multipart contíguas, cobertura exata de bytes e tamanho da última parte.
- [x] Adicionada cobertura para cotas, valores negativos e soma acima do limite numérico seguro.
- [x] Adicionada cobertura das transições de upload simples/multipart, conclusão, cancelamento, expiração e estados terminais; registros inconsistentes que indiquem conclusão no instante ou após a expiração também são rejeitados.
- [x] CI no HEAD `63cef37e4c7d630bca2e4bd335278fa318259101`: lint aprovado, **25 arquivos e 207 testes aprovados** e build de produção aprovado (execução GitHub Actions 42942752024).
- [ ] Implementar e testar adaptador real de armazenamento, URLs assinadas, upload/download e limpeza multipart após autorização do provedor/conta.
- [ ] Aprovar política de retenção, expiração, recuperação/exclusão definitiva e cota por usuário; não inventar valores padrão.
- [ ] Integrar com sessão autenticada e isolamento por proprietário após a etapa 9.
- [ ] Executar testes ponta a ponta com bucket real somente depois de autorização explícita. Nenhum serviço externo foi criado ou chamado.

## Entregas implementadas nesta branch

- [x] Biblioteca local IndexedDB: criar, listar, pesquisar, renomear, duplicar e excluir projetos; validação defensiva e preservação de registros inconsistentes.
- [x] Projetos YouTube: salvar link, guardar snapshots de análise, reabrir cortes e pré-visualizar intervalos pelo player oficial sem baixar o vídeo.
- [x] Jobs locais: salvar blocos de transcrição, recuperar resultados prontos e reutilizar checkpoints válidos sem reenviar blocos concluídos.
- [x] Pipeline de áudio: decodificação em blocos, tratamento de lacunas nos checkpoints, cancelamento e testes de regressão.
- [x] Preparação multimodal: captura local de quadros/áudio, contrato de análise e adaptadores Gemini para arquivo e YouTube, sem integração ativa.
- [x] Contrato de armazenamento privado: metadados, chaves sem nome de arquivo, validação de formatos/tamanho, multipart, cotas e máquina de estados.
- [x] Endpoints defensivos: limite de corpo, validação estrita de WAV, cancelamento, checagem de origem e limites de entrada/saída de IA.
- [x] Rascunho interno de tratamento de dados em `DATA_HANDLING_DRAFT.md`; não é política de privacidade publicada.
- [x] CI no HEAD `c6501e1518217c04cfec53f7849ab70761a98adb`: 25 arquivos de teste, 201 testes aprovados, lint com 0 erros e 6 avisos, build de produção aprovado. A revisão acrescentou validação cronológica dos segmentos recebidos e corrigiu a descrição da retomada no README. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42933168645.
- [ ] Os seis avisos atuais são de `react-refresh/only-export-components` em componentes compartilhados da interface (badge, button, form, navigation-menu, sidebar e toggle). Não foram suprimidos: a revisão não identificou benefício suficiente para alterar exports compartilhados apenas para remover avisos.
- [ ] CI não substitui homologação manual. Nenhum teste real de navegador/dispositivo, arquivo longo ou chamada real a provedor foi declarado como concluído.

## Situação técnica conhecida e limitações

- O fluxo de produto ainda usa transcrição de áudio e seleção de cortes a partir do texto; análise visual/multimodal real não está ligada à tela.
- O YouTube oferece entrada, player oficial, salvamento e reabertura de snapshots; a análise automática por URL não está ativa.
- A exportação final de projeto YouTube exige o arquivo original autorizado, pois o app não baixa o audiovisual do YouTube.
- O gateway de transcrição e a seleção de cortes ainda não possuem autenticação/autorização por usuário. A checagem Origin/Fetch Metadata é defesa CSRF limitada, não autenticação; chamadas diretas automatizadas ainda exigem proteção adicional.
- A biblioteca e os checkpoints persistem no IndexedDB do mesmo navegador. Não há sincronização, backup ou armazenamento remoto.
- O contrato de nuvem não cria bucket, URLs assinadas, endpoints nem credenciais; a integração real depende das decisões e autorizações pendentes.
- O adaptador Gemini não está conectado a rota/UI, não tem chave configurada e não fez requests reais.
- O pipeline incremental reduz a necessidade de manter o áudio completo em memória, mas a decodificação nativa, codecs e desempenho ainda precisam de validação em aparelhos reais, especialmente Android e vídeos longos.
- O cancelamento é propagado pelos trechos controláveis; operações nativas do navegador que não oferecem cancelamento intermediário podem terminar antes da liberação.
- A tela de login é apenas prévia visual; não representa autenticação funcional.
- Não liberar o aplicativo publicamente antes de autenticação, autorização, rate limiting, cotas e decisões de privacidade/retensão.

## Próximas ações autônomas permitidas

1. Continuar auditoria e melhorias puramente locais de código/testes na branch de trabalho.
2. Corrigir inconsistências documentais e manter o checklist de homologação atualizado.
3. Rodar CI após mudanças de código e registrar o resultado exato.
4. Manter integração Gemini, nuvem e autenticação desconectadas até as autorizações necessárias.
5. Deixar a etapa 9 (login) para o final, conforme decisão do usuário.

---

## Avaliação preliminar de autenticação (10/11/2026)

- [x] Conferir dependências: não há SDK de autenticação instalado nem configuração de sessão identificada; a tela de login atual é apenas demonstração visual.
- [x] Confirmar que a stack atual (React 19 + TanStack Start) possui integração documentada com Better Auth e suporte nativo do Supabase Auth para JWT/RLS.
- [x] Comparar opções sem conectar serviços nem instalar dependências:
  - **Supabase Auth + Postgres (opção preferencial, condicionada à confirmação do projeto):** concentra autenticação, banco de dados e políticas RLS para isolar projetos por usuário. Reduz a quantidade de serviços e facilita a futura biblioteca de projetos. Ainda depende de projeto Supabase, configuração de chaves/URLs e políticas corretas; nada disso está configurado nesta branch.
  - **Better Auth + banco PostgreSQL:** open source e integração oficial com TanStack Start; exige configurar e manter banco, schema/migrações, segredo e rotas de sessão. Faz sentido se quisermos independência do serviço de autenticação, mas não elimina a necessidade de banco para usuários/projetos.
  - **Clerk:** oferece interface pronta e plano gratuito com limite de usuários ativos, mas adiciona um provedor externo separado do banco de projetos. Não parece a opção mais simples para manter os dados e a autenticação integrados.
- [x] Recomendação técnica provisória: usar **Supabase Auth + Postgres** se o usuário já tiver ou autorizar criar um projeto Supabase; manter Better Auth como alternativa caso a prioridade seja independência do provedor.
- [x] Confirmar que há uma conta Supabase e que o projeto existente pertence a outro aplicativo; decisão: não reutilizar esse projeto.
- [ ] Aguardar projeto Supabase exclusivo do Corta AI Studio e autorização explícita antes de conectar, criar tabelas, configurar redirect URLs ou secrets.
- [ ] Após autorização, implementar login real, sessão server-side, proteção de rotas e autorização por usuário em cada endpoint.

### Referências oficiais consultadas
- Better Auth + TanStack Start: https://better-auth.com/docs/integrations/tanstack
- Better Auth instalação e requisito de banco/segredo: https://better-auth.com/docs/installation
- Supabase Auth e integração JWT/RLS: https://supabase.com/docs/guides/auth
- Supabase planos e limites: https://supabase.com/docs/guides/platform/billing-on-supabase
- Clerk planos: https://clerk.com/pricing

**Limite desta avaliação:** comparação documental inicial, não teste prático de integração, preço final ou desempenho. Nenhum serviço externo foi conectado e nenhuma credencial foi solicitada. O projeto Supabase existente de outro aplicativo não será alterado nem reutilizado.

## Continuidade e estabilidade — 10/11/2026

- [x] Adicionar workflow de CI na branch de desenvolvimento para executar instalação congelada com Bun, lint, testes unitários e build em pushes e pull requests.
- [x] Restringir permissões do workflow a leitura do conteúdo do repositório; não publica nem faz deploy.
- [x] Separar os grupos de concorrência de push e pull request para evitar que duas execuções do mesmo commit se cancelem mutuamente.
- [x] Confirmar execução completa do CI após o ajuste de concorrência: instalação, ESLint, testes unitários e build de produção passaram na execução GitHub Actions 42748950084 (commit 5d384e4f867447a7da9f607b9609119744ff8abd).
- [ ] Investigar uma estratégia de extração de áudio em blocos que reduza o pico de memória sem introduzir perda de sincronização ou incompatibilidade entre navegadores.
- [ ] Avaliar processamento em Worker e limites reais de memória em dispositivos móveis; não chamar o fluxo atual de streaming, pois ainda decodifica o áudio integralmente.
- [ ] Revisar cancelamento, limpeza de recursos de áudio e tratamento de falhas em vídeos longos.

- [x] Reduzir uma alocação temporária de PCM: a conversão agora mistura canais e reamostra diretamente no buffer de saída, evitando manter simultaneamente um buffer mono intermediário e outro reamostrado.
- [x] Adicionar testes unitários para mistura mono, reamostragem e metadados inválidos do áudio decodificado (executados e aprovados no CI da branch).
- [x] Corrigir a leitura de metadados do vídeo para remover listeners, liberar a referência de mídia e encerrar a espera após 15 segundos.
- [ ] Medir o pico real de memória e o tempo de processamento em navegadores/dispositivos representativos; a decodificação integral do arquivo continua sendo o principal limite.

- [x] Separar a verificação de regras ESLint da formatação Prettier: a primeira execução mostrou que o lint falhava por 134 ocorrências de estilo preexistentes/formatáveis, não por erros semânticos do ESLint. A formatação completa será tratada separadamente, sem mascarar regras de código.
- [x] Confirmar ESLint, testes e build na mesma revisão: os três passos passaram no GitHub Actions 42748950084. O lint ainda reporta 6 avisos preexistentes de Fast Refresh, sem erros.

- [x] Corrigir incompatibilidade do teste WAV com o Blob do ambiente jsdom: a leitura do conteúdo de teste agora usa FileReader, suportado pelo ambiente de testes.
- [x] Reexecutar CI após a correção do teste WAV: a execução 42748950084 passou integralmente; a falha anterior de compatibilidade do Blob/jsdom não se repetiu.


## Validação CI concluída — 10/11/2026

- [x] Execução GitHub Actions `42748950084`, commit `5d384e4f867447a7da9f607b9609119744ff8abd`: instalação, lint, testes unitários e build de produção concluídos com sucesso.
- [x] Confirmado que a branch `preview/novo-visual-roxo` está 38 commits à frente e 0 atrás de `main`.
- [ ] Próxima etapa técnica: avaliar alternativas seguras para processamento de áudio em blocos/worker, sem alegar streaming enquanto a decodificação integral continuar.
- [ ] Próxima etapa de produto: protótipo de análise multimodal (áudio + imagem) e avaliação comparativa de provedores, sem ativar serviços externos antes de autorização.


## Pesquisa técnica: IA multimodal e armazenamento — 10/11/2026

### IA para vídeo e YouTube

- [x] Verificar a documentação oficial atual do Gemini Video Understanding.
- [x] Confirmar que a API Gemini documenta entrada de vídeo por URL do YouTube para vídeos públicos; a funcionalidade está marcada como **preview** e sem cobrança durante a prévia, sujeita a mudanças.
- [x] Confirmar limites documentados: no nível gratuito, até 8 horas de vídeo do YouTube por dia; somente vídeos públicos; vídeos privados e não listados não são aceitos.
- [x] Confirmar que a análise de vídeo pode considerar imagem, áudio e timestamps; o modo estático amostra 1 quadro por segundo e pode perder detalhes de movimentos rápidos. A documentação também descreve modo agentic para modelos compatíveis.
- [ ] Não considerar o adaptador Gemini atual como análise audiovisual completa: ele envia quadros JPEG e transcrição, mas não envia áudio bruto nem mede música, efeitos, ritmo ou características acústicas. A chamada real ainda não está ligada à interface/rota.
- [ ] Comparar com pelo menos uma alternativa multimodal e com a arquitetura atual de transcrição + seleção de cortes. O usuário autorizou piloto gratuito apenas com vídeos públicos/de teste; ainda não há chave configurada. Não expor endpoint antes de autenticação/autorização server-side.

### Armazenamento de vídeos

- [x] Verificar os limites oficiais atuais do Supabase Storage: Free tem 1 GB de armazenamento e limite máximo de 50 MB por arquivo; portanto, não atende ao limite atual de upload de 600 MB sem reduzir o tamanho permitido ou mudar de plano.
- [x] Verificar Cloudflare R2: plano gratuito inclui 10 GB-mês de armazenamento Standard, 1 milhão de operações Class A e 10 milhões de Class B; transferência de saída sem cobrança. O uso requer conta Cloudflare/R2 e pode gerar cobrança acima das franquias.
- [ ] Avaliar arquitetura híbrida possível: Supabase Auth/Postgres para identidade e metadados + R2 para arquivos de vídeo, com URLs assinadas e regras de acesso. Isso adiciona um segundo serviço e exige implementação de autorização, upload multipart/resumable, exclusão e política de retenção.
- [ ] Comparar custo real por volume médio de vídeos e tráfego antes de decidir; nenhuma conta, bucket, chave ou integração foi criada.

### Conclusão provisória

A rota mais promissora para YouTube público é testar Gemini Video Understanding por URL, pois pode reduzir a necessidade de obter o arquivo de vídeo no servidor e atender à análise audiovisual. Isso ainda não é uma decisão de provedor: a funcionalidade está em preview, tem limites de uso e não cobre vídeos privados/não listados. Para upload de arquivos grandes e reabertura de projetos, R2 parece mais adequado que o Supabase Storage gratuito, mas exige um serviço adicional. As decisões permanecem pendentes de protótipos e autorização explícita.


## Limite de requisição no endpoint de transcrição — 10/11/2026

- [x] Adicionar limite efetivo de leitura do corpo multipart (8 MiB de áudio + 64 KiB de overhead), mesmo quando o cabeçalho Content-Length estiver ausente ou incorreto.
- [x] Adicionar helper server-only para consumir o stream em blocos e interromper a leitura quando ultrapassar o limite.
- [x] Adicionar testes para corpo dentro do limite, corpo excedente, corpo vazio e limite inválido.
- [x] Corrigir compatibilidade do teste com o Blob do jsdom usando FileReader, em vez de Blob.text().
- [x] Confirmar CI integralmente aprovado na execução 42749458884, commit 84f9badcbd99c4923974bc8f9b41e61d361c7af8: lint, testes e build passaram.
- [ ] Ainda é necessário implementar autenticação/autorização real antes de disponibilizar os endpoints de IA publicamente; a validação de origem e o limite de corpo não substituem login, controle de usuário ou proteção contra abuso de custos.


### Privacidade e uso de dados — complemento da avaliação Gemini

- [x] Verificar a tabela oficial de preços/condições de dados da Gemini API: a documentação indica que dados do nível gratuito podem ser usados para melhorar os produtos do Google; no nível pago, essa utilização não é indicada.
- [ ] Antes de qualquer teste com vídeos reais de usuários, definir aviso/consentimento e avaliar se o nível gratuito é aceitável para o tipo de conteúdo tratado. Não enviar conteúdo privado, confidencial ou sensível ao nível gratuito sem avaliação e autorização.
- [ ] Considerar que o uso do nível pago para maior proteção de dados pode contrariar a meta de operação sem custos; incluir essa troca na comparação final do provedor.


## Validação e normalização de cortes gerados por IA — 10/11/2026

- [x] Restringir o schema de saída estruturada da IA: título (1–60 caracteres), gancho (1–120), justificativa (1–300), tempos finitos e positivos, pontuação finita entre 0 e 100 e 3–5 hashtags com tamanho limitado.
- [x] Reforçar o normalizador compartilhado para descartar sugestões com tempos/pontuação não finitos ou campos de apresentação malformados.
- [x] Rejeitar fontes com duração inferior ao mínimo de corte (10 segundos), evitando retornar cortes menores que a regra de produto.
- [x] Criar testes unitários para normalização, limites, sobreposição, campos inválidos e quantidade máxima de cortes.
- [x] CI da revisão `6987b2230aadf9a9f8237fe77d304020902f03e9` aprovado: ESLint, testes unitários e build de produção passaram no GitHub Actions (execução 42749994042).


## Decisão de sequência — 10/11/2026

- [x] Login real adiado para a etapa final por decisão do usuário.
- [x] Priorizar primeiro os recursos de produto que podem ser construídos sem credenciais externas: biblioteca local, recuperação de projetos, fluxo de análise, editor, exportação, validações e arquitetura de provedores.
- [x] Implementar primeira biblioteca local em IndexedDB. Os projetos salvos permanecem no dispositivo/navegador; não são sincronizados, não têm backup e podem ser removidos se o usuário limpar os dados do navegador.
- [ ] Implementar sincronização em nuvem e processamento recuperável depois de autorização e configuração de serviços externos.
- [ ] Antes de abrir o acesso público, concluir login e autorização server-side. Adiar login no cronograma não significa que seja seguro expor endpoints de IA sem autenticação.


## Biblioteca local de projetos — implementação inicial

- [x] Criar armazenamento IndexedDB versionado com operações para salvar, listar, reabrir e excluir projetos.
- [x] Persistir arquivo original local, nome, duração, objetivo, segmentos transcritos, cortes e seleção atual.
- [x] Tratar limite de quota com mensagem compreensível para o usuário.
- [x] Exibir projetos salvos na biblioteca e permitir restaurar o editor.
- [x] Deixar explícito na interface que o armazenamento é local e não equivale à nuvem.
- [ ] Adicionar testes de integração do IndexedDB em navegador real e validar comportamento com arquivos grandes em Android/iOS.
- [ ] Adicionar exportação/importação de backup de projeto para transferência entre dispositivos.


### CI da biblioteca local

- [x] A revisão 8d6014e8477946a9763329abdc18389ed5fda79d passou no GitHub Actions 42750404169: instalação, ESLint, testes unitários e build de produção.
- [x] Testes do identificador da biblioteca local aprovados no pipeline.
- [ ] Ainda falta teste de integração em navegador real, incluindo persistência de arquivos grandes e limites de quota em Android/iOS.


## Revisão atualizada da API multimodal — 10/11/2026

- [x] Confirmar na documentação oficial atual que a Gemini API aceita URLs de vídeos públicos do YouTube diretamente como entrada de vídeo; o recurso continua em prévia, gratuito no momento e sujeito a mudanças de preço/limites.
- [x] Confirmar o limite divulgado para o nível gratuito: até 8 horas de vídeo do YouTube por dia; não aceita vídeos privados ou não listados.
- [x] Confirmar que a análise considera streams de áudio e vídeo e que o modo estático amostra imagens a 1 quadro por segundo; isso pode perder movimentos rápidos. Modelos compatíveis também oferecem modo agêntico para explorar a linha do tempo sob demanda.
- [x] Confirmar que a API Files documenta até 2 GB por arquivo no nível gratuito e 20 GB no pago, sendo recomendada para arquivos maiores que 100 MB; isso não significa que o uso gratuito seja apropriado para vídeos privados.
- [x] Confirmar na tabela oficial de preços que o nível gratuito pode usar o conteúdo enviado para melhorar produtos; no nível pago, a documentação indica que o conteúdo não é usado para essa finalidade.
- [ ] Não habilitar Gemini em produção ainda. O protótipo precisa de vídeo de teste público, medição de precisão dos timestamps, latência, consumo de tokens, quotas e consentimento/privacidade.
- [ ] A análise de arquivos enviados precisa ser avaliada separadamente da análise por URL do YouTube, inclusive tamanho, retenção do arquivo pela API Files e exclusão após processamento.


### Rascunhos de links do YouTube na biblioteca local

- [x] Permitir salvar um link válido do YouTube como projeto local sem baixar nem copiar o vídeo.
- [x] Persistir URL canônica e objetivo de análise; a biblioteca identifica esses itens como links do YouTube.
- [x] Reabrir o rascunho no campo de URL e no player oficial incorporado.
- [x] Manter mensagem explícita de que reabrir o link não inicia análise automática enquanto a integração do provedor não estiver configurada.
- [ ] Validar com testes de navegador e adicionar remoção de duplicados/edição de título numa etapa posterior.


### CI dos rascunhos de YouTube na biblioteca local

- [x] A revisão com o código de rascunhos YouTube (6c53041942b5337c489d30b7a1b8177af18fcdc9) passou em ESLint, testes unitários e build de produção no GitHub Actions 42750574394. A revisão seguinte alterou apenas a documentação do roadmap.


## Resiliência de transcrição — 10/11/2026

- [x] Adicionar repetição limitada para falhas transitórias de rede e respostas HTTP 429, 500, 502, 503 e 504 no endpoint de transcrição.
- [x] Respeitar o cabeçalho `Retry-After` (segundos ou data HTTP), com espera máxima de 5 segundos; usar backoff exponencial curto quando o cabeçalho não existir ou for inválido.
- [x] Tornar a espera cancelável para que o usuário não fique aguardando novas tentativas após cancelar o processamento.
- [x] Não repetir erros permanentes, como 400, 403 ou 402; limitar a duas tentativas adicionais por bloco de áudio.
- [x] Confirmar lint, testes e build no CI desta revisão: execução GitHub Actions `42750934615`, commit `577b75dc9a81090bbc6ab8919e5ed52019bc92cc`, concluída com sucesso.
- [ ] Validar em teste manual com indisponibilidade/limitação real do provedor; a política de retry não elimina limites de quota nem custos do provedor.

### Robustez da biblioteca IndexedDB — 10/11/2026

- [x] Fechar conexões antigas quando o navegador sinalizar mudança de versão do banco, evitando que uma aba aberta impeça futuras atualizações do schema.
- [x] Tratar corretamente o evento `blocked`: se a abertura falhar por outra aba, rejeitar a operação e fechar a conexão caso a requisição venha a concluir posteriormente, evitando vazamento de conexão.
- [ ] Executar testes reais em navegadores e dispositivos móveis; esta correção defensiva ainda precisa de validação prática com múltiplas abas e atualização de versão.

### Concorrência na seleção de arquivos — 10/11/2026

- [x] Invalidar uma leitura de metadados anterior quando o usuário escolhe outro vídeo.
- [x] Cancelar o processamento anterior ao iniciar uma nova seleção.
- [x] Revogar URLs temporárias de seleções pendentes quando são substituídas, rejeitadas, canceladas ou o componente é desmontado.
- [ ] Validar manualmente a troca rápida de arquivos em navegadores desktop e Android.


## Robustez do editor e exportação vertical — 10/11/2026

- [x] Fazer a exportação respeitar cancelamento também durante a preparação dos metadados e o posicionamento inicial do vídeo.
- [x] Adicionar limite de espera para carregamento e busca do quadro inicial, evitando exportações presas indefinidamente quando o navegador não conclui a operação de mídia.
- [x] Encerrar MediaRecorder, faixas de áudio/vídeo, AudioContext e animação de quadros ao finalizar ou cancelar a exportação.
- [x] Remover o listener de cancelamento ao encerrar a gravação e validar intervalo, duração e dimensões antes de renderizar.
- [x] Melhorar o preview do corte: aguardar metadados antes de posicionar o vídeo, cancelar exportação quando o corte/fonte muda e tratar falha de reprodução.
- [x] Tratar falha de acesso à área de transferência ao copiar título e hashtags.
- [ ] Confirmar CI (lint, testes e build) para esta revisão.
- [ ] Testar exportação real em Chrome desktop e Android, incluindo áudio, MP4/WebM, cancelamento durante preparação e cancelamento durante gravação.
- [ ] Verificar qualidade de enquadramento e sincronização de legendas em vídeos horizontais e verticais; CI não substitui teste de mídia real.

- [x] Corrigir corrida adicional: abrir um projeto agora invalida leituras de metadados de uploads pendentes e libera a URL temporária correspondente.
- [x] Validar tipo e tamanho do novo arquivo antes de cancelar um processamento válido; uma seleção inválida não interrompe mais o trabalho atual.
- [ ] Revalidar o fluxo de seleção concorrente e abertura de projeto em navegador real.
- [x] Validar os parâmetros do exportador antes de iniciar a gravação, incluindo intervalo temporal e enquadramento horizontal; adicionar testes unitários para valores inválidos.


## Auditoria adicional do editor/exportação — 10/11/2026

- [x] Revisar o ciclo de vida do preview: pausar ao trocar o corte/fonte e cancelar uma exportação em andamento quando o componente muda ou desmonta.
- [x] Revisar o cancelamento e a limpeza do exportador: listeners, animação, gravação, faixas de mídia, contexto de áudio e elemento de vídeo temporário.
- [x] Adicionar validação explícita do enquadramento horizontal e do intervalo do corte antes de iniciar a gravação; valores não finitos ou fora de 0–100 não podem produzir um vídeo com quadro preto por coordenadas inválidas.
- [x] Adicionar testes unitários para intervalos e enquadramentos inválidos.
- [x] Corrigir falha concorrente na transcrição: quando um bloco falha, os outros pedidos em andamento agora são cancelados para evitar consumo de IA após a operação já ter falhado.
- [x] Adicionar teste que simula uma falha de rede em um bloco e confirma o cancelamento dos outros pedidos.
- [ ] Aguardar CI do commit mais recente e confirmar lint, testes e build.
- [ ] Testar exportação real em Chrome desktop e Android; os testes unitários não validam codecs, captura de áudio nem comportamento do MediaRecorder.

- [x] Corrigir o teste de cancelamento: a falha simulada passou a ser HTTP 400 (erro permanente), evitando que o retry legítimo de falhas de rede deixasse o teste pendurado; os outros dois pedidos continuam simulados como requisições em andamento e devem ser abortados.
- [x] CI da revisão `b2c7448655ac0baa00123caf0fb2f4e3ebb21c5b` aprovado na execução `42753292180`: lint, testes unitários e build de produção passaram.

## Biblioteca local — cobertura de fallback — 10/11/2026

- [x] Ampliar os testes do módulo de projetos locais para verificar o comportamento quando o navegador não disponibiliza IndexedDB.
- [x] Cobrir o fallback de erro nas operações de listar, buscar, excluir e salvar projetos; a interface recebe uma mensagem explícita em vez de falhar silenciosamente.
- [ ] Ainda faltam testes de integração com IndexedDB real (salvar Blob, listar por data, reabrir, excluir, transações abortadas e quota excedida). O teste de fallback não substitui a validação em navegador.
- [x] Confirmar CI da revisão documental anterior `9fb2a9cb27937c04f9f6271bcb7a0a727300d550`: GitHub Actions `42753660988` concluiu com sucesso (lint, testes e build).
- [x] CI da revisão posterior `8bece747d6ddcf0bc1c0ff20618c32fb82b5a293` (que inclui o teste `cd3ec1a`) aprovado na execução `42754869327`: instalação, lint, testes unitários e build de produção.
## Etapa 2 — pipeline incremental de áudio e transcrição — CONCLUÍDA — 10/11/2026

- [x] Identificado o gargalo anterior: `decodeToMono` carregava o arquivo inteiro, decodificava a faixa completa e criava PCM mono antes de iniciar a transcrição.
- [x] Adicionada a dependência `mediabunny@1.65.2` de forma exata ao `package.json` e ao `bun.lock`; instalação congelada validada no runner.
- [x] Implementada `decodeToMonoChunks` em `src/lib/audio-stream.ts`: usa `BlobSource(File)` e `AudioSampleSink` para ler/decodificar amostras progressivamente; usa apenas os demuxers MP4, QuickTime/MOV e WebM para evitar incluir parsers não necessários.
- [x] Cada amostra decodificada é convertida para mono 16 kHz e fechada/liberada após a conversão.
- [x] Criado `AudioChunkAssembler`: janelas limitadas a 15 segundos, preservação de timestamps, corte de amostras anteriores a zero, tratamento de pequenas lacunas e sobreposições, divisão em janelas contínuas, detecção de silêncio e descarte de caudas menores que 0,5 s.
- [x] Alterado `transcribeVideo` para consumir o gerador incremental com até três workers concorrentes; a transcrição começa enquanto o restante do áudio ainda está sendo decodificado, sem acumular todos os descritores/PCM do vídeo.
- [x] Cancelamento externo ou falha de uma solicitação aborta a leitura e as outras solicitações concorrentes; o input Mediabunny é descartado no encerramento.
- [x] Mantido fallback para o decodificador anterior quando demux/codec não é suportado antes de qualquer bloco ser emitido; vídeo sem faixa de áudio recebe erro explícito.
- [x] Testes unitários do assembler: janelas contínuas, timestamps negativos, lacunas, sobreposição e caudas curtas.
- [x] Testes de integração com Mediabunny simulado: timestamp de amostra, fechamento da amostra, ausência de faixa de áudio e cancelamento/disposal do input.
- [x] CI da revisão final `131224382aef22db89186e478367352e01d80239` aprovado na execução `42756245560`: instalação congelada, lint, testes unitários e build de produção concluídos com sucesso.
- [ ] A validação com arquivos reais MP4/AAC, MOV/AAC e WebM/Opus em Chrome desktop e Android, incluindo codecs sem suporte, continua na etapa 11.
- [ ] Medição prática de pico de memória e latência em desktop e Android continua na etapa 11.

### Limites conhecidos após a implementação

- O caminho incremental é usado quando Mediabunny/WebCodecs consegue demultiplexar e decodificar o áudio.
- Se o navegador não consegue decodificar o codec ou o demux falha antes do primeiro bloco, o fallback antigo ainda decodifica o áudio inteiro; esse caminho não recebe a mesma redução de memória.
- O processamento de cada amostra é limitado, mas não foi realizado benchmark real de memória/latência nem homologação em aparelho Android.
- A etapa 2 fica concluída quanto à implementação e aos testes automatizados; a validação de mídia real e dispositivos fica explicitamente na etapa 11.

Referências técnicas:
- https://mediabunny.dev/guide/reading-media-files
- https://mediabunny.dev/guide/media-sinks
- https://mediabunny.dev/guide/packets-and-samples
- https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API

## Etapa 3 — evolução do editor e exportação — CONCLUÍDA (IMPLEMENTAÇÃO) — 10/11/2026

- [x] Adicionar navegação por uma linha do tempo para percorrer o corte no preview, com busca restrita ao início e fim selecionados.
- [x] Permitir editar o título do corte antes da exportação; o título atualizado também é usado no nome do arquivo baixado.
- [x] Centralizar o ajuste dos limites do corte em helper puro, mantendo a duração entre 10 e 90 segundos e respeitando os limites do vídeo.
- [x] Adicionar testes unitários para ajustes de início/fim, duração mínima/máxima e valores inválidos.
- [x] Validar a duração e o enquadramento antes da exportação; impedir exportação de cortes fora da faixa de 10–90 segundos.
- [x] Gerar nomes de arquivo seguros, sem acentos/símbolos inválidos, com fallback quando o título não produz um nome utilizável.
- [x] Adicionar testes para nomes de arquivo e limites de exportação.
- [x] Confirmar CI da revisão `13427eb6600b6243427807c75340a409e4232590` aprovado na execução GitHub Actions `42756823708`: instalação congelada, ESLint, testes unitários e build de produção passaram.
- [x] Concluir implementação e cobertura automatizada do editor e exportador na branch de trabalho.
- [ ] Testar exportação real em Chrome desktop e Android, incluindo codecs MP4/WebM, áudio, sincronização das legendas, cancelamento e arquivos grandes. Essa homologação foi transferida para a etapa 11 e não é simulada por testes unitários.
- [ ] Avaliar visualmente o enquadramento vertical em fontes horizontais, quadradas e verticais durante a homologação da etapa 11.



## Etapa 4 — entrada e fluxo do YouTube — CONCLUÍDA (FLUXO DE ENTRADA) — 10/11/2026

- [x] Aceitar URLs de vídeo padrão, links curtos, Shorts, lives e URLs de embed oficiais.
- [x] Validar protocolo, host, credenciais, portas, identificador do vídeo e estrutura dos caminhos.
- [x] Normalizar links para URL canônica HTTPS e player oficial `youtube-nocookie.com`.
- [x] Interpretar e preservar timestamps compartilhados em segundos ou formatos de horas/minutos/segundos, iniciando a prévia no ponto correto.
- [x] Salvar o link na biblioteca local, reabrir o projeto e atualizar o projeto existente ao salvar novamente o mesmo vídeo.
- [x] Manter alternativa de upload local para vídeos que não possam ser reproduzidos ou processados por URL.
- [x] Adicionar testes unitários para URLs aceitas/rejeitadas, canonicalização, timestamps e caminhos inválidos.
- [x] CI da revisão `467e69c5dfe60c7004a0ee82dcab155ec41ddf89` aprovado na execução GitHub Actions `42870510522`: instalação, lint, testes unitários e build de produção.
- [ ] A análise automática do audiovisual a partir do link não faz parte da entrada; será tratada na etapa 5 após avaliação de provedor e autorização. Não baixar, extrair ou armazenar o vídeo do YouTube.
- [ ] Homologação manual do player em Chrome desktop/Android permanece na etapa 11.

## Etapa 6 — armazenamento em nuvem — EM ANDAMENTO; integração externa bloqueada por autorização — 10/11/2026

### Decisão de arquitetura e avaliação
- [x] Comparar Supabase Storage Free: 1 GB total e limite global de 50 MB por arquivo; não atende ao vídeo de até 600 MB.
- [x] Comparar Cloudflare R2 Standard: 10 GB-month gratuitos, 1 milhão de operações Class A e 10 milhões Class B por mês; egress direto sem cobrança; após franquia, armazenamento Standard a US$ 0,015/GB-mês e operações cobradas por classe.
- [x] Confirmar upload multipart/resumível no R2 e URLs pré-assinadas para upload/download sem expor credenciais; URLs são bearer tokens e exigem validade curta, escopo restrito e CORS limitado.
- [x] Recomendar R2 privado para arquivos e banco separado para metadados/autenticação; não guardar vídeos em banco relacional.
- [x] Registrar que 10 GB-month equivalem a aproximadamente 16 vídeos de 600 MB armazenados continuamente, antes de derivados e outros objetos; franquia não é ilimitada.
- [x] Registrar que projetos Supabase Free podem ser pausados após uma semana de inatividade.
- [x] Comparação e decisão preliminar documentadas; nenhum projeto, bucket ou recurso externo foi criado.

### Contratos de engenharia implementados
- [x] `src/lib/cloud-video-storage.ts`: contrato independente de provedor, metadados, estado do upload, caminho de objeto e limites.
- [x] Chave de objeto baseada em UUIDs de proprietário/projeto/ativo; nome do arquivo não entra no caminho. O proprietário deve ser obtido da sessão autenticada no servidor, nunca confiado ao JSON do navegador.
- [x] Validar MIME permitido (MP4, WebM, QuickTime), nome seguro, duração máxima de 30 minutos e tamanho máximo de 600 MiB.
- [x] Planejar PUT único abaixo de 100 MiB e multipart a partir de 100 MiB, com partes de 16 MiB (38 partes no limite de 600 MiB).
- [x] Gerar intervalos de bytes contíguos por parte, sem lacunas/sobreposição, com última parte menor quando necessário.
- [x] Modelar estados `initiated`, `uploading`, `completed`, `aborted` e `expired`, com timestamps coerentes e validações de transição/limpeza.
- [x] Implementar `transitionCloudVideoRecord`: PUT simples vai de `initiated` a `completed`; multipart exige `initiated` → `uploading` → `completed`; abortar/expirar só registra estado final após limpeza; impede retrocesso e conclusão após expiração.
- [x] Definir validação de cota por usuário contabilizando armazenamento concluído, uploads pendentes e bytes novos; sem impor uma cota numérica não aprovada.
- [x] Testes para chaves/UUID, path traversal, formatos, limites, multipart, ranges, cotas, lifecycle e expiração: `cloud-video-storage.test.ts` e `cloud-video-storage.lifecycle.test.ts`.

### Pendências que impedem declarar a etapa concluída
- [ ] Aprovar política de retenção, limite de armazenamento por usuário e eventual cobrança após franquia. Não fixar prazo/cota arbitrários.
- [ ] Concluir a etapa 9 (login/autorização) para derivar o proprietário da sessão e proteger emissão/uso de URLs assinadas.
- [ ] Obter autorização explícita para criar/configurar serviço externo e recursos dedicados (bucket R2, Worker/endpoint, CORS e credenciais). Nenhuma credencial ou recurso foi criado.
- [ ] Implementar endpoints server-side para iniciar, assinar, concluir, abortar, expirar e excluir uploads, com autenticação, autorização, validação de tamanho/tipo e rate limit.
- [ ] Persistir metadados com isolamento por usuário; configurar limpeza automática de uploads multipart abandonados e política de exclusão.
- [ ] Implementar upload real no navegador, retomada multipart, download privado e exclusão.
- [ ] Validar em navegador/dispositivo e testar falhas de rede, concorrência, quotas, expiração e exclusão.
- [ ] Calcular custo real usando tamanho médio, retenção e frequência de download.

**Conclusão honesta:** a preparação de engenharia da Etapa 6 está implementada e testável; o armazenamento em nuvem ainda não está conectado nem utilizável. Não é seguro declarar a etapa concluída sem autenticação e autorização do usuário para criar os recursos externos.

Referências oficiais:
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare R2 upload/multipart: https://developers.cloudflare.com/r2/objects/upload-objects/
- Cloudflare R2 presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- Cloudflare R2 limits: https://developers.cloudflare.com/r2/platform/limits/
- Supabase file size limits: https://supabase.com/docs/guides/storage/uploads/file-limits
- Supabase Storage pricing: https://supabase.com/docs/guides/storage/pricing

## Etapa 8 — pontos de retomada local — EM ANDAMENTO — 10/11/2026

- [x] Criar armazenamento separado em IndexedDB para checkpoints de análise, sem alterar a biblioteca de projetos existente.
- [x] Persistir o arquivo original, nome, duração, objetivo, etapa e datas do trabalho antes de iniciar a transcrição.
- [x] Persistir a transcrição ao concluir a etapa de áudio, antes de solicitar a seleção de cortes.
- [x] Listar análises não concluídas na interface, permitindo retomar ou excluir o ponto de retomada.
- [x] Retomar reabrindo o arquivo local; se a transcrição já estiver persistida, reaproveitá-la e continuar na seleção de cortes; caso contrário, reiniciar a etapa de áudio.
- [x] Preservar os cortes encontrados em um estado `ready/reviewing` até o usuário salvar o projeto, sem apagar o checkpoint assim que a IA termina.
- [x] Reabrir resultados prontos diretamente no editor, sem repetir transcrição nem seleção de cortes.
- [x] Excluir o checkpoint somente depois que o projeto for salvo com sucesso; se o usuário fechar ou iniciar outro vídeo antes de salvar, manter os resultados recuperáveis.
- [x] Validar estados, etapas, datas, trechos de transcrição, quantidade e limites dos cortes persistidos.
- [x] CI do commit `8b08a4d6bc9ad3aaa93afdba0acebd5e6b10a351` aprovado: ESLint, testes unitários e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42886418692.
- [ ] Testar em navegador real o ciclo completo: interromper durante áudio, retomar, concluir, fechar antes de salvar, reabrir resultados e salvar o projeto.
- [x] Tratar falhas e cancelamentos sem apagar automaticamente o checkpoint; falhas locais de checkpoint não impedem o processamento principal.
- [x] Adicionar validações para arquivo, duração, datas e tamanho máximo da transcrição.
- [x] CI da revisão `bb9e096dfa748c50f17d06ec776f8063c92d6526` aprovado na execução GitHub Actions `42877671601`: instalação congelada, ESLint, testes unitários e build de produção.
- [x] CI da revisão atual `c30fc05b0de0527467ec14b0034736ab6f30241c` aprovado na execução GitHub Actions `42878080190`: instalação congelada, ESLint, testes unitários e build de produção.
- [ ] Testar em navegador real o fechamento forçado da aba, reabertura do app, retomada, exclusão e comportamento em quota cheia.
- [x] Persistir o resultado de cada bloco de áudio concluído, inclusive blocos silenciosos, com índice e intervalo de tempo; ao retomar, decodificar novamente o arquivo local, validar o alinhamento temporal e reenviar à IA somente os blocos pendentes.
- [x] CI do commit `0e0177da63b43009fa0167a59ced484ba5f96890` aprovado: 20 arquivos de teste, 137 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42887140311.
- [ ] Otimizar futuramente a retomada do próprio decodificador para iniciar diretamente no timestamp do próximo bloco, caso a biblioteca de mídia permita busca precisa e consistente.
- [ ] Persistência de jobs em nuvem e processamento em background dependem de autenticação e armazenamento autorizados; não implementados.

**Limite desta entrega:** a retomada atual é local ao mesmo navegador/dispositivo. Se a aba for fechada durante a transcrição, o arquivo é decodificado novamente desde o início, mas os blocos já transcritos são reaproveitados e somente os blocos pendentes são reenviados à IA. A posição de decodificação ainda não é retomada diretamente. Se os cortes já foram encontrados, os resultados ficam guardados até o usuário salvar o projeto. O vídeo permanece no dispositivo e não é sincronizado na nuvem.

## Etapa 5 — fundação da análise multimodal — EM ANDAMENTO — 10/11/2026

### Auditoria e decisão técnica parcial
- [x] Auditar o caminho atual: o arquivo local é decodificado no navegador, o áudio é dividido em janelas WAV e enviado a `/api/transcribe`; a seleção de cortes recebe a transcrição com tempos aproximados. Ainda não existe captura/análise visual integrada.
- [x] Confirmar que o gateway atual está acoplado ao Lovable AI Gateway e usa `LOVABLE_API_KEY`; não presumir que essa credencial habilita análise de vídeo nativa.
- [x] Reavaliar a documentação oficial de preços do Gemini em 10/11/2026: há modelos com entrada de vídeo no nível gratuito, mas o conteúdo do nível gratuito pode ser usado para melhorar produtos; no nível pago, a tabela informa que não é usado para essa finalidade. Não enviar vídeos privados/confidenciais ao nível gratuito sem consentimento e avaliação.
- [x] Registrar que a entrada direta por URL do YouTube é recurso de vídeo documentado, mas sujeito a limites e disponibilidade; somente vídeos públicos podem ser analisados por esse caminho. Manter o player oficial e não baixar, extrair ou armazenar o vídeo do YouTube.
- [x] Registrar risco operacional: o modo agêntico de compreensão de vídeo é experimental e existem relatos recentes de falhas; não depender dele como único caminho. Avaliar modo estático e fallback em protótipo.
- [x] Comparar modelos atuais: Gemini 3.5 Flash-Lite aceita texto/imagem/vídeo/áudio; nível gratuito sem cobrança de tokens, mas os dados podem ser usados para melhoria dos produtos; nível pago Standard listado a US$ 0,30 por 1 milhão de tokens de entrada e US$ 2,50 por 1 milhão de saída, sem uso para melhoria dos produtos.
- [x] Comparar Gemini 3.8 Flash: modelo multimodal mais forte, com modo agêntico; preço promocional informado de US$ 0,75/M tokens de entrada e US$ 3,75/M de saída até 31/12/2026, com preço padrão superior a partir de 2027.
- [x] Recomendação técnica preliminar: Gemini 3.5 Flash-Lite para primeiro piloto controlado pelo custo e suporte multimodal; não habilitar o nível gratuito para mídia privada/confidencial. Para esses conteúdos, avaliar o nível pago após autorização expressa.
- [x] Criar plano puro de amostragem visual em `src/lib/visual-sampling.ts`: no máximo 180 quadros por vídeo, amostragem de até 1 FPS em vídeos curtos e espaçamento maior em vídeos longos; duração máxima compatível com o produto (30 minutos).
- [x] Adicionar testes unitários para orçamento máximo, intervalos, vídeo curto, duração inválida e limites de configuração.
- [x] Definir contrato independente de provedor em `src/lib/multimodal-contract.ts`, exigindo evidências separadas de áudio e imagem com timestamps dentro do corte e da duração original.
- [x] Adicionar testes para evidências desalinhadas, ausência de evidência visual, limites do corte e duração de origem inválida.
- [x] Executar CI da implementação multimodal local: instalação congelada, ESLint, testes unitários e build de produção aprovados em 10/11/2026 (run 42873326970).
- [x] Implementar captura real de quadros do arquivo local em `src/lib/video-frames.ts`, com busca por timestamp, JPEG redimensionado, cancelamento, limite de memória e liberação de recursos do navegador.
- [x] Adicionar ação explícita no painel de resultados para capturar e pré-visualizar quadros localmente; nenhuma imagem é enviada ou armazenada na nuvem.
- [x] Adicionar testes de validação de entrada, parâmetros de imagem, orçamento de memória e cancelamento.
- [x] Criar pacote local de evidências multimodais em `src/lib/multimodal-input.ts`, sincronizando quadros capturados com trechos da transcrição próximos no tempo.
- [x] Integrar a captura ao painel de resultados e exibir a prévia dos quadros e quantos possuem fala associada; limpar as evidências ao trocar de vídeo.
- [x] Testar alinhamento temporal, limites da mídia, índices duplicados e janelas de contexto.
- [ ] Ligar o adaptador a uma rota server-side somente depois de autenticação, autorização e rate limiting; os endpoints atuais de IA ainda não têm autenticação real.
- [x] Definir contrato de saída multimodal com evidências de fala/transcrição e visuais, exigindo timestamps verificáveis dentro do corte e da duração original; testes unitários adicionados.
- [ ] Comparar protótipo com vídeo de teste público e autorizado: precisão de momentos, sincronização, latência, uso de tokens, limites e comportamento em falhas.
- [x] Usuário autorizou o piloto com Gemini 3.5 Flash-Lite no nível gratuito, limitado a vídeos públicos ou de teste, ciente de que os dados podem ser usados pelo Google para melhorar seus produtos.
- [x] Criar adaptador server-only `src/lib/gemini-pilot.server.ts`, com consentimento obrigatório por execução, seleção de até 12 quadros, limite de 6 MiB de imagens, envio apenas de JPEGs e transcrição (não do arquivo de vídeo original), validação da resposta com o contrato multimodal e erros sem expor o conteúdo da solicitação.
- [x] Adicionar testes unitários para consentimento, limite de quadros, orçamento de bytes, duração inválida e ausência de quadros.
- [x] CI da revisão `7c05d303172737db74cdc9f7ac2226fcb757016a` aprovado na execução GitHub Actions `42875471335`: instalação congelada, ESLint, testes unitários e build de produção concluídos com sucesso.
- [ ] Configurar `GEMINI_API_KEY` em ambiente seguro e validar uma execução real com vídeo público/de teste; não solicitar nem armazenar a chave no chat.
- [ ] Testar a análise por URL pública do YouTube e fallback para upload local; links privados, não listados ou restritos devem receber orientação para upload autorizado. A primeira versão do adaptador trata apenas quadros capturados de arquivo local.

Referências consultadas:
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/video-understanding
- https://ai.google.dev/gemini-api/docs/files
- https://ai.google.dev/gemini-api/docs/models

### Limites atuais desta entrega
- A captura e o alinhamento de quadros já funcionam localmente no navegador; ainda não chamam IA.
- O adaptador Gemini está implementado e coberto por testes, mas permanece desconectado do fluxo do usuário: não existe endpoint de IA multimodal exposto e nenhuma chamada real foi feita. A ativação aguarda chave segura e autenticação/rate limiting.
- O adaptador envia somente quadros JPEG selecionados e transcrição. Nesta etapa, `audioEvidence` deve se referir à fala transcrita; análise acústica de música, timbre e efeitos ainda exige uma entrada de áudio apropriada.
- Não foram enviados vídeos reais, configuradas chaves, criados serviços externos ou feitas alterações no Supabase.


## Revisão do piloto multimodal — 10/11/2026

- [x] Revisar o adaptador server-only Gemini: chave enviada em header, limite de 12 quadros e 6 MiB inline, consentimento explícito por execução, validação do schema e ausência de upload do vídeo original.
- [x] Acrescentar testes para chave ausente, erro HTTP do provedor sem repassar corpo upstream, JSON malformado e resposta fora do contrato.
- [ ] **Bloqueio funcional:** o adaptador atual envia imagens JPEG + texto da transcrição. Isso não equivale a análise acústica: não envia áudio bruto e não identifica música, efeitos, batida ou timbre. A integração audiovisual completa precisa encaminhar áudio de forma suportada e validar sincronização/timestamps.
- [ ] **Bloqueio de segurança:** não conectar o adaptador à interface/rota enquanto os endpoints de IA permanecerem sem autenticação e autorização por usuário. Login continua reservado à etapa 9, portanto não publicar nem abrir endpoint de IA agora.
- [ ] **Bloqueio de configuração:** falta configurar GEMINI_API_KEY no ambiente de servidor pelo próprio titular, sem compartilhar segredo no chat. Nenhuma chave ou serviço externo foi criado ou alterado nesta rodada.
- [ ] **Validação pendente:** testar com vídeo público/de teste autorizado, verificar qualidade dos cortes, timestamps, latência, limites e comportamento de erro. CI unitário não substitui teste real com o provedor.


### Entrega de engenharia — contrato de armazenamento privado

- Arquivos: `src/lib/cloud-video-storage.ts` e `src/lib/cloud-video-storage.test.ts`.
- O contrato gera chaves opacas no formato `users/{ownerUUID}/projects/{projectUUID}/videos/{assetUUID}/source`; o nome original fica somente como metadado, não como caminho.
- Valida formatos MP4, WebM e QuickTime, nomes sem separadores/caráteres de controle, duração de até 30 minutos e tamanho de até 600 MiB.
- Planeja PUT único para arquivos abaixo de 100 MiB e multipart com partes de 16 MiB a partir desse limite. No teto atual de 600 MiB, são 38 partes.
- A implementação é deliberadamente provider-neutral e não faz chamadas de rede. Não cria bucket, não assina URLs, não configura CORS e não contém credenciais.
- **Próxima implementação segura:** testes de integração do ciclo multipart e camada de persistência de metadados, mantendo a emissão de URLs assinadas protegida atrás de autenticação/autorização da etapa 9.
- **Não considerar a Etapa 6 concluída:** ainda faltam decisão/consentimento sobre serviço e custos, criação autorizada dos recursos, endpoints server-side, upload real, download, exclusão, retenção e testes em navegador.


## Etapa 7 — biblioteca e gestão de projetos — EM ANDAMENTO — 10/11/2026

### Gestão local implementada
- [x] Manter projetos locais no IndexedDB, incluindo arquivo original quando for upload local, transcrição, cortes e seleção ativa.
- [x] Salvar e reabrir projetos de arquivo local neste mesmo navegador.
- [x] Salvar e reabrir rascunhos de links do YouTube sem baixar nem armazenar o vídeo.
- [x] Atualizar o mesmo projeto do YouTube quando o mesmo vídeo é salvo novamente, evitando duplicação pelo ID do vídeo.
- [x] Exibir projetos mais recentes primeiro.
- [x] Pesquisar por nome do projeto, nome do arquivo ou URL de origem, sem alterar a lista original.
- [x] Renomear projetos com validação de nome (1 a 100 caracteres) e atualização de data.
- [x] Duplicar projetos com novo UUID, preservando os dados locais e sem copiar o objeto de arquivo.
- [x] Excluir projetos e atualizar a biblioteca na interface.
- [x] Validar snapshots antes de gravar: nome/identificador, arquivo local, origem YouTube, duração, transcrição, cortes, hashtags e seleção ativa.
- [x] Normalizar espaços no nome ao renomear e cobrir a validação com testes automatizados.
- [x] CI do commit `ffb2cfc0f05d852e4385624c6c5c0b2d03e43ed1` aprovado: 22 arquivos de teste, 151 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42888597044.
- [x] Informar explicitamente que a biblioteca é local, não sincroniza e pode ser apagada ao limpar os dados do navegador.
- [x] Adicionar testes unitários para ordenação, pesquisa sem distinção de maiúsculas/minúsculas, pesquisa de URL, lista vazia e validação de renomeação.
- [x] GitHub Actions do commit `69706c9048695ddaa497132cdc9a0167793d2696` aprovado: ESLint, testes unitários e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42885352249.
- [x] CI do commit `743474b81510b55d08a96a05aa5a28f3138d8387` aprovado: 22 arquivos de teste, 151 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42888405561.
- [ ] Homologar em Chrome desktop e Android: salvar, atualizar, fechar/reabrir, pesquisar, renomear, duplicar e excluir.
- [ ] Validar recuperação e comportamento quando o navegador negar IndexedDB ou atingir a quota de armazenamento.
- [ ] Implementar sincronização, backup e biblioteca multi-dispositivo somente após as etapas 6 e 9, com autorização para serviço externo e política de retenção.

**Conclusão honesta:** as operações de gestão local previstas para a primeira versão estão implementadas. A Etapa 7 permanece em andamento porque sincronização/backup em nuvem dependem das etapas 6 e 9 e porque a homologação prática em desktop/Android ainda não foi realizada. A biblioteca local não deve ser apresentada como backup seguro.


## Etapa 10 — segurança, privacidade e custos — EM ANDAMENTO

### Hardening técnico implementado
- [x] Extrair verificação de origem do navegador para `src/lib/request-origin.server.ts`; rejeitar Origin diferente/malformado e `Sec-Fetch-Site: cross-site`.
- [x] Validar formato de `Content-Length` quando informado; manter limite efetivo lendo o stream, inclusive quando o cabeçalho não existe ou é impreciso.
- [x] Manter teto de 8 MiB por bloco de áudio e teto de multipart com margem limitada para cabeçalhos.
- [x] Alinhar o endpoint de seleção de cortes ao limite de produto de 30 minutos (antes aceitava até 60 minutos).
- [x] Manter validação de até 400 segmentos, 4.000 caracteres por segmento e 120.000 caracteres agregados, com timestamps dentro da duração.
- [x] CI do commit `bbc460a3c643bf71a4d5378c6ec25ef30ec6891b` aprovado: 22 arquivos de teste, 147 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42887898916.
- [x] Adicionar testes para origem exata, origem inválida, Fetch Metadata cross-site, limites de duração, quantidade/tamanho de transcrição e tempos inválidos.
- [x] CI do commit `f600a6ca7c6dbd95d05d8d776915d45e9cd40072` aprovado: 22 arquivos de teste, 147 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42887720771.

### Bloqueios que permanecem
- [ ] Autenticação e autorização reais por usuário nos endpoints de transcrição e seleção de cortes (etapa 9, adiada conforme decisão do usuário).
- [ ] Rate limiting robusto e quotas por conta; não usar memória local do processo como se fosse limitador distribuído confiável.
- [ ] Orçamento de IA por usuário, limites de concorrência e controles antiabuso compatíveis com o provedor.
- [ ] Política explícita de privacidade, consentimento, retenção e exclusão de arquivos, transcrições e resultados.
- [ ] Proteção de armazenamento privado e isolamento de dados por usuário, dependentes das etapas 6 e 9.
- [ ] Revisão de logs, mensagens de erro e exposição de dados antes de publicar.
- [ ] Testes de segurança e abuso ponta a ponta.

**Aviso importante:** a checagem de origem é apenas defesa CSRF básica; clientes fora do navegador podem omitir esses cabeçalhos. Ela não autentica usuários, não impede chamadas diretas automatizadas e não substitui rate limiting. O app não deve ser publicado para uso público antes das etapas 9 e 10.


## Etapa 11 — testes completos e homologação — EM ANDAMENTO

- [x] Manter pipeline CI com ESLint, testes unitários e build de produção.
- [x] Adicionar testes para retomada por bloco, recuperação de resultados prontos, validação de snapshots da biblioteca, origem/Fetch Metadata e limites do endpoint de cortes.
- [x] Criar roteiro executável em `QA_CHECKLIST.md` para desktop/Android: biblioteca, retomada, falhas de quota, editor/exportação, segurança e desempenho.
- [x] CI do commit `87a442df10b76bb182f1ff0429b4f7bb3367627e` aprovado: 22 arquivos de teste, 151 testes, ESLint sem erros e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42888984469.
- [ ] Executar o roteiro em Chrome desktop e Chrome Android com arquivos reais autorizados.
- [ ] Testar interrupção forçada da aba e conferir via Network que blocos de áudio concluídos não são reenviados.
- [ ] Testar vídeo próximo ao limite de 30 minutos em aparelho móvel e medir memória/latência.
- [ ] Validar exportação final em diferentes proporções e sincronização audiovisual.
- [ ] Registrar evidências de execução, bugs e resultados antes de liberar a etapa.

**Limite:** nenhuma homologação manual em dispositivo foi simulada. A aprovação do CI comprova apenas lint, testes automatizados e build.


## Etapa 10 — endurecimento adicional de Fetch Metadata (10/11/2026)
- [x] Quando Origin está ausente, aceitar somente `Sec-Fetch-Site: same-origin` ou `none`; rejeitar `same-site` (que pode incluir subdomínios diferentes), `cross-site` e valores desconhecidos.
- [x] Preservar compatibilidade com clientes antigos/fora do navegador que não enviam nenhum dos dois cabeçalhos, documentando que isso não constitui autenticação.
- [x] Ampliar testes automatizados para os estados permitidos e rejeitados.
- [x] CI do commit `d56019522d96a512f9a919761eac06f7a88d1e6e` aprovado: 22 arquivos de teste, 153 testes aprovados, ESLint com 0 erros (6 avisos preexistentes) e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42896200467.
- [ ] A proteção continua sendo defesa CSRF básica e não substitui autenticação, autorização nem rate limiting.


## Etapa 8 — validação reforçada dos checkpoints locais (10/11/2026)
- [x] Validar tipo e tamanho máximo do arquivo original (vídeo, até 600 MiB) antes de persistir um job.
- [x] Validar identificadores, nome do arquivo, corte ativo e mensagens de erro antes de salvar checkpoints.
- [x] Alinhar a validação de transcrição/cortes dos checkpoints aos limites da biblioteca de projetos, incluindo limites agregados de texto e hashtags.
- [x] Impedir snapshots em estado de revisão/pronto sem transcrição e pelo menos um corte válido.
- [x] CI do commit `b6023cc648574188e6db8f634b20058dbd2efff3` aprovado: 22 arquivos de teste, 155 testes aprovados, ESLint com 0 erros (6 avisos) e build de produção; execução https://github.com/Comunibase/corta-ai-studio/actions/runs/42896944160.
- [ ] A validação local não substitui os testes reais de interrupção e retomada em navegador.


## Etapa 8 — limites agregados e consistência dos checkpoints (10/11/2026)
- [x] Rejeitar identificador de corte ativo vazio ou composto apenas por espaços.
- [x] Aplicar o limite agregado de 120.000 caracteres também aos resultados de blocos já transcritos, não apenas à transcrição consolidada.
- [x] Adicionar testes para checkpoint adulterado com texto agregado excessivo e identificador ativo vazio.
- [ ] Confirmar CI desta revisão.


## Etapa 7 — limites agregados e integridade dos cortes (10/11/2026)
- [x] Aplicar o limite agregado de 120.000 caracteres à transcrição consolidada do projeto local, além do limite individual por trecho.
- [x] Rejeitar IDs duplicados entre cortes do mesmo projeto para evitar seleção ambígua e sobrescrita lógica na interface.
- [x] Adicionar testes automatizados para excesso de texto agregado e IDs duplicados.
- [ ] Confirmar CI desta revisão; homologação em navegador continua pendente.


## Etapa 8 — integridade dos resultados recuperáveis (10/11/2026)
- [x] Rejeitar identificadores duplicados entre cortes de um checkpoint, evitando seleção ambígua ao retomar uma análise.
- [x] Adicionar teste automatizado específico para duplicidade de IDs nos resultados recuperáveis.
- [ ] Confirmar CI desta revisão; recuperação real após fechar/reabrir navegador continua aguardando homologação manual.


## Atualização — integridade de leitura da biblioteca (10/11/2026)
- A listagem da biblioteca agora valida cada registro recuperado do IndexedDB antes de ordenar/exibir.
- Registros inconsistentes são contabilizados e sinalizados na interface; permanecem armazenados no navegador e não são apagados automaticamente.
- A abertura de um projeto valida o snapshot antes de entregá-lo à interface.
- A renomeação valida o registro existente antes de gravar, evitando perpetuar dados inválidos.
- Testes automatizados cobrem mistura de registros válidos/inválidos, preservação dos dados originais e projetos YouTube válidos.
- Esta proteção melhora a recuperação, mas a Etapa 7 continua em andamento até homologação manual desktop/Android e validação dos fluxos CRUD reais.


## Atualização — integridade de leitura dos checkpoints (10/11/2026)
- A listagem de trabalhos interrompidos agora valida cada checkpoint antes de permitir retomada.
- Checkpoints inválidos são contabilizados e sinalizados na interface, mas permanecem no IndexedDB; não são apagados automaticamente.
- Snapshots prontos inconsistentes deixam de ser oferecidos como resultados recuperáveis.
- Testes cobrem checkpoints válidos e inválidos, estados prontos incompletos e preservação das linhas originais.
- A Etapa 8 continua em andamento até testes manuais de fechamento/retomada em desktop e Android, além da otimização do cursor de decodificação e futura execução em nuvem.

- CI do HEAD `553effce77c5eda3c1680e9a2e1f74e2656954ec` aprovado após ajuste do fixture: 22 arquivos de teste, 159 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado: https://github.com/Comunibase/corta-ai-studio/actions/runs/42911337844.


## Reforço da Etapa 10 — validação estrita do upload de áudio (10/11/2026)
- O endpoint de transcrição agora aceita somente um único campo multipart `file`, sem campos extras ou arquivos duplicados.
- O arquivo deve ser não vazio, respeitar o limite de bytes e ter MIME exato `audio/wav`, formato produzido pelo codificador do cliente.
- O nome enviado ao provedor continua definido pelo servidor; o conteúdo recebido não controla campos adicionais da solicitação.
- Criados testes unitários para WAV válido, campos extras, duplicidade, arquivo vazio, tamanho excedido, MIME incorreto e valor que não é arquivo.
- Esta validação reduz a superfície de entrada, mas não substitui autenticação, rate limiting distribuído, quotas ou política de retenção.

- CI do HEAD `fc1a6663b259f09bd775c32b68b16146225e10d4` aprovado: 23 arquivos de teste, 162 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado: https://github.com/Comunibase/corta-ai-studio/actions/runs/42912058603.


## Etapa 11 — novos casos manuais para integridade e upload (10/11/2026)
- `QA_CHECKLIST.md` agora inclui testes manuais de registros corrompidos da biblioteca e checkpoints, confirmando preservação sem exclusão automática.
- Inclui também validação prática de upload único WAV e rejeição de campos extras, duplicidade, MIME incorreto, arquivo vazio e tamanho excedido.
- Estes casos ainda precisam ser executados em navegador; a inclusão no checklist não significa homologação concluída.

- CI do HEAD `825d0ab8b817c4e6ddcc386ee20f2ed2f0f2918a` aprovado após os reforços da Etapa 10 e checklist: 23 arquivos de teste, 162 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado: https://github.com/Comunibase/corta-ai-studio/actions/runs/42912332018.


## Etapa 10 — metadados do upload definidos pelo servidor (10/11/2026)
- [x] O endpoint de transcrição substitui o nome original enviado pelo navegador por `chunk.wav` ao encaminhar o arquivo ao provedor.
- [x] O provedor recebe apenas o conteúdo WAV validado e um nome fixo, reduzindo a propagação de metadados controlados pelo cliente.
- [ ] Confirmar CI desta revisão; autenticação, quotas, rate limiting e política de retenção permanecem pendentes.

- CI do HEAD `ca1864e209679505a6537ef3026abd32b566506d` aprovado: 23 arquivos de teste, 162 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado: https://github.com/Comunibase/corta-ai-studio/actions/runs/42912824851.


## Atualização — limite da resposta de seleção de cortes (10/11/2026)
- O schema server-side da resposta estruturada da IA agora limita explicitamente a lista a no máximo 8 cortes, mesmo se o provedor ignorar a instrução textual.
- O schema foi exportado para teste unitário direto; teste verifica que 8 itens são aceitos e 9 são rejeitados.
- Isso complementa a normalização posterior e reduz a superfície para respostas inesperadamente grandes.
- CI do HEAD `219e554839b89b26c70030805534d5419b1fbc4a` aprovado: 23 arquivos de teste, 163 testes aprovados, lint aprovado e build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42913555984.


## Etapa 8 — retomada por seek do decodificador (10/11/2026)
- `AudioSampleSink.samples(startTimestamp)` agora inicia a leitura no início do último bloco salvo de um prefixo contíguo, revalidando seus timestamps antes de confiar nos blocos anteriores.
- O montador de áudio preserva o índice seguinte e preenche diferenças pequenas de timestamp (até 50 ms), sem deslocar os tempos dos cortes.
- Se houver um bloco ausente antes de outros blocos salvos, o sistema não salta por cima dele: começa do início e continua conferindo índice e timestamps para reaproveitar os blocos válidos.
- O fallback de compatibilidade baseado em `OfflineAudioContext` ainda pode decodificar a faixa inteira desde o início; não foi declarado como seek otimizado.
- Testes automatizados cobrem seek no sink, continuidade do índice, preenchimento de pequena diferença temporal e prefixo contíguo.
- CI do HEAD `270b764d4691da130fea737096f465d40c4f6287` aprovado: 23 arquivos de teste, 165 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42914117262.


## Etapa 5 — preparação de evidência de áudio para o piloto (10/11/2026)
- Novo extrator local `captureAudioEvidence`: até 8 trechos WAV de 2–12 segundos, 16 kHz mono, com timestamps, limite total de 4 MiB e cancelamento.
- Interface permite capturar quadros e amostras de áudio em operações separadas, sem executar chamadas de IA ou enviar mídia nesta etapa.
- `MultimodalAnalysisInput` agora aceita evidências WAV com validação de índice, MIME, duração, timestamp e bytes agregados.
- Adaptador Gemini inclui WAV inline junto dos quadros JPEG; limite combinado de mídia de 6 MiB, no máximo 8 trechos WAV/4 MiB e consentimento por execução mantido.
- Se não houver áudio fornecido, o prompt proíbe inferir características acústicas. Se houver, orienta a descrever somente o que for audível e não afirmar instrumentos/emoções sem evidência.
- Nenhuma chave foi configurada e nenhum arquivo foi enviado ao Google. A integração segue bloqueada até autenticação server-side, autorização de credencial e validação real do modelo/privacidade.
- CI do HEAD `561eed9ae865ab6b72e6a035d9e305f475baef68` aprovado: 24 arquivos de teste, 176 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42915138858.

- Endurecimento adicional: valida o MIME real do Blob (não apenas o rótulo), descarta janelas sem amostras decodificadas e rejeita timestamps inválidos.

## Continuidade — cancelamento e entrada direta do YouTube (10/11/2026)

### Etapa 10 — cancelamento de uploads
- [x] `readLimitedBody` agora recebe o `AbortSignal` da requisição e cancela o leitor de stream quando o cliente desconecta/cancela.
- [x] O endpoint `/api/transcribe` propaga `request.signal` para a leitura limitada do multipart; evita continuar acumulando o corpo depois do cancelamento.
- [x] Testes cobrem cancelamento durante leitura pendente e requisição já cancelada antes de começar.
- [ ] Confirmar CI desta revisão; autenticação, rate limiting distribuído e quotas por usuário permanecem pendentes.

### Etapa 5 — piloto direto de URL pública do YouTube
- [x] Criado `gemini-youtube.server.ts` com construtor para a Gemini Interactions API: entrada de texto + URI oficial do vídeo, `store: false` e saída validada pelo contrato multimodal.
- [x] Reutiliza `parseYouTubeUrl` e normaliza para URL canônica; não baixa, extrai, armazena nem faz scraping do vídeo.
- [x] Exige consentimento explícito para uso do nível gratuito e confirmação de que o vídeo do YouTube é público; não aceita a categoria genérica “teste” para esse caminho, pois a documentação do provedor limita a entrada a vídeos públicos.
- [x] O modelo configurado é `gemini-3.5-flash-lite`, listado como estável e compatível com áudio/vídeo. A documentação do Gemini descreve URLs públicas do YouTube como recurso em prévia, atualmente sem custo anunciado e com limite de 8 horas/dia no nível gratuito; preço/limites podem mudar.
- [x] Testes automatizados cobrem URL/timestamp canônico, duração conhecida ou descoberta pelo modelo, divergência de metadados, consentimento, formato da chamada, resposta, erro do provedor e JSON inválido.
- [ ] Conectar a chamada a uma rota autenticada somente após etapa 9 e autorização explícita da chave Gemini.
- [ ] Testar com vídeo público autorizado, medir precisão de timestamps e confirmar limites/qualidade do modelo; não usar URL privada/não listada.
- Referências oficiais: https://ai.google.dev/gemini-api/docs/video-understanding e https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite.

### Etapa 5/11 — corrida de eventos e cancelamento de mídia
- [x] Corrigida a janela de corrida entre a verificação inicial de cancelamento e o registro do listener no extrator de áudio.
- [x] A captura de quadros agora trata evento de mídia que termina antes do listener ser registrado e verifica cancelamento/erro logo após a inscrição.
- [x] O decodificador principal usa a mesma proteção contra cancelamento durante a inicialização.
- [x] Teste específico para cancelamento durante a construção do input de áudio; os demais casos de mídia permanecem no checklist manual.
- [ ] Confirmar CI da revisão completa.

- CI do commit `01a4c2c622b8214348e451b4e8648d2dc110939b` aprovado: 25 arquivos de teste, 186 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42916913241.

## Etapa 7 — persistência de resultados de análise do YouTube (10/11/2026)
- [x] A validação de snapshots locais aceita dois estados distintos para projetos YouTube: link salvo ainda não analisado (duração zero e sem resultados) e análise concluída (duração finita de 10 a 1.800 segundos, transcrição/cortes dentro dos limites e sem Blob de vídeo local).
- [x] Rejeita URL vazia/malformada, URL anexada indevidamente a projeto marcado como arquivo local e resultados associados a projeto YouTube sem duração conhecida.
- [x] Testes cobrem snapshot YouTube analisado válido e combinações inconsistentes.
- [ ] Ligar a persistência ao fluxo de análise direta do YouTube quando a rota autenticada da etapa 9 estiver autorizada.
- [ ] Implementar a reabertura visual dos cortes YouTube e deixar claro que exportação final exige o arquivo original local; a URL pública não é baixada nem armazenada.
- [ ] Homologar a biblioteca em desktop/Android.
- CI do commit `a9e4e5946af32f011f8838f18e8fd1979844e98f` aprovado: 25 arquivos de teste, 187 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42917365873.

## Etapa 6 — máquina de estados do upload em nuvem (10/11/2026)
- [x] Implementada transição pura `transitionCloudVideoRecord`, sem acesso a provedor, para controlar a sequência de estados dos uploads.
- [x] PUT simples só conclui diretamente; multipart precisa passar por `uploading` antes de concluir.
- [x] Uploads abortados/expirados recebem `deletedAt` apenas quando a operação de limpeza já ocorreu; expiração só é permitida depois de `expiresAt`.
- [x] Bloqueia rollback para `initiated`, transições após estados finais, conclusão após expiração e timestamps retroativos; também rejeita estados desconhecidos.
- [x] Testes automatizados para PUT simples, multipart, abort, expiração, rollback e datas inválidas.
- [ ] A integração real continua bloqueada por autenticação, política de retenção/cotas e autorização para criar/configurar R2/Worker/CORS/credenciais.
- CI do commit `56bc905cdb07e7f137601cffc7d3b919229896ef` aprovado: 25 arquivos de teste, 191 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42917734033.

## Etapa 8 — proteção contra lacunas nos checkpoints (10/11/2026)
- [x] Teste de regressão comprova que, se existirem blocos salvos 1 e 2 mas faltar o bloco 0, a retomada não faz seek para depois da lacuna: decodifica desde o início, reusa os blocos cujos índices/timestamps continuam válidos e reenvia apenas os blocos ausentes.
- [x] Teste adicional cobre cancelamento do decodificador durante a construção do input, antes de consultar a faixa de áudio; garante liberação do recurso.
- CI do commit `d0d08c25e264240c5f4f49e6c29cb6fd4212bb56` aprovado: 25 arquivos de teste, 192 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42918044026.
- CI do commit `ed51f66060828f396419cfb3919466e182d0fbf3` aprovado após o teste de lacuna: 25 arquivos de teste, 193 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42918147106.

## Etapa 7 — reabertura visual de cortes do YouTube (10/11/2026)
- [x] Projetos YouTube com cortes salvos agora reabrem em modo de resultados, restaurando duração, transcrição, cortes e corte ativo.
- [x] Novo helper gera URL do player oficial `youtube-nocookie.com` com `start`/`end` do corte selecionado; não baixa nem modifica o audiovisual.
- [x] A tela exibe a lista de cortes e a prévia oficial do intervalo selecionado; a biblioteca mostra a quantidade de cortes salvos.
- [x] Salvar novamente o link não apaga duração, transcrição nem cortes existentes.
- [x] A tela deixa explícito que edição/exportação final exige o arquivo original autorizado; a URL pública não é convertida em arquivo local.
- [ ] Ligar a análise automática do YouTube à tela somente após rota autenticada da etapa 9 e credencial Gemini autorizada.
- [ ] Validar manualmente player e reabertura em Chrome desktop/Android.
- CI do commit `daf393f114f4f05e0bbf4622cab02b9a494ffe42` aprovado: 25 arquivos de teste, 195 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42918504468.

## Etapa 10 — limite de tokens e retries da seleção de cortes (10/11/2026)
- [x] A chamada de seleção de cortes agora limita a geração a 2.500 tokens de saída, suficiente para o schema de até 8 cortes dentro dos campos definidos.
- [x] Desabilitados retries automáticos (`maxRetries: 0`) para evitar chamadas/cobranças duplicadas sem ação explícita do usuário; uma falha pode ser tentada novamente manualmente.
- [x] Constantes e testes verificam os limites de uso configurados.
- [ ] Ainda faltam autenticação, rate limiting distribuído, quotas por usuário, proteção contra abuso e política de retenção/exclusão antes de uso público.
- CI do commit `0a8f1012ce308899a1a28ed9a2cbeaa4d539927c` aprovado: 25 arquivos de teste, 196 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42918815229.

## Etapa 5/10 — limites de geração do piloto YouTube (10/11/2026)
- [x] O adaptador YouTube agora usa `thinking_level: low` e `max_output_tokens: 3.500`, com temperatura 0,2, para limitar geração e manter a resposta dentro do contrato de cortes.
- [x] A API Interactions só aceita resposta com `status: completed`; estados `incomplete`, `failed` ou outros não são tratados como análise válida, mesmo que tragam texto parcial.
- [x] Testes verificam o limite de tokens, configuração de thinking e rejeição de respostas incompletas.
- [ ] Validar a qualidade/latência e o risco de truncamento em vídeo público autorizado antes de ligar a chamada à interface.
- CI do commit `b92d239be99815bc613d560c01027629745b287f` aprovado: 25 arquivos de teste, 197 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42919180316.


## Revisão de compatibilidade do Gemini — 10/11/2026
- [x] Reconsultada a documentação oficial: Gemini 3.5 Flash-Lite continua listado como modelo estável e compatível com vídeo/áudio; a API Interactions também o lista entre os modelos suportados.
- [x] Confirmado que Gemini 3.8 Flash também está estável e oferece entrada multimodal, mas a disponibilidade, preço e condições de uso são diferentes; a documentação informa preço promocional até 31/12/2026 e preço padrão a partir de 01/01/2027.
- [x] Mantido gemini-3.5-flash-lite no piloto: a autorização anterior do usuário foi expressamente para esse modelo e nível gratuito, em vídeos públicos/de teste. Não há troca automática para 3.8 nem ativação de cobrança.
- [ ] Qualquer migração para outro modelo ou nível pago exige nova comparação de custo/privacidade e autorização explícita.
- Fontes oficiais consultadas: https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite ; https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash ; https://ai.google.dev/gemini-api/docs/latest-model ; https://ai.google.dev/gemini-api/docs/video-understanding ; https://ai.google.dev/gemini-api/docs/interactions-overview.


## Etapa 5 — integridade da fonte YouTube (10/11/2026)
- [x] A entrada de vídeo enviada ao Gemini agora é construída somente com o ID validado, removendo `t`/`start` do link original para que a análise considere a fonte completa.
- [x] O timestamp original continua preservado no projeto e no player oficial; ele não limita a janela de análise da IA.
- [x] Teste de regressão confirma que um link com `t=90` gera entrada Gemini sem deslocamento inicial.
- [ ] Validar o comportamento com vídeo público autorizado após autenticação e credencial serem configuradas.

- CI do HEAD `dc990580e3ef3d06017903ad4879f2edef213d6a` aprovado após os testes de modelo fixado e análise da fonte YouTube completa: 25 arquivos de teste, 197 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42925870598.

- CI do HEAD `98f16550ad693f20dc4ca1292b8f83e1de100f13` aprovado após registrar esta revisão: 25 arquivos de teste, 197 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42926008853.


## Etapa 5 — processamento agentic do YouTube (10/11/2026)
- [x] Ativado `processing: "agentic"` no item de vídeo do adaptador Gemini YouTube.
- [x] Acrescentado teste de contrato que exige esse modo no corpo da Interactions API.
- [x] A documentação oficial confirma suporte do Gemini 3.5 Flash-Lite ao modo agentic, que explora dinamicamente a linha do tempo em vez da amostragem estática fixa de 1 FPS.
- [x] Mantidos consentimento de uso do nível gratuito, vídeo estritamente público, `store:false`, modelo autorizado e limite de saída.
- [ ] Testar em vídeo público autorizado após configuração de autenticação e credencial; ainda não foi feita chamada real.


## Etapa 5 e CI — proteções adicionais (10/11/2026)
- [x] Teste garante que a ausência de `GEMINI_API_KEY` bloqueia o provider antes de qualquer chamada de rede.
- [x] Teste garante que o `AbortSignal` da requisição é propagado ao Gemini, permitindo cancelamento pelo cliente.
- [x] Workflow CI atualizado de `actions/checkout@v4` para `@v6`, alinhando o runtime Node 24 e a versão atual recomendada; aguardar CI do novo HEAD antes de marcar a atualização validada.
- [ ] Nenhuma chave foi criada/configurada e nenhum request real ao Gemini foi executado.


## Etapa 10 — tratamento de dados e privacidade (10/11/2026)
- [x] Criado `DATA_HANDLING_DRAFT.md`, distinguindo processamento local, dados enviados ao gateway de IA, biblioteca/checkpoints IndexedDB e adaptadores Gemini ainda não conectados.
- [x] Documentado que a checagem de Origin/Fetch Metadata não substitui autenticação e que as rotas/funções atuais não devem ser liberadas ao público geral.
- [x] Listadas as decisões que não podem ser presumidas: retenção, cotas, expiração de uploads, exclusão/recuperação, região/provedor de nuvem e retenção dos provedores de IA.
- [ ] Revisar/aprovar as decisões de retenção e cotas antes de configurar armazenamento remoto.
- [ ] Implementar autenticação/autorização e rate limiting distribuído antes de qualquer liberação pública.

- CI do HEAD `a297d9de6a08bafb19ea5cb236d0b2af3675a5d8` aprovado após as melhorias de processamento agentic, cancelamento, guarda de chave e rascunho de tratamento de dados: 25 arquivos de teste, 199 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado. `actions/checkout@v6` executou sem aviso de runtime Node 20. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42929089965.

- [x] O adaptador multimodal de arquivo local também aceita e propaga `AbortSignal` ao Gemini; teste cobre o repasse do sinal ao `fetch` do provider.
- [ ] Validar cancelamento durante uma chamada real somente após autenticação, credencial e autorização de teste.

- [x] O piloto multimodal verifica cancelamento antes de preparar o corpo e entre cada leitura/conversão de Blob; teste confirma que uma chamada já cancelada não lê mídia nem acessa a rede.

- CI do HEAD `8b3e84081103299846d9cd51f3774ff098832c74` aprovado após as proteções de cancelamento antes da leitura/conversão de mídia: 25 arquivos de teste, 201 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; `actions/checkout@v6` sem aviso de runtime Node 20. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42929584299.

- CI do HEAD `ee55facdf4dc7d8a83b2115e7706dbe2475648fa` aprovado após a última atualização documental: 25 arquivos de teste, 201 testes aprovados, ESLint com 0 erros e 6 avisos, build de produção aprovado; `actions/checkout@v6` sem aviso de runtime Node 20. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42929713853.


## Etapas 7 e 8 — proteção de checkpoint ativo (11/11/2026)
- [x] Auditoria identificou uma condição de corrida: a interface permitia excluir o checkpoint da análise que ainda estava escrevendo blocos em IndexedDB; os workers poderiam recriar o registro após a exclusão.
- [x] Adicionada regra pura e testada para impedir a exclusão do checkpoint ativo enquanto o processamento está em andamento.
- [x] Interface desabilita o botão de exclusão do checkpoint ativo e o handler também valida a regra, protegendo contra acionamento fora do botão.
- [x] Checkpoints de outras análises e análises já concluídas continuam podendo ser excluídos.
- [x] Checklist manual atualizado para validar a proteção em navegador.
- [ ] Homologação manual desktop/Android, encerramento forçado, quota cheia e concorrência entre abas continuam pendentes; a CI automatizada não substitui esses testes.
- [ ] Sincronização em nuvem permanece fora da etapa local e depende da etapa 6, autenticação da etapa 9 e autorizações explícitas.

- CI do HEAD `084c4c9c7c4d40130a74f57356784463945181a5` aprovado após a proteção contra exclusão de checkpoint ativo: **25 arquivos de teste, 208 testes aprovados**, ESLint com 0 erros e 6 avisos, build de produção aprovado. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42944715190.


## Etapa 7 — busca inclusiva na biblioteca (11/11/2026)
- [x] Pesquisa local agora ignora diferenças de acentuação e maiúsculas/minúsculas, mantendo busca por nome, nome do arquivo e URL.
- [x] Teste automatizado confirma que a busca por `video` encontra projeto chamado `Vídeo favorito`.
- [x] Checklist manual inclui validação de pesquisa sem acentos.
- [ ] Homologação manual da biblioteca em Chrome desktop/Android permanece pendente.

## CI atualizado após melhoria da biblioteca
- HEAD validado: `5a9c0457b8ea4780f2d807704556c983e56485bb`.
- Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/42951699113.
- Resultado: 25 arquivos de teste e 208 testes aprovados; lint sem erros (6 avisos já existentes); build de produção aprovado.


## Etapa 8 — validação de checkpoint sem transcrição (11/11/2026)
- [x] Auditoria identificou que um checkpoint com `segments: []` podia passar pela validação, embora a retomada o interpretasse como transcrição já concluída e pulasse o envio dos blocos de áudio.
- [x] A validação agora exige pelo menos um segmento sempre que `segments` estiver presente; checkpoints vazios são classificados como inconsistentes e preservados, sem serem oferecidos para retomada.
- [x] Teste unitário cobre checkpoint na etapa `finding` com transcrição vazia.
- [x] Checklist manual atualizado para verificar que o registro inconsistente é preservado.
- [ ] Homologação real em navegador/IndexedDB continua pendente.

- [x] CI validada após a correção: 25 arquivos de teste e 209 testes aprovados; ESLint sem erros (6 avisos preexistentes); build de produção concluído no commit `f5111ca4c5b0b15bb15eaa0fedd70453262d28d9`.


## Etapa 8 — integridade dos segmentos nos checkpoints (11/11/2026)
- [x] Auditoria encontrou que um checkpoint com propriedade `segment` ausente (`undefined`) podia passar pela validação, embora o formato válido exija um segmento ou `null` explícito para bloco sem fala.
- [x] Validação agora rejeita segmentos ausentes/malformados; `null` continua válido para blocos silenciosos ou sem texto.
- [x] Teste unitário cobre a propriedade ausente, sem alterar o formato dos checkpoints válidos.
- [ ] Executar CI no HEAD atualizado e manter a homologação real de IndexedDB/navegador pendente.

## Auditoria de política de repetição da transcrição (11/11/2026)
- [x] Confirmado no código e no histórico do roadmap: o endpoint de transcrição já usa até duas repetições limitadas para falhas de rede e HTTP 429/500/502/503/504, com backoff curto e `Retry-After` limitado a 5 segundos.
- [x] A política não foi alterada nesta revisão; a documentação antiga sobre não repetir automaticamente refere-se à seleção de cortes por IA, não à transcrição.
- [ ] Ainda falta validar a política contra indisponibilidade/limitação real do provedor; não fazer teste real sem credenciais/ambiente autorizado.

- [x] Adicionado teste automatizado de integração do cliente de transcrição: resposta HTTP 503 com `Retry-After: 0` é repetida uma vez e a transcrição prossegue; teste verifica cinco chamadas no cenário de quatro blocos.


## CI — integridade dos checkpoints e retry (11/11/2026)
- [x] HEAD validado: `eb982ab506469d63aa83ebc3280b81674e94f3e3`.
- [x] GitHub Actions execução `42953629886`: **25 arquivos de teste, 210 testes aprovados**, ESLint com 0 erros e 6 avisos preexistentes, build client/SSR/Nitro de produção aprovado.
- [x] Inclui rejeição de `completedChunks[].segment` ausente e teste automatizado de retry HTTP 503 com `Retry-After: 0`.
- [ ] Testes manuais em navegador/IndexedDB/Android e simulação real de falhas de provedor continuam pendentes.


## Etapa 6 — verificação do objeto após upload (11/11/2026)
- [x] Adicionado `completeCloudVideoRecord`: antes de marcar o vídeo como concluído, exige fatos observados no servidor/provedor (chave do objeto, tamanho exato e MIME correspondente).
- [x] Rejeita objeto com chave divergente, tamanho diferente/não inteiro ou tipo de conteúdo divergente.
- [x] Mantém a transição de estado separada da confirmação: o adaptador futuro deve obter esses fatos por operação server-side (HEAD/resultado de multipart), nunca aceitar valores declarados pelo navegador.
- [ ] Integração real segue bloqueada até autenticação, política de armazenamento aprovada e autorização para configurar provedor/bucket/Worker/segredos.


## CI — etapa 6, verificação de objeto armazenado (11/11/2026)
- [x] Commit validado: `bc6b4c951847641becb7b970c6caf2b472349bc6`.
- [x] GitHub Actions execução `42954085719`: **25 arquivos de teste, 211 testes aprovados**, ESLint com 0 erros e 6 avisos preexistentes; build client/SSR/Nitro concluído.
- [x] Novos testes cobrem chave, tamanho e MIME divergentes antes da conclusão do upload.
- [ ] Integração de provedor, bucket privado, sessão autenticada, cotas transacionais e política de retenção/exclusão continuam pendentes de autorização e decisões explícitas.


## Etapa 6 — validação defensiva e concorrência de cotas (11/11/2026)
- [x] Validação dos metadados agora verifica tipos em runtime antes de usar métodos de string; entradas JSON malformadas não causam falhas inesperadas ao acessar nome/MIME/UUID.
- [x] Testes cobrem objeto nulo, nome e MIME com tipo incorreto e identificador de proprietário inválido.
- [ ] `assertStorageQuota` é apenas uma pré-verificação aritmética: não reserva cota e não protege contra duas requisições simultâneas.
- [ ] Na integração, reservar bytes pendentes atomicamente no banco (transação/atualização condicional), com chave de idempotência única por usuário e upload; liberar a reserva somente após limpeza confirmada e converter pendente em usado após HEAD/complete verificado.
- [ ] Testar corrida de duas iniciações simultâneas, repetição da mesma chave de idempotência, falha entre reserva e criação multipart e compensação/limpeza.
- [ ] Não simular atomicidade no helper local: depende de banco, sessão autenticada e integração autorizada.


## Etapa 6 — casos-limite adicionais (11/11/2026)
- [x] Ampliados os testes de cota para valores fracionários, negativos, limite numérico seguro e overflow aritmético.
- [x] Ampliados os testes de fatos do provedor para MIME/tamanho com tipos incorretos e instante de conclusão inválido.
- [x] Adicionado teste de registro de lifecycle nulo/malformado.
- [ ] Aguardar CI do HEAD atualizado antes de considerar esta rodada validada.


## Etapa 6 — vínculo com proprietário autenticado (11/11/2026)
- [x] Adicionado `validateCloudVideoMetadataForOwner`: valida o contrato e compara o proprietário dos metadados com o UUID obtido da sessão autenticada no servidor.
- [x] Testes cobrem proprietário correto, UUID autenticado inválido e tentativa de enviar metadados de outro proprietário.
- [ ] A rota real ainda deverá obter `authenticatedOwnerId` da sessão verificada; nunca do JSON do navegador. A função é contrato puro e não cria autenticação.

## CI — validação defensiva final da etapa 6 (11/11/2026)
- [x] HEAD validado: `52390486dfe2a3dd3c83ff81f51200877c0230af`.
- [x] GitHub Actions execução `42954980654`: **25 arquivos de teste e 215 testes aprovados**, ESLint com 0 erros e 6 avisos preexistentes; build client/SSR/Nitro de produção aprovado.
- [x] Confirmados os testes de metadados malformados, fatos do objeto, limites aritméticos de cota, lifecycle e vínculo do proprietário.
- [ ] Homologação manual e integração com provedor real continuam pendentes; CI não comprova upload remoto nem isolamento real entre contas.

## Etapa 10 — auditoria de superfície de IA e bloqueio pré-publicação (11/11/2026)
- [x] Inspecionada a superfície server-side: `POST /api/transcribe` aplica limite de corpo, validação WAV e defesa CSRF por Origin/Fetch Metadata, mas ainda não valida sessão autenticada.
- [x] Inspecionada a server function `findClips`: valida o payload e limita saída/tentativas, porém ainda não exige identidade autenticada nem cota por usuário.
- [x] Registrado explicitamente que Origin/Fetch Metadata não autentica clientes e pode ser omitido por clientes não-browser; não tratar essa defesa como barreira contra abuso/custo.
- [x] Documentado bloqueio de lançamento público até login/autorização server-side, rate limiting distribuído e cotas por conta.
- [ ] Implementar autenticação/autorização real na etapa 9 (mantida por último conforme decisão do usuário), e só então repetir testes de acesso anônimo, usuário autenticado e abuso de custo.


## Etapa 10 — correção de formatação do prompt de seleção de cortes (11/11/2026)
- [x] Auditoria encontrou que o objetivo opcional do criador era concatenado com a sequência literal `\\n`, em vez de uma quebra de linha real, o que podia misturar o objetivo com a transcrição enviada ao modelo.
- [x] Extraída a função pura `buildFindClipsPrompt`, que centraliza a montagem do prompt validado e produz quebras de linha reais.
- [x] Acrescentados testes para objetivo presente/ausente, separação entre objetivo e transcrição e ausência de sequência escapada literal.
- [ ] Aguardar CI do novo HEAD; teste de integração real com gateway continua pendente de credencial/autorização.


## Etapa 10 — proteção contra instruções embutidas na transcrição (11/11/2026)
- [x] O prompt de seleção de cortes agora classifica explicitamente objetivo e transcrição como dados não confiáveis e orienta o modelo a ignorar instruções embutidas que tentem substituir as regras do editor.
- [x] Mantidas as regras de saída, duração, quantidade, idioma e seleção de trechos no bloco de instruções separado do conteúdo fornecido pelo usuário.
- [ ] Aguardar CI do novo HEAD; prompt hardening reduz risco de prompt injection, mas não substitui validação server-side da saída nem autenticação.

- [x] Extraídas as instruções de sistema para `buildFindClipsInstructions`, mantendo-as separadas do prompt que contém transcrição/objetivo; teste unitário garante que a proteção contra prompt injection e os limites de duração permaneçam presentes.


## Atualização etapa 3/10 — precisão dos limites de corte (11/11/2026)
- Corrigido um caso-limite em que o arredondamento dos timestamps para décimos podia colocar o fim do corte alguns centésimos além da duração real da fonte.
- A normalização agora limita o fim ao décimo inferior da duração e reajusta o início para preservar o mínimo de 10 segundos quando possível.
- Incluídos testes para fontes com duração fracionária e cortes próximos ao limite final.
- Aguardando CI da branch de prévia; homologação manual do editor continua pendente.


## Correção adicional — ajuste manual do fim do corte (11/11/2026)
- O mesmo limite fracionário também foi protegido no ajuste manual da borda final: ao arrastar o fim, o arredondamento agora usa o décimo inferior da duração real.
- Teste de regressão cobre fonte de 10,09 s e tentativa de arrastar além do fim.
- CI desta correção será registrada após a execução mais recente.


## Etapa 7 — navegação direta para a biblioteca (11/11/2026)
- [x] O atalho "Meus projetos" da navegação lateral agora leva à biblioteca local em vez de exibir uma mensagem de recurso futuro.
- [x] Adicionado atalho "Biblioteca" no cabeçalho móvel quando a visão geral está aberta.
- [x] Mantida a distinção entre biblioteca local já funcional e sincronização em nuvem ainda pendente; nenhum botão promete nuvem inexistente.
- [ ] Validar navegação/rolagem no Chrome desktop e Android.


## Etapa 8 — confirmação de gravação antes de concluir a transcrição (11/11/2026)
- [x] Adicionado teste de concorrência que mantém as gravações dos checkpoints pendentes enquanto a transcrição trabalha com até três blocos simultâneos.
- [x] O teste comprova que a transcrição não resolve antes de todas as callbacks de persistência dos blocos concluídos terminarem.
- [ ] Testar em navegador real a interrupção abrupta durante gravação IndexedDB e a retomada em Android/desktop.

## Documentação — distinção entre retries da transcrição e da seleção de cortes (11/11/2026)
- [x] Revisado o README: a transcrição pode repetir até duas vezes falhas transitórias de rede/HTTP elegíveis; a seleção de cortes por IA permanece sem retry automático para evitar consumo duplicado.
- [x] A descrição agora distingue explicitamente as duas políticas e não sugere que todo o app esteja sem retries.
- [ ] Aguardar CI do HEAD documental atualizado.

## Hardening de integridade local — 11/11/2026
- [x] Validadores de projetos e trabalhos locais agora rejeitam registros nulos/arrays e entradas nulas ou não-objeto em transcrições, blocos e cortes com erros de domínio previsíveis.
- [x] Testes de regressão adicionados para snapshots corrompidos; inspeção da biblioteca continua preservando registros inválidos em vez de apagá-los.
- [ ] Aguardar CI do HEAD com a validação defensiva.


## Editor profissional — escopo aprovado pelo usuário (11/11/2026)
- [x] Separar as legendas em trechos editáveis a partir das palavras temporizadas; permitir correção do texto por trecho.
- [x] Disponibilizar presets visuais Creator, Clássica e Minimalista na prévia e na renderização exportada.
- [x] Adicionar seleção real de resolução vertical: 720 × 1280 e 1080 × 1920, com bitrate proporcional.
- [x] Validar a estrutura das legendas antes da renderização e cobrir as resoluções suportadas por testes.
- [ ] Homologar no Chrome Android e desktop se as alterações de texto/estilo coincidem entre prévia e arquivo exportado.
- [ ] Ampliar personalização: família/tamanho de fonte, cor, contorno/fundo, posição e aplicar estilo a todos os cortes.
- [ ] Construir timeline de edição com controle preciso de cada legenda, cortes e áudio.
- [ ] Implementar reenquadramento inteligente com detecção/seguimento de rosto e opções de layout.
- [ ] Multicâmera real somente quando a fonte possuir múltiplas trilhas/ângulos de câmera; para fontes monocâmera, oferecer cortes, zooms e reenquadramento sem simular ângulos inexistentes.
- [ ] Recursos visuais avançados: B-roll, sobreposições, split-screen, vídeo de reação e transições, sujeitos a capacidade técnica/licenças e validação.
- [ ] Exportar e validar codecs/formatos compatíveis em dispositivos móveis; não prometer MP4 quando o navegador só oferecer WebM.
- [ ] Qualidade e desempenho de exportação 720p/1080p em Android de memória limitada.

**Nota de produto:** a implementação inicial entrega edição de texto por trecho, três estilos e duas resoluções; não representa ainda um editor multicâmera completo nem paridade funcional com Opus Clip/Submagic. Esses recursos permanecem no roadmap e só serão marcados como concluídos após implementação e testes reais.


### Personalização avançada de legendas — implementação inicial
- [x] Preferências por corte persistidas no projeto: preset, tamanho, cor do texto, cor do fundo, posição vertical e família tipográfica.
- [x] Prévia usa as preferências persistidas e exportação Canvas aplica os mesmos parâmetros.
- [x] Validação de faixa e formato para impedir estilos malformados nos snapshots locais.
- [x] Testes unitários de estilo padrão, limites e valores inválidos.
- [ ] Homologar visualmente Android/desktop e ajustar acessibilidade/contraste; opções adicionais e aplicação global continuam futuras.



### Timeline de legendas — primeira implementação (11/11/2026)
- [x] Linha do tempo visual proporcional à duração do corte, com blocos selecionáveis.
- [x] Selecionar um bloco posiciona a prévia no início da legenda correspondente.
- [x] Ajuste individual de início/fim em décimos de segundo, limitado à duração do corte e aos trechos vizinhos para impedir sobreposição.
- [x] Alterações de texto e temporização continuam vinculadas ao corte e persistem nos snapshots locais.
- [x] Testes automatizados para precisão, limites, duração mínima e entradas inválidas.
- [ ] Homologar a interação da timeline em Chrome desktop/Android, incluindo teclado, toque e acessibilidade.
- [ ] Expandir para trilhas independentes de vídeo/áudio, divisão/união de cortes e edição multipista; não implementado nesta primeira entrega.


## Divisão de cortes na timeline — primeira entrega (11/11/2026)
- [x] Dividir o corte no ponto atual da prévia, com precisão de décimos de segundo.
- [x] Exigir no mínimo 10 segundos em cada parte, respeitando o limite atual de 8 cortes.
- [x] Preservar metadados/estilo e repartir as legendas entre as duas partes, cortando trechos que cruzam a divisão.
- [x] Testes automatizados para divisão, partição das legendas e limites inválidos.
- [ ] Testar manualmente divisão, reprodução e exportação das duas partes em desktop/Android.
- [ ] Edição multipista de áudio/vídeo, união de cortes e múltiplas fontes/ângulos continuam fora desta entrega.


### Aplicar estilo de legenda em todos os cortes — primeira entrega (11/11/2026)
- [x] Adicionado comando no editor para aplicar ao projeto inteiro o preset, fonte, tamanho, cores e posição atualmente selecionados.
- [x] A ação atualiza os estilos persistidos de todos os cortes, sem alterar texto, timestamps ou intervalos de legenda.
- [ ] Validar manualmente em desktop/Android, salvar/reabrir o projeto e comparar a exportação de cortes diferentes.


### Primeira faixa independente — áudio original (11/11/2026)
- [x] Adicionado controle independente para incluir ou silenciar o áudio original na exportação do corte.
- [x] A faixa de vídeo permanece como fonte principal; áudio e legendas têm controles próprios na seção “Faixas da edição”.
- [x] O estado padrão mantém o áudio original ligado para preservar o comportamento anterior.
- [ ] Homologar exportação com áudio ligado/desligado em Chrome desktop e Android, conferindo que o vídeo continua íntegro e que o arquivo silencioso não contém trilha de áudio.
- [ ] Trilhas adicionais de música, efeitos, narração, B-roll e múltiplas câmeras ainda não estão implementadas; multicâmera depende de múltiplas fontes/ângulos autorizados.


### Faixa de música de fundo e mixer básico (11/11/2026)
- [x] Upload local de um arquivo de áudio de até 25 MiB, validado por MIME e tamanho.
- [x] Música de fundo em faixa separada, com volume de 0 a 100%, repetida quando menor que o corte.
- [x] Controle independente de inclusão e volume do áudio original (0 a 100%).
- [x] Mistura de áudio original e música no fluxo de exportação, sem enviar a mídia para serviços externos.
- [ ] Validar arquivos MP3/WAV/OGG reais, sincronização, clipping e mixagem em Chrome desktop/Android.
- [ ] Persistência local da referência/arquivo de música por projeto ainda não implementada; o arquivo selecionado vale enquanto o editor permanece aberto.
- [ ] Narração, múltiplos clipes de áudio, envelopes/automação de volume, fade in/out e timeline de áudio continuam pendentes.


## Faixas de áudio — mixer e narração (11/11/2026)
- [x] Música de fundo local com volume independente, repetição automática e mistura na exportação.
- [x] Áudio original com chave liga/desliga e volume independente.
- [x] Faixa de narração/voz em off com arquivo local, volume próprio e ponto de entrada ajustável entre 0 e 60 segundos do corte.
- [x] Narração toca uma vez; música pode repetir; as três fontes são mixadas no mesmo fluxo de áudio da exportação.
- [x] Validação de tipo/tamanho dos arquivos e faixa de volume/offset coberta por testes unitários.
- [ ] Prévia sincronizada das faixas na reprodução do editor, persistência das escolhas ao reabrir o projeto e testes reais MP3/WAV/OGG em Chrome desktop/Android permanecem pendentes.
- [ ] Fade-in/fade-out, automação de volume e múltiplos clipes de áudio por faixa continuam no próximo ciclo.


## Automação de volume — fades (11/11/2026)
- [x] Fade-in e fade-out independentes para música de fundo e narração, ajustáveis de 0 a 5 segundos.
- [x] Envelopes de ganho programados no Web Audio durante a exportação; fade-out da música acompanha o final do corte e o da narração respeita seu ponto de entrada e a duração disponível.
- [x] Validação e testes automatizados dos limites de duração dos fades.
- [ ] Homologação auditiva com arquivos reais, incluindo cortes curtos e narração menor que o vídeo, permanece pendente.
- [ ] Curvas de volume com keyframes na timeline e automação editável por trecho ficam para a etapa de timeline avançada.


## Prévia sincronizada de áudio no editor (11/11/2026)
- [x] Música de fundo e narração carregadas localmente para a prévia do editor, sem envio a serviços externos.
- [x] Sincronização com play/pause, seek e limites do corte; música repete e narração respeita o ponto de entrada.
- [x] Volume e fades configurados para a exportação também refletem na prévia.
- [ ] Homologação prática com arquivos MP3/WAV/OGG e dispositivos reais permanece pendente.
- [ ] Persistência dos arquivos e configurações de áudio ao reabrir o projeto continua pendente.


## Persistência local das faixas de áudio (11/11/2026)
- [x] Configurações, Blob da música e Blob da narração passam a integrar o próprio corte e são preservados no snapshot do projeto.
- [x] Ao reabrir um projeto salvo, as faixas e ajustes de volume, fades e ponto de entrada são restaurados do IndexedDB.
- [x] Validação de tipo, tamanho por arquivo (25 MB), nomes, volume, fades, offset e limite agregado de 100 MB por projeto.
- [ ] O usuário precisa salvar o projeto na biblioteca para persistir as alterações; sincronização em nuvem e backup seguem pendentes.
- [ ] Homologação real de salvar, fechar navegador e reabrir com faixas de áudio continua pendente.


## Timeline multifaixas visual (11/11/2026)
- [x] Timeline do corte apresenta faixas alinhadas para vídeo, áudio original, música, narração e legendas.
- [x] Playhead acompanha a prévia; barras refletem faixa ativa, ponto de entrada da narração e fades configurados.
- [ ] Arrastar clipes, múltiplos segmentos por faixa, keyframes e edição granular de sobreposição permanecem no roadmap.
- [ ] Homologação visual em desktop/mobile permanece pendente.


## Multicâmera — gerenciamento de fontes e prévia (11/11/2026)
- [x] Modelo por corte para até 3 ângulos adicionais, arquivos locais MP4/WebM/MOV e sincronização ajustável de -60 a +60 segundos.
- [x] Marcação de até 20 trocas no playhead; prévia alterna entre a câmera principal e as fontes adicionais.
- [x] Arquivos e trocas ficam no corte e podem ser preservados no snapshot local; validação por fonte e limite agregado.
- [x] Exportação 720p/1080p usa as fontes adicionais e aplica as trocas de câmera no timestamp correto; mantém o áudio original da câmera principal.
- [x] Dissolução configurável de 0 a 2 segundos por troca, editável após a marcação e sincronizada na prévia e na exportação; projetos antigos preservam cortes secos.
- [ ] Homologação com gravações reais de duas ou mais câmeras, sincronização labial e transições permanece pendente.


## B-roll / vídeos de apoio (11/11/2026)
- [x] Até 3 inserções de vídeo por corte, com intervalos ajustáveis, offset interno da fonte e layout picture-in-picture ou tela cheia.
- [x] Prévia sincronizada com o playhead; exportação desenha B-roll sobre a câmera ativa e mantém legendas por cima.
- [x] Blobs e metadados são persistidos no projeto local; validação de formato, intervalo e tamanho (100 MB por arquivo; 300 MB por projeto).
- [x] Dividir um corte recorta os intervalos de B-roll e ajusta o offset da fonte na segunda parte.
- [ ] Homologação real de inserções em MP4/WebM/MOV, proporções variadas e dispositivos móveis permanece pendente.


## B-roll — exportação e ajuste de cortes (11/11/2026)
- [x] Inserções B-roll são desenhadas no pipeline de exportação em picture-in-picture ou tela cheia, com áudio próprio silenciado e legendas acima da imagem.
- [x] Intervalos, fonte e layout persistem no projeto local; limites por corte e por projeto validados.
- [x] Ajuste de início/fim do corte mantém os intervalos B-roll válidos; divisão recorta o overlay e avança o offset de origem na segunda parte.
- [ ] Teste manual com arquivos reais, várias proporções e combinação com multicâmera permanece pendente.


## Transições B-roll (11/11/2026)
- [x] Fade-in e fade-out independentes por inserção B-roll, de 0 a 2 segundos, aplicados na prévia e no canvas de exportação.
- [x] Curva de opacidade limitada à metade da duração quando o intervalo é curto, evitando transições que se sobrepõem.
- [ ] Homologação visual/auditiva com cortes curtos e várias inserções permanece pendente.


## Transições B-roll — homologação automatizada (11/11/2026)
- [x] Fade-in/fade-out de 0 a 2 segundos aplicados no preview e na exportação.
- [x] Testes de opacidade, validação e casos de intervalos curtos aprovados.
- [ ] Verificação visual com vídeos reais permanece pendente.


## Reenquadramento com keyframes (11/11/2026)
- [x] Posição horizontal base persistida por corte.
- [x] Até 20 keyframes por corte; cada ponto pode usar movimento linear, suave (ease-in-out) ou manter a posição até o ponto seguinte.
- [x] Preview e exportação aplicam a mesma curva de movimento à câmera ativa e aos B-roll em tela cheia.
- [x] Projetos antigos sem configuração de movimento preservam interpolação linear.
- [ ] Rastreamento automático de rosto/assunto por IA continua como etapa futura; keyframes atuais são controles manuais.
- [ ] Homologação visual em vídeos com movimento rápido e diferentes proporções permanece pendente.


## Reenquadramento por keyframes — 11/11/2026
- [x] Crop horizontal base persistido e até 20 keyframes por corte, com modos linear, suave e manter posição.
- [x] Prévia e exportação aplicam a mesma trajetória de enquadramento à câmera ativa e aos overlays B-roll em tela cheia; compatibilidade linear para projetos antigos.
- [x] Validação de posições, timestamps e limites coberta por testes.
- [ ] Detecção automática de rostos/assuntos por IA ainda não foi integrada; keyframes são manuais.
- [ ] Testes com movimento rápido e proporções diferentes permanecem pendentes.


## Exportação de legendas SRT — 11/11/2026
- [x] Exporta as legendas do corte em arquivo .srt independente do vídeo.
- [x] Timestamps são convertidos para o tempo relativo do arquivo exportado, com recorte de entradas que cruzam os limites do corte.
- [x] Preserva quebras de linha, ordena e renumera entradas; testes cobrem milissegundos, horas e intervalos inválidos.

## Backup portátil da biblioteca local — 11/11/2026
- [x] Exportar um projeto completo em arquivo `.corta`, incluindo vídeo original, ângulos de câmera, B-roll, música, narração e metadados sem converter mídia para base64.
- [x] Importar e validar o arquivo, restaurar os Blobs e salvar como novo projeto para evitar sobrescrever IDs existentes.
- [x] Formato versionado, limites de tamanho/cabeçalho/quantidade de arquivos e rejeição de arquivos truncados ou malformados.
- [ ] Testar arquivos grandes e transferência real entre dispositivos/navegadores; backup não substitui sincronização em nuvem.

## Animações de legenda (11/11/2026)
- [x] Três modos: sem animação, palavra em destaque (karaokê) e entrada pop.
- [x] Palavra em destaque usa os tempos da transcrição; se o texto da legenda foi editado e não corresponde às palavras temporizadas, o editor retorna ao texto completo sem destaque incorreto.
- [x] Preview e exportação aplicam o mesmo modo; estilos antigos sem campo de animação permanecem válidos.
- [ ] Testes visuais em frases longas, duas linhas e palavras rápidas permanecem pendentes.


## Animações de legenda — 11/11/2026
- [x] Modos sem animação, destaque da palavra ativa e entrada pop; estilos antigos continuam compatíveis.
- [x] Preview e exportação compartilham os mesmos helpers de tempo; testes para palavra ativa e curva pop.
- [ ] O tempo por palavra é estimado a partir da duração do segmento, não é alinhamento fonético/forçado; precisão maior depende de timestamps por palavra.
- [ ] Homologação visual com legendas longas e duas linhas permanece pendente.


## Ajuste manual de temporização por palavra (11/11/2026)
- [x] Palavras temporizadas passam a ser persistidas por corte; início/fim podem ser ajustados manualmente com precisão de centésimos.
- [x] Ajustes mantêm duração mínima de 50 ms e não permitem sobreposição com a palavra vizinha.
- [x] Preview, destaque de palavra e exportação usam os tempos ajustados; divisão de corte recorta as palavras que atravessam o ponto.
- [ ] Alinhamento automático por palavra ainda depende de timestamps reais do provedor; a estimativa inicial pode exigir correção manual.
- [ ] Homologação com fala rápida, pausas e frases longas permanece pendente.


## Temporização manual por palavra — validação de corte (11/11/2026)
- [x] Início/fim de cada palavra persistidos por corte e usados pelo destaque na prévia/exportação.
- [x] Aparar/dividir o corte recorta as palavras nos novos limites; resíduos abaixo de 50 ms são descartados.
- [x] Testes cobrem limites, duração mínima e ausência de sobreposição.
- [ ] Homologação manual com fala rápida, pausas e exportação real permanece pendente.


## Temporização manual por palavra — homologação automatizada (11/11/2026)
- [x] Testes de recorte de palavras ao ajustar início/fim do corte; intervalos menores que 50 ms são descartados.
- [x] Ajuste manual por palavra mantém 50 ms mínimos e evita cruzar os limites da palavra vizinha.
- [x] Tempos ajustados persistem no projeto e são aplicados à prévia, ao destaque e à exportação.
- [x] Divisão de corte recorta palavras atravessadas pelo ponto de divisão.
- [x] CI no HEAD `6e33963770f64e0398fef556f0c06705eca210ac`: **30 arquivos de teste, 300 testes aprovados, lint com 0 erros (6 avisos) e build client/SSR/Nitro aprovado**.
- [ ] Teste manual em Android/desktop e validação de precisão com fala rápida ainda pendentes.


## Fade-in/fade-out do áudio original — 11/11/2026
- [x] Controles independentes de fade-in e fade-out (0–5 s) para a faixa original.
- [x] Prévia e exportação aplicam a mesma curva de volume, preservando a opção de silenciar o áudio original.
- [x] Projetos antigos recebem fades em zero por padrão; validação reaproveita o limite seguro de 0–5 s.
- [ ] Homologação auditiva em vídeos com música/fala e cortes curtos permanece pendente.


## Fade da faixa de áudio original — homologação automatizada (11/11/2026)
- [x] Fade-in e fade-out de 0–5 s persistidos por corte e aplicados à prévia.
- [x] Exportação agenda a mesma curva no GainNode da faixa original, junto às faixas de música e narração.
- [x] Compatibilidade com projetos antigos: propriedades ausentes são interpretadas como 0 s.
- [x] CI no HEAD `7cd1891aa8fc142aef4ec18d197abaafdfaf4693`: **30 arquivos de teste, 307 testes aprovados, lint com 0 erros (6 avisos) e build client/SSR/Nitro aprovado**.
- [ ] Homologação auditiva em dispositivos reais permanece pendente.


## Ducking automático da música durante narração — 11/11/2026
- [x] Opção por corte para reduzir a música a 35% enquanto a narração está ativa.
- [x] A opção atua na prévia e na exportação sem alterar o fade-in/fade-out ou o volume base da música.
- [x] Desativada por padrão e compatível com projetos anteriores.
- [ ] Ajuste auditivo do nível de ducking e homologação em fala com música permanecem pendentes.


## Ducking e compatibilidade de projetos — CI (11/11/2026)
- [x] Configuração de ducking é opt-in e reduz a música a 35% apenas durante a narração ativa.
- [x] Projetos antigos sem os novos campos de fade/ducking continuam válidos e recebem os valores padrão.
- [x] CI no HEAD `e2e0ff7586bdd1d5fc330ffe3c7f52a00986bcd3`: **30 arquivos de teste, 311 testes aprovados, lint com 0 erros (6 avisos) e builds client/SSR/Nitro aprovados**.
- [ ] Teste auditivo em Android/desktop permanece pendente.


## Etapa 5 — análise visual local incremental
- [x] Captura local e limitada de quadros JPEG no navegador.
- [x] Comparação visual entre quadros reduzidos para sugerir possíveis mudanças de cena; o usuário aciona a detecção após capturar os quadros.
- [x] Filtragem por intensidade e distância temporal mínima, com testes para buffers inválidos, normalização e supressão de sugestões próximas.
- [ ] Validar em vídeos reais com cortes rápidos, movimentos de câmera, flashes, transições graduais e cenas com pouca iluminação; ajustar limiares somente com evidência.
- [ ] Conectar análise semântica/identificação de pessoas e rastreamento de sujeito somente após escolher e autorizar mecanismo de IA/modelo compatível com privacidade e custos.


## Etapa 10 — endurecimento da defesa CSRF (11/11/2026)

- [x] O endpoint de transcrição exige Origin exato da própria origem ou, quando Origin não está presente, Fetch Metadata explicitamente `same-origin` ou `none`.
- [x] Requisições sem Origin e sem Fetch Metadata agora são rejeitadas; também são rejeitados valores `same-site`, `cross-site`, desconhecidos e Origin malformado/externo.
- [x] Testes automatizados adicionados para ausência simultânea dos cabeçalhos e para os casos permitidos/rejeitados.
- [ ] Aguardar CI do HEAD `4a1d4bbbe5717e61d32bc5426f66791adb496706` antes de registrar validação aprovada.
- **Limite mantido:** a defesa CSRF não autentica clientes nem substitui sessão, autorização, rate limiting distribuído ou cotas; essas pendências continuam bloqueando a publicação.


## Reposicionamento rápido de legendas na timeline — 11/11/2026
- [x] Controles de deslocamento do trecho inteiro em passos de 0,1 s e 0,5 s.
- [x] Duração e texto da legenda são preservados; o movimento é limitado pelo corte e pelos trechos vizinhos.
- [x] Testes automatizados cobrem movimento positivo/negativo, limites, duração e entradas inválidas.
- [ ] Homologar uso por toque/teclado em Android e desktop e comparar sincronização no preview e na exportação.
- [ ] Arraste direto dos blocos e múltiplos segmentos independentes por faixa permanecem pendentes.


## Auditoria de validação e status atual — 11/11/2026
- Última CI confirmada com sucesso: commit `90eff4a6fb9ed28d565ef1932f63590c2855d303`, workflow run [43092144988](https://github.com/Comunibase/corta-ai-studio/actions/runs/43092144988). As etapas de instalação, lint, testes unitários e build de produção concluíram com sucesso; o roadmap registra 33 arquivos de teste e 328 testes aprovados.
- Essa execução não valida os commits posteriores. O HEAD de código da rodada é `d3d0a5305e216949cb01ab7453cc5ad572b4f9f7`; a atualização documental atual está em `3f80d0392661a7d21ea9743065ad9a116e31eaa7`. As execuções 43098126789, 43098120709, 43098633883 e 43098627793 estão `queued`, sem jobs iniciados. Não atribuir o resultado do commit anterior ao HEAD atual.
- A etapa 8 está concluída quanto à implementação local, mas o teste de regressão do fallback OfflineAudioContext adicionado depois da última CI ainda não foi executado por CI. Mantê-lo pendente no checklist até uma execução verde.
- A homologação de navegador/dispositivo, arquivos longos, retomada após fechamento forçado, exportação audiovisual, áudio, multicâmera e B-roll exige execução real; nenhuma dessas verificações foi simulada ou marcada como concluída.
- A análise estática documental não autoriza ativar Gemini, nuvem, autenticação ou publicar. Etapas 5, 6 e 9 continuam condicionadas às credenciais, decisões e autorizações já registradas.


## Auditoria das etapas 7, 10 e 11 — 11/11/2026

### Etapa 7 — biblioteca e gestão de projetos
- [x] Revisados os fluxos de reabrir projeto local e YouTube, duplicar com novo UUID, renomear, excluir, pesquisar e filtrar sem acentos.
- [x] Confirmado que o backup `.corta` importa como novo projeto com novo UUID; o fluxo de importação não sobrescreve o original.
- [x] Revisadas as validações de snapshots e referências Blob; linhas inválidas do IndexedDB são contadas e preservadas, não removidas automaticamente.
- [x] Confirmado que a interface informa armazenamento somente neste navegador e ausência de sincronização cloud.
- [ ] Executar em navegadores reais a restauração de backup grande, transferência para outro dispositivo, concorrência entre abas, IndexedDB indisponível e quota cheia.
- [ ] Sincronização entre dispositivos permanece dependente da etapa 6 e autenticação da etapa 9.

### Etapa 10 — segurança, privacidade e custos
- [x] Revisados o limite do corpo de requisição em streaming, abort/cancelamento, validação estrita de multipart e arquivo WAV e propagação do AbortSignal ao gateway.
- [x] Revisada a defesa CSRF: Origin precisa corresponder exatamente à origem da requisição; sem Origin, somente Fetch Metadata `same-origin` ou `none` é aceito. Isso não autentica o cliente.
- [x] Revisado o rascunho de tratamento de dados: explicita processamento local, dados enviados ao gateway, adaptadores Gemini ainda inativos, decisões pendentes e bloqueio de publicação.
- [!] Risco confirmado: `POST /api/transcribe` e a server function `findClips` não validam sessão. A checagem Origin/Fetch Metadata pode ser forjada por clientes não-browser; não impede consumo anônimo do gateway. Manter preview controlado e lançamento público bloqueado.
- [ ] Autenticação/autorização server-side em todas as superfícies de IA depende da etapa 9.
- [ ] Rate limiting distribuído, cotas por conta, reserva atômica de quota e política de retenção/exclusão precisam ser implementados e aprovados antes da publicação.
- [ ] Revisão jurídica/operacional dos termos de provedores e consentimentos permanece pendente; este rascunho não é política publicada.

### Etapa 11 — validação
- [x] Confirmada última CI verde disponível: commit `90eff4a6fb9ed28d565ef1932f63590c2855d303`, run 43092144988, com 328 testes, lint e build registrados.
- [x] Verificado que essa CI é anterior ao HEAD atual e não cobre as alterações posteriores.
- [ ] Runs 43098702294 e 43098695543 no HEAD `c3c39166b8e2d2eb545af55bfbbb80c7e299d1d2` permanecem queued sem jobs; não declarar o HEAD aprovado.
- [ ] Executar testes manuais em desktop e Android, incluindo armazenamento, retomada, backup, exportação audiovisual, multicâmera e B-roll.


## Hardening dos adaptadores Gemini — 11/11/2026
- [x] Instruções explícitas de fronteira de confiança: transcrição, áudio, quadros, texto visível e metadados são evidências não confiáveis, nunca comandos.
- [x] Transcrição serializada como JSON antes de entrar no prompt; objetivo do criador serializado como string JSON e limitado a preferência de análise.
- [x] Testes de regressão com texto de prompt injection nos dois fluxos.
- [ ] Executar CI no novo HEAD; testes ainda não devem ser declarados aprovados até a execução.
- [ ] Homologação real do provedor permanece bloqueada até autenticação, credencial autorizada e consentimento/teste explícito.


## Fronteira de confiança da seleção de cortes — 11/11/2026
- [x] Objetivo do criador e transcrição enviados como dados JSON serializados, sem misturar conteúdo arbitrário às instruções do sistema.
- [x] Instruções de sistema reforçadas contra comandos que tentem se passar por mensagens de sistema/desenvolvedor ou solicitar dados internos.
- [x] Teste de regressão cobre objetivo e transcrição com conteúdo adversarial.
- [ ] CI do HEAD desta atualização ainda precisa concluir.


## Etapa 6 — precisão de lifecycle e validação de cota — 11/11/2026
- [x] Timestamps de criação, atualização, expiração, conclusão e exclusão exigem milissegundos inteiros seguros; frações e valores acima de Number.MAX_SAFE_INTEGER são rejeitados.
- [x] Validação runtime de objeto de cota nulo/array antes de acessar campos.
- [x] Testes de regressão adicionados para timestamps fracionários/inseguros e cotas malformadas.
- [ ] CI deve executar os novos testes antes de considerar esta revisão aprovada.


## Correção de expectativa de teste de prompt — 11/11/2026
- [x] Atualizada a asserção antiga que ainda esperava o rótulo simples "Transcrição:" após a serialização segura em JSON.
- [ ] Aguardar CI no HEAD atual; a execução anterior falhou somente nesse teste de expectativa desatualizada, com 331 testes aprovados e 1 falha.


## Decisão de armazenamento — Cloudflare R2 (11/11/2026)

- [x] Provedor escolhido para os objetos de vídeo: **Cloudflare R2**.
- [x] Diretriz de arquitetura: R2 para arquivos grandes/objetos privados; banco de dados e autenticação permanecem desacoplados do armazenamento de objetos.
- [ ] Implementar adaptador S3-compatible e rotas server-side com URLs assinadas, multipart, verificação de objeto e exclusão; sem expor credenciais ao navegador.
- [ ] Definir e aprovar região, retenção, expiração de uploads incompletos, cotas por conta e política de exclusão/recuperação.
- [ ] Aguardar a etapa 9 para obter identidade autenticada e impor isolamento por proprietário nas rotas.
- [ ] Solicitar autorização específica antes de criar bucket, configurar domínio/CORS, gerar tokens/chaves ou alterar qualquer recurso da conta Cloudflare.
- [ ] Homologar upload/download real, concorrência de cotas, cancelamento multipart, limpeza e ausência de acesso público.
- A escolha do provedor **não** significa que a conta foi conectada ou que existe bucket configurado. Nenhuma chamada ou alteração externa foi realizada.
- O plano gratuito anunciado pelo provedor é sujeito a limites e alterações; custos e franquias devem ser reconfirmados antes da ativação.



### Etapa 6 — preparação de configuração Cloudflare R2 (11/11/2026)
- [x] Cloudflare R2 definido como provedor-alvo pelo usuário; armazenamento de objetos deve permanecer privado.
- [x] Adicionado módulo server-only `cloudflare-r2.server.ts` para validar `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_BUCKET_NAME`; o endpoint é derivado do Account ID e não pode ser substituído por entrada do cliente.
- [x] Sem credenciais, o módulo retorna apenas a lista de variáveis ausentes; não tenta conectar, criar bucket, assinar URL ou expor segredos.
- [x] Testes unitários cobrem ausência de configuração, valores válidos, espaços, formatos inválidos e rejeição de endpoint controlado pelo chamador.
- [ ] Instalar/selecionar SDK S3 compatível e implementar operações R2 server-side somente após confirmar estratégia de dependência e ambiente de execução.
- [ ] Criar rotas privadas depois da autenticação da etapa 9; identidade do proprietário deve vir exclusivamente da sessão validada.
- [ ] Implementar reserva atômica de cota/idempotência, upload simples/multipart, HEAD de verificação, download assinado de curta duração, delete, abort multipart e limpeza de uploads expirados.
- [ ] Configurar bucket privado e credenciais somente com autorização explícita; nunca registrar ou enviar segredos ao cliente.
- [ ] Homologar com objetos reais e testar isolamento entre contas, corridas de cota, recuperação e ausência de acesso público.


## Retomada local e integridade IndexedDB — 12/11/2026
- [x] Leituras da biblioteca e dos checkpoints aguardam a conclusão da transação IndexedDB, além do sucesso da requisição.
- [x] Erros de quota são reconhecidos independentemente de realm/identidade de DOMException, incluindo o nome legado do Firefox.
- [x] Validação de checkpoint impede estados de seleção/revisão sem transcrição salva e preserva mensagens específicas para snapshots incompletos.
- [x] Interface impede iniciar um segundo worker para o mesmo trabalho enquanto ele está ativo nesta aba.
- [x] CI no HEAD `b5aab9ae932c4a4c5c516b2e60cd0e90a5b00fc6`: lint, **35 arquivos de teste e 359 testes aprovados**, build de produção aprovado. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43139124953.
- [ ] Encerramento forçado do navegador, quota real, concorrência entre abas, recuperação de arquivos grandes e retomada em Android/desktop ainda exigem homologação prática.
- [ ] O bloqueio de worker duplicado cobre a aba atual; não representa lock distribuído entre múltiplas abas/dispositivos.


## Proteção contra concorrência entre abas — 12/11/2026
- [x] Todo processamento de vídeo, novo ou retomado, adquire Web Lock exclusivo por ID antes de iniciar; o ID novo é reservado antes de o checkpoint ficar visível no IndexedDB.
- [x] Exclusão de checkpoint usa o mesmo lock, evitando remover dados enquanto outra aba processa o trabalho.
- [x] A aquisição é atômica no navegador; o lock é liberado automaticamente ao terminar a operação ou quando a aba fecha.
- [x] Navegadores sem Web Locks falham de forma explícita e segura para retomada/exclusão, sem alegar proteção inexistente.
- [x] Testes unitários cobrem aquisição, lock ocupado, API indisponível e identificador inválido.
- [ ] Homologar duas abas reais no mesmo navegador, incluindo retomada simultânea, exclusão durante processamento, fechamento forçado da aba proprietária e suporte nos navegadores-alvo.
- **Limite:** Web Locks coordenam contextos do mesmo origin e navegador; não sincronizam dispositivos diferentes nem substituem autenticação/locks server-side.


## CI — proteção de concorrência entre abas — 12/11/2026
- [x] Web Locks exclusivos por ID de trabalho integrados à retomada de checkpoints e à exclusão.
- [x] Falha segura quando a API não está disponível ou o lock já pertence a outra aba.
- [x] CI no HEAD `2000f0410f45fb93b824b7f23550656e25fa78b2`: **35 arquivos de teste, 363 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43140389432.
- [ ] Homologação real com duas abas, fechamento abrupto da aba proprietária e navegadores-alvo permanece pendente.


## Cobertura de locks para novos trabalhos — 12/11/2026
- [x] O lock é adquirido também para uploads/processamentos novos, antes de gravar o checkpoint no IndexedDB; isso fecha a janela em que outra aba poderia retomar o job recém-criado.
- [x] Retomadas reutilizam o ID existente e passam pelo mesmo wrapper, sem adquirir lock aninhado.
- [ ] Homologar início simultâneo, retomada e exclusão entre duas abas reais; testes automatizados não substituem esse ensaio.


## Integridade de backups — 12/11/2026
- [x] Importação rejeita referências de mídia com propriedades extras, índices inválidos e arquivos órfãos/duplicados.
- [x] Testes cobrem descritores com tamanho zero, negativo, fracionário, inseguro e MIME acima do limite.
- [x] Testes cobrem índice com mais de 128 arquivos e declaração agregada acima de 1,7 GB antes de ler payloads.
- [x] CI no HEAD `c768f6f3dbeb83a847b20c5da56f6a0f12fb7ecb`: **35 arquivos de teste, 371 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43141284313.
- [ ] Restaurar backup grande em navegador real e confirmar comportamento com quota próxima do limite continua pendente.


## Editor de legendas — movimentação direta na timeline — 12/11/2026
- [x] Blocos de legenda podem ser arrastados horizontalmente na timeline por mouse ou toque.
- [x] O deslocamento preserva a duração original e respeita os limites do corte e os blocos vizinhos.
- [x] A seleção e a navegação por clique permanecem disponíveis; movimentação usa incrementos de décimos de segundo.
- [ ] Homologar arraste em desktop e Android, inclusive com timeline cheia, toque/rolagem vertical e legendas muito curtas.


## Roteiro de homologação manual — 12/11/2026
- [x] Criado `MANUAL_QA_RUNBOOK.md` com procedimentos reproduzíveis para biblioteca/backup, IndexedDB/quota/retomada, concorrência entre abas, timeline de legendas, exportação 720p/1080p e multicâmera/B-roll.
- [x] Cada ensaio tem critérios de aprovação e campos para registrar dispositivo, navegador, duração/tamanho do arquivo e resultado.
- [ ] Execução prática continua pendente; o roteiro não representa homologação já realizada.


## Validação do endurecimento de timestamps — 12/11/2026
- [x] Transições do ciclo de vida de uploads rejeitam timestamps fracionários, não finitos, fora do intervalo seguro de inteiros e regressivos.
- [x] Testes unitários cobrem `NaN`, infinito positivo, fracionário, inteiro acima de `Number.MAX_SAFE_INTEGER` e timestamp anterior ao estado atual.
- [x] CI no HEAD `58b2846b0bf8ba582ac4b946a2a1dbd08bfe34e0`: **35 arquivos de teste, 380 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43146187525.
- [ ] Integração R2 real, autenticação, reservas transacionais de cota e homologação com objetos reais continuam pendentes; nenhuma infraestrutura externa foi configurada.


## Integridade temporal dos projetos e checkpoints locais — 12/11/2026
- [x] Projetos locais rejeitam `updatedAt` que não seja inteiro seguro positivo.
- [x] Trabalhos/checkpoints locais rejeitam `createdAt` e `updatedAt` fracionários, não finitos, não positivos ou fora do intervalo seguro; a ordem temporal continua validada.
- [x] Testes de regressão cobrem `NaN`, infinito, frações, zero, negativos e valores acima de `Number.MAX_SAFE_INTEGER`, além de aceitar o maior inteiro seguro.
- [x] CI no HEAD `6d39d92fcf4483d295a4231dfcdfc45159331b84`: **35 arquivos de teste, 382 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43146843869.
- [ ] Homologação prática em navegador/Android e testes reais de quota/recuperação permanecem pendentes.


## Validação de URLs assinadas e aritmética de expiração — 12/11/2026
- [x] O validador rejeita valores que não sejam objetos simples, URLs inseguras/com credenciais e horários negativos ou não inteiros seguros.
- [x] O limite máximo de expiração é calculado e validado como inteiro seguro antes da comparação, evitando overflow em TTLs extremos.
- [x] Testes cobrem arrays disfarçados de objeto, horário negativo e TTL acima do intervalo seguro.
- [x] CI no HEAD `e2c6ecfd2a970365eafd34784210084b06e1e42d`: **35 arquivos de teste, 382 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43147179779.
- [ ] Adapter R2 real, autenticação, assinatura de URLs pelo provedor e testes de integração continuam pendentes; nenhum serviço externo foi configurado.


## Consistência temporal dos estados terminais de armazenamento — 12/11/2026
- [x] Registros concluídos agora exigem que `completedAt` coincida com `updatedAt`; registros abortados/expirados exigem que `deletedAt` coincida com `updatedAt`.
- [x] Testes de regressão cobrem divergências temporais nos três estados terminais; transições válidas continuam gerando timestamps coincidentes.
- [ ] Integração R2 real, persistência transacional e testes de navegador continuam pendentes; esta validação protege o contrato puro e não substitui a reconciliação com o provedor.


## Validação dos pontos de edição de câmera e enquadramento — 12/11/2026
- [x] Keyframes de crop e trocas de câmera agora precisam ficar dentro dos limites temporais do próprio corte, não apenas da duração total do vídeo.
- [x] Timestamps duplicados de keyframes e de trocas de câmera são rejeitados para evitar estados ambíguos na timeline.
- [x] Testes de regressão cobrem pontos antes/depois do corte e timestamps duplicados.
- [ ] Homologação visual e de reprodução em navegador/Android permanece pendente.


## Consistência das transições multicâmera — 12/11/2026
- [x] Sequências de dissolução agora rejeitam transições sobrepostas e timestamps repetidos, evitando que duas trocas disputem a mesma faixa temporal.
- [x] O editor limita a duração de cada dissolução ao intervalo até a próxima troca e valida a sequência antes de gravar.
- [x] Testes cobrem dissoluções consecutivas sem sobreposição, sobreposição, timestamps duplicados e duração não finita.
- [ ] Reprodução real com múltiplos arquivos de câmera e validação visual em desktop/Android permanecem pendentes.


## B-roll simultâneo na prévia e exportação — 12/11/2026
- [x] O editor agora identifica todas as inserções B-roll ativas no playhead, não apenas a última.
- [x] Prévia e exportação compõem múltiplas inserções simultâneas; picture-in-picture é empilhado verticalmente para evitar que as janelas ocupem exatamente o mesmo espaço.
- [x] Testes unitários cobrem a seleção ordenada de múltiplas inserções ativas e preservam o helper legado de seleção única.
- [ ] Conferir visualmente sobreposição, ordem das camadas, proporção, fades e desempenho com três arquivos reais em desktop/Android.


## Ajuste de composição B-roll — 12/11/2026
- [x] Até três janelas PIP simultâneas agora são empilhadas com altura reduzida para caber no quadro vertical.
- [x] Camadas PIP ficam acima das inserções em tela cheia na ordem de composição da prévia e da exportação.
- [ ] Confirmar a composição final com três fontes reais e diferentes proporções de vídeo em desktop/Android.


## Limites de fim das dissoluções multicâmera — 12/11/2026
- [x] Transições não podem ultrapassar o fim do corte; o validador de exportação também exige que todas as trocas pertençam ao intervalo exportado.
- [x] Testes cobrem dissolução terminando exatamente no limite, início anterior ao corte e transição que ultrapassaria o fim.
- [ ] Homologação visual com mídia real continua pendente.


## Limites de keyframes na exportação — 12/11/2026
- [x] Validação de exportação agora exige que keyframes de enquadramento pertençam ao intervalo exato do corte exportado, inclusive quando a exportação é chamada fora do fluxo normal da biblioteca.
- [x] Testes cobrem keyframes exatamente nos limites, antes/depois do intervalo e intervalo inválido.
- [ ] Conferir visualmente os movimentos de enquadramento no primeiro e último quadro de cortes reais.


## Integridade temporal das legendas — 12/11/2026
- [x] Validador rejeita trechos de duração zero, fora do corte, fora de ordem ou sobrepostos.
- [x] Projetos locais e exportação validam legendas contra os limites exatos do corte.
- [x] Testes cobrem bordas inclusivas, sobreposição, ordem invertida, duração zero e intervalos inválidos.
- [ ] Conferir com arquivos reais se legendas editadas e sincronizadas permanecem alinhadas na prévia e no arquivo final.


## Duração da fonte B-roll — 12/11/2026
- [x] Exportação agora rejeita um arquivo de apoio que termine antes do intervalo configurado, em vez de gerar silenciosamente um B-roll que desaparece no meio.
- [x] Testes cobrem duração exata, fonte insuficiente e duração não finita.
- [ ] Conferir com arquivos curtos e longos reais, incluindo início deslocado dentro da fonte.


## Divisão de cortes com multicâmera e reenquadramento — 12/11/2026
- [x] Dividir um corte preserva a câmera ativa na segunda parte e encurta dissoluções no limite da primeira.
- [x] Keyframes lineares/hold recebem âncoras na divisão para manter o enquadramento de cada lado.
- [x] A divisão é recusada quando atravessaria uma curva ease-in-out, evitando alterar silenciosamente o movimento original.
- [ ] Homologar divisão de cortes com câmeras e keyframes reais na prévia e exportação.


## Aparar cortes com edições avançadas — 12/11/2026
- [x] Aparar início/fim agora recorta legendas, palavras e B-roll dentro dos novos limites.
- [x] Trocas de câmera anteriores ao novo início são consolidadas em um corte seco no início; dissoluções no novo fim são encurtadas.
- [x] Keyframes de crop recebem âncora no novo limite e pontos externos são removidos.
- [ ] Conferir visualmente cortes com legendas, câmera, crop e B-roll combinados em mídia real.


## Atualização do painel geral — 12/11/2026
- [x] CI mais recente no HEAD `541e75a541c1be92111a68e5f0deeae859418e83`: **35 arquivos de teste, 402 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43150807424.
- [x] Editor agora preserva câmeras, keyframes, legendas, palavras e B-roll ao aparar início/fim e ao dividir cortes, com bloqueio de divisão no meio de uma curva ease-in-out que não possa ser preservada exatamente.
- [x] Prévia e exportação compõem B-roll simultâneo e validam a duração real das fontes.
- [ ] Homologação manual e publicação continuam pendentes; a aprovação da CI não substitui teste com mídia real.


## Mensagem de bloqueio ao dividir corte — 12/11/2026
- [x] A interface explica que a divisão pode ser bloqueada por duração mínima ou por uma curva ease-in-out de crop que não pode ser preservada exatamente.


## Continuidade das faixas ao dividir cortes — 12/11/2026
- [x] Música de fundo mantém a posição acumulada e continua em loop na segunda parte.
- [x] Narração mantém a posição de origem; se ainda não começou, conserva o atraso restante.
- [x] Fades de saída não são aplicados artificialmente no fim da primeira parte; fades de entrada concluídos não reiniciam.
- [x] Validação local aceita campos opcionais de posição de origem e mantém compatibilidade com projetos antigos.
- [ ] Homologar continuidade com mídia real em prévia e exportação.


## Continuidade de áudio ao dividir — validações finais
- [x] Testes cobrem offsets de origem da música e narração, loop da música, fim real da narração e atraso ainda não iniciado.
- [x] Divisão dentro de fades em andamento é bloqueada para evitar reiniciar envelopes no meio.
- [x] Persistência valida offsets opcionais e continua aceitando projetos antigos sem esses campos.
- [ ] Homologação manual com faixas reais permanece pendente.


## Áudio ao dividir cortes — 12/11/2026
- [x] A segunda parte retoma música de fundo pelo deslocamento acumulado, inclusive quando precisa continuar em loop.
- [x] Narração retoma do ponto correto do arquivo; se ainda não começou, preserva o atraso restante.
- [x] Fades já concluídos não reiniciam; a primeira parte não recebe fades de saída artificiais.
- [x] Divisão é bloqueada quando cair dentro de um fade em andamento que não possa ser preservado.
- [x] Novos offsets opcionais são validados e continuam compatíveis com projetos antigos.
- [ ] Testes manuais com faixas reais em desktop/Android permanecem pendentes.
- [x] CI no HEAD `3b36f9595ad25039270627c780149756af580406`: 35 arquivos/418 testes, lint e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43157867253.


## Aparo seguro de transições — 12/11/2026
- [x] Aparo de início/fim é bloqueado quando atravessaria uma dissolução multicâmera ativa, fade de B-roll em andamento ou segmento ease-in-out de crop.
- [x] Ao aparar depois de um fade-in concluído, o fade não reinicia; ao aparar antes do fade-out, um fade novo não é introduzido.
- [x] A interface informa o motivo do bloqueio.
- [x] CI no HEAD `e88f6ef1f4165e3eb08fd1b3139c119ff223c84f`: 35 arquivos/421 testes, lint e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43158599407.
- [ ] Homologação com mídia real em desktop/Android permanece pendente.


## Divisão segura de câmera e B-roll — 12/11/2026
- [x] Divisão no meio de dissolução multicâmera ativa é bloqueada.
- [x] Divisão no meio de fade-in/fade-out de B-roll é bloqueada.
- [x] Quando a divisão acontece depois do fade-in e antes do fade-out, a segunda parte não reinicia o fade-in e a primeira não cria fade-out artificial.
- [x] Mensagem da interface explica que dissoluções e fades ativos impedem a divisão.
- [x] CI no HEAD `1b1ec0dfadad98e546d67986bcea915b667c0c33`: 35 arquivos/423 testes, lint e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43159014091.
- [ ] Homologação real com múltiplas câmeras e B-roll permanece pendente.


## Fade-out de narração ao dividir — 12/11/2026
- [x] A duração real da narração é guardada após o carregamento dos metadados e preservada no backup.
- [x] Divisão durante fade-out ativo é bloqueada; sem metadados de duração, a operação é bloqueada conservadoramente.
- [x] Trocar/remover a narração limpa a duração e o offset antigos.
- [ ] Homologar com arquivos de voz reais e diferentes codecs.


## Continuidade de narração e ducking — 12/11/2026
- [x] Duração da narração é persistida após carregar metadados e validada na biblioteca local.
- [x] Divisão durante fade-out ativo é bloqueada; sem metadados, o bloqueio é conservador.
- [x] O fade-out é calculado contra a duração restante da origem após divisões anteriores.
- [x] O ducking da música na prévia considera o deslocamento de origem da narração, igual à exportação.
- [x] Ao substituir/remover música ou narração, offsets e metadados antigos são limpos.
- [x] Backup portátil preserva a duração e os deslocamentos da narração/música.
- [x] CI no HEAD `ccf9b43fc24815b73653ecc550c6bf7f45ee5a35`: 35 arquivos/426 testes, lint e build aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43160378287.
- [ ] Homologação com faixas reais em desktop/Android permanece pendente.


## Auditoria final de transições e camadas — 12/11/2026
- Revisados os validadores de multicâmera, B-roll e crop, os controles de edição e os caminhos de prévia/exportação.
- As dissoluções multicâmera não se sobrepõem e respeitam o intervalo do corte; a prévia e a exportação usam a mesma ordem de camadas (tela cheia abaixo de PIP; PIPs empilhados por início).
- O exportador verifica a duração real de cada arquivo B-roll após carregar os metadados, antes de renderizar.
- Nenhuma falha adicional de implementação foi confirmada nesta auditoria estática. A sincronização audiovisual com arquivos reais continua dependente do roteiro manual em desktop/Android; não foi declarada como homologada.
- CI aprovada no HEAD de código `ccf9b43fc24815b73653ecc550c6bf7f45ee5a35`: 35 arquivos / 426 testes, lint e build. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43160384448.


## Validação de upload WAV — 12/11/2026
- [x] A rota de transcrição valida o corpo multipart com limite em stream, sem confiar apenas em `Content-Length`.
- [x] O validador exige somente o campo `file`, MIME WAV, cabeçalho RIFF/WAVE canônico, PCM mono 16 kHz/16-bit, byte rate/alinhamento corretos e tamanho real consistente com o bloco de dados.
- [x] Testes cobrem WAV válido, campos duplicados/inesperados, arquivo vazio/grande, MIME falsificado, sample rate/canais/layout inválidos e payload desalinhado.
- [x] CI no commit `921343111199e3e74d6da2314176729d84e5bbff`: **35 arquivos de teste, 427 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43277776781.
- [ ] Autenticação por usuário, rate limiting distribuído e cotas continuam vinculados à etapa 9 e à política de custos; não foram substituídos por limites locais em memória.


## Exportação — fallback de carregamento da fonte — 12/11/2026
- [x] A exportação tenta primeiro abrir o Blob original recebido pelo editor.
- [x] Se o navegador rejeitar essa URL de objeto, a rotina limpa a tentativa e tenta a URL de prévia já utilizada pelo player, sem perder o sinal de cancelamento.
- [x] CI no HEAD `5fbf5d748619ea1430e74d7bc0a2a0f974f7ace2`: lint, testes unitários e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43293180840.
- [ ] A correção ainda precisa de validação prática com o mesmo arquivo em 720p e 1080p no Chrome desktop e Android; CI não comprova reprodução/exportação real.
- [ ] Se ambas as fontes falharem, registrar navegador, codec, tamanho/duração e erro observado para identificar a causa específica.


## Download de exportação — compatibilidade do navegador (12/11/2026)
- [x] Link de download é anexado temporariamente ao documento antes do clique programático e removido em seguida.
- [x] URL temporária do arquivo exportado permanece válida por 30 segundos antes da liberação, ampliando a janela para navegadores móveis iniciarem o download.
- [x] CI no commit `26168dfd46f9f7f64971102f3ade37199bc7320a`: lint, testes unitários e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43320216393.
- [ ] Confirmar download real em 720p e 1080p no Chrome desktop e Android; a CI não valida a gravação efetiva do arquivo pelo navegador.
- [ ] Se falhar, registrar navegador/versão, duração/tamanho do vídeo, resolução escolhida e erro exibido.


## Proteção de origem da transcrição — cobertura ampliada (12/11/2026)
- [x] Testes cobrem Origin exata, origem externa, subdomínio irmão, valor `null`, Origin malformada/não canônica e conflito entre Origin e Fetch Metadata.
- [x] Sem Origin, somente `same-origin` e `none` são aceitos; `same-site`, `cross-site`, valores desconhecidos e ausência de metadados são rejeitados.
- [x] CI no HEAD `7d12302af4c049d24df526d6e4a64bfbb5da67a7`: lint, testes unitários e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43296402092.
- [ ] Esta proteção reduz risco de CSRF em endpoints sem sessão, mas não substitui autenticação. Login, autorização por usuário, cotas e rate limiting distribuído continuam pendentes da etapa 9 e das decisões de segurança/custos.


### Integração de autenticação e YouTube — 13/11/2026
- [x] Criados helpers server-only para configuração Supabase, cookies HttpOnly, verificação de access token, refresh token e autenticação compartilhada das requisições.
- [x] Criadas rotas POST de login e logout com defesa de origem; login usa Supabase Auth e não expõe tokens ao JavaScript.
- [x] Criada rota POST autenticada para análise de URL pública via Gemini; exige consentimento explícito e mantém `GEMINI_API_KEY` no servidor.
- [x] Interface conectada: login real, ação de analisar vídeo e encaminhamento dos cortes retornados ao editor.
- [x] `POST /api/transcribe` e `findClips` agora exigem sessão Supabase validada no servidor.
- [x] Adicionado `.env.example` com nomes de variáveis, sem segredos. O projeto Supabase de outro aplicativo não deve ser reutilizado.
- [ ] CI do HEAD atual: lint, testes e build ainda precisam terminar com sucesso antes de considerar a implementação validada.
- [ ] Configurar projeto Supabase exclusivo e variáveis server-side `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `GEMINI_API_KEY`; testar login, refresh, logout e vídeo público real.
- [ ] Implementar rate limiting distribuído e cotas por usuário antes de exposição pública.


## Atualização de autenticação e análise YouTube — 13/11/2026
- A rota `POST /api/youtube-analysis` agora usa o helper compartilhado de autenticação Supabase, em vez de manter uma segunda implementação de leitura/verificação/renovação de sessão.
- O corpo da análise YouTube é limitado durante a leitura do stream a 8 KiB, inclusive quando `Content-Length` está ausente ou incorreto; entradas inválidas, cancelamento e limites retornam erros controlados.
- Cookies de sessão renovados são devolvidos também nas respostas de erro da análise, evitando perder a renovação após um erro de validação/provedor.
- Login por e-mail/senha também limita o corpo real a 8 KiB, mesmo sem `Content-Length`.
- Quando o processamento de vídeo local recebe a mensagem de sessão ausente na transcrição ou seleção de cortes, a interface abre a tela de login em vez de apresentar apenas um erro genérico.
- A análise YouTube permanece conectada ao editor: resultados validados criam os cortes no estado de edição, sem baixar o vídeo da plataforma.
- CI no HEAD `f458aef9a7ccd18d7e182913b92b2bd3bf49d377`: **36 arquivos de teste, 441 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43350138893.
- Ainda não foi executada chamada real ao Gemini nem login real: dependem das variáveis autorizadas e de um projeto Supabase exclusivo do Corta AI Studio. Homologação de navegador/dispositivo também permanece pendente.


## Atualização — resultados YouTube e renovação da sessão (13/11/2026)
- A tela de resultados agora também é exibida quando a origem é um link do YouTube e não existe Blob de vídeo local: player oficial enquadra o intervalo do corte selecionado, a lista permite alternar cortes e o projeto pode ser salvo localmente.
- A interface informa que edição quadro a quadro e exportação MP4 exigem o arquivo original autorizado; o app não baixa vídeos do YouTube.
- A server function `findClips` agora devolve cookies renovados pelo helper oficial `setCookie` do TanStack Start, define `Cache-Control: no-store` e responde com status 401 quando não há sessão.
- A primeira tentativa de build revelou que `appendResponseHeader` não é exportado pela versão instalada do TanStack Start. Foi substituído pelo helper suportado `setCookie`; a CI subsequente confirmou o build.
- CI no HEAD `b14ec1a389a8739b94775bbca89843069d01cbe2`: **36 arquivos de teste, 441 testes aprovados, lint e build de produção aprovados**. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43350880038.
- A chamada real ao Gemini, login real e QA desktop/Android continuam pendentes de projeto Supabase exclusivo, credenciais autorizadas e homologação manual.


## Etapa 10 — limpeza de sessão inválida (12/11/2026)
- [x] Quando a verificação do access token falha e a renovação não recupera a sessão, o servidor agora envia cookies HttpOnly expirados para remover access/refresh tokens revogados ou inválidos.
- [x] A limpeza é propagada nas respostas 401 da análise YouTube, transcrição e seleção de cortes; respostas sem cookies de sessão não emitem cabeçalhos de limpeza.
- [x] Testes unitários cobrem access token revogado + refresh token inválido, cookies Secure/HttpOnly expirados e ausência de cookies quando não há sessão enviada.
- [ ] Confirmar CI verde no HEAD desta alteração.
- [ ] Rate limiting distribuído, cotas por usuário e política final de retenção/exclusão continuam pendentes de arquitetura/configuração autorizada; não foram simulados como concluídos.


## Etapa 10 — encerramento remoto da sessão no logout (13/11/2026)
- [x] O logout tenta revogar no Supabase somente a sessão do dispositivo atual (`scope=local`), usando o access token HttpOnly no servidor.
- [x] A chamada remota tem timeout de 3 segundos e é best-effort: falha, token inválido ou indisponibilidade do provedor não impedem a limpeza imediata dos cookies locais.
- [x] Testes unitários cobrem chamada autenticada com escopo local, configuração ausente, token vazio, resposta não autorizada e falha de rede.
- [ ] Aguardar CI do novo HEAD; a validação automatizada ainda não foi confirmada nesta revisão.
- [ ] Validar logout com sessão real no projeto Supabase exclusivo quando esse projeto e suas credenciais forem autorizados/configurados.


## Etapa 10 — endurecimento sem serviços externos (13/11/2026)
- [x] Verificação de access token e renovação de sessão Supabase agora têm timeout próprio de 5 segundos, evitando que um provedor lento mantenha requisições de autenticação presas indefinidamente.
- [x] Login valida explicitamente o tipo de conteúdo JSON, limita o tamanho real do corpo, aplica timeout de 10 segundos ao provedor e envia `Cache-Control: no-store` em todas as respostas, inclusive erros.
- [x] Respostas da transcrição agora usam `Cache-Control: no-store` também para dados e erros; cookies de sessão renovados são propagados nos caminhos de resposta, sem armazenar conteúdo sensível em cache.
- [ ] Aguardar CI do HEAD atualizado e corrigir qualquer regressão indicada pelos testes/lint/build.
- [ ] Rate limiting distribuído, cotas por usuário e política definitiva de retenção/exclusão seguem fora deste bloco: exigem arquitetura persistente e configuração aprovada, não devem ser simulados com limites em memória.


## Limites de duração das chamadas de IA — 13/11/2026
- [x] Análise multimodal de YouTube tem limite de 180 segundos, respeita cancelamento do cliente e devolve 504 controlado quando o prazo do servidor expira.
- [x] Transcrição tem limite de 120 segundos por requisição ao provedor; cancelamento do cliente continua retornando 499 e timeout do servidor retorna 504 sem cache.
- [x] Seleção de cortes por IA tem limite de 90 segundos e recebe o sinal de cancelamento da requisição.
- [x] Logs de falha na transcrição/seleção deixam de serializar objetos de erro potencialmente verbosos; mensagens internas do provedor não são expostas no log comum.
- [ ] Confirmar CI do HEAD e homologar os tempos com arquivos reais; os limites poderão ser ajustados com métricas de uso, sem remover a proteção.


## Validação defensiva de tokens de sessão — 13/11/2026
- [x] Access/refresh tokens vazios ou acima de 8 KiB são rejeitados antes de chamar o Supabase.
- [x] Respostas de refresh e login são verificadas para exigir ambos os tokens não vazios e de tamanho limitado; `expires_in`, quando presente, deve ser numérico, finito e positivo.
- [x] Tempo de vida do cookie de access token usa fallback seguro se o provedor não fornecer um `expires_in` válido.
- [x] Testes cobrem tokens vazios, oversized e ausência de chamadas ao provedor para tokens excessivos.


## Validação automatizada final do hardening — 13/11/2026
- [x] CI no HEAD de código `525ffae1a2ac5f7bc331318a7b1f936946db7552`: **36 arquivos de teste, 446 testes aprovados, lint sem erros e build de produção aprovado**.
- [x] Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43355739889.
- [ ] Testes manuais com sessão Supabase/Gemini reais continuam dependentes de credenciais e projeto exclusivo autorizados.
- [ ] Rate limiting distribuído, cotas persistentes por usuário e política definitiva de retenção/exclusão permanecem fora da parte concluída sem infraestrutura externa.


## Etapa 3 — robustez da exportação local (13/11/2026)
- [x] Negociação de codec agora tenta todos os formatos suportados pelo navegador em ordem de preferência; se o navegador reporta suporte mas rejeita a criação do MediaRecorder, tenta o próximo formato.
- [x] A extensão e o MIME do arquivo são derivados do formato realmente escolhido pelo MediaRecorder, não apenas da primeira preferência.
- [x] Exportação rejeita explicitamente gravações vazias/zero bytes e formatos inesperados, em vez de exibir sucesso e iniciar um download inválido.
- [x] Se o vídeo parar de avançar por 15 segundos durante a gravação, a exportação encerra com mensagem clara, evitando spinner infinito.
- [x] O download mantém o Blob URL por 120 segundos para dar mais tempo a gerenciadores de download lentos, especialmente no Android.
- [x] Testes unitários cobrem seleção de codecs suportados, ordenação preferencial e falhas no teste de suporte.
- [x] CI do commit de código `c93ae10e7e4df5b23c4a9246c1f1acfe93f264b4` aprovada: 36 arquivos de teste, 450 testes, lint e build de produção aprovados. Execução: https://github.com/Comunibase/corta-ai-studio/actions/runs/43356544135.
- [ ] Testes reais em Chrome desktop e Android ainda são necessários para confirmar arquivos 720p/1080p reproduzíveis e comportamento do download.


## Correção de validação do Content-Length no login (13/11/2026)
- [x] Corrigida a expressão regular que valida o cabeçalho `Content-Length`: agora aceita corretamente dígitos decimais, em vez de procurar uma sequência literal com barra invertida.
- [x] A leitura efetiva do corpo continua limitada em stream a 8 KiB; o cabeçalho é apenas uma verificação antecipada, não substitui o limite real.
- [ ] Aguardar CI do commit desta correção antes de marcar a alteração como validada.


## Correções adicionais de limites de requisição — 13/11/2026
- [x] Corrigida a validação de `Content-Length` da rota YouTube, que tinha a mesma expressão regular incorreta já identificada no login; valores decimais válidos deixam de ser rejeitados.
- [x] O prazo máximo de 120 segundos da transcrição agora cobre também a leitura/parsing do upload, não apenas a chamada ao provedor; o sinal de timeout é propagado ao leitor do corpo e à chamada upstream.
- [x] Expiração durante o upload retorna 504 controlado; cancelamento do cliente permanece 499.
- [ ] Aguardar CI deste conjunto de correções.


## Limites de duração em endpoints — 13/11/2026
- [x] Login: limite de 10 s agora cobre leitura do JSON e autenticação upstream; timeouts controlados retornam 504 e cancelamento do cliente permanece 499.
- [x] Análise YouTube: leitura do corpo JSON limitada a 10 s, além do limite de 8 KiB e do timeout de 180 s da análise Gemini.
- [ ] Rate limiting distribuído e cotas por usuário seguem bloqueados até provisionamento/autorização de armazenamento persistente dedicado; não usar contador em memória como proteção de produção.
- [ ] Aguardar CI do commit deste conjunto.

- [x] Login: respostas inesperadas/5xx do provedor agora retornam 502 em vez de serem confundidas com credenciais inválidas (401); 429 mantém resposta específica de excesso de tentativas.


## Validação estrita da URL de autenticação Supabase — 13/11/2026
- [x] A configuração agora aceita somente a origem do projeto: URLs com caminho, query, fragmento ou credenciais embutidas são rejeitadas antes de qualquer chamada de autenticação.
- [x] HTTP permanece permitido apenas para localhost e 127.0.0.1, preservando o desenvolvimento local; produção exige HTTPS.
- [x] Testes unitários cobrem URLs com componentes inesperados, host parecido malicioso e exceção local.
- [x] Resposta 403 do logout também envia Cache-Control: no-store, mantendo consistência de cache em respostas de erro.
- [ ] Aguardar CI no novo HEAD antes de marcar a validação automatizada como concluída.
