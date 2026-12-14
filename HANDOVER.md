# HANDOVER — Corta AI Studio

Data da auditoria: 10/12/2026  
Repositório: https://github.com/Comunibase/corta-ai-studio  
Branch de desenvolvimento: `preview/novo-visual-roxo`  
Commit de referência: `a10cb5f6cb2c9c5aa263b0042a2fe634c3aa0847`  
PR: https://github.com/Comunibase/corta-ai-studio/pull/1 (aberto, draft, sem merge)

> Este documento descreve o estado comprovado no commit acima. A branch `main` não foi alterada. O Lovable é usado como preview visual; o código-fonte e este handover são mantidos pelo GitHub.

## 1. O que o app faz

Corta AI Studio é uma aplicação web para transformar vídeos em cortes curtos com apoio de IA. Permite importar vídeos locais, transcrever áudio, sugerir momentos/cortes, editar enquadramento e legendas, organizar projetos no navegador e exportar os cortes em MP4 vertical ou horizontal. Também oferece análise de links públicos do YouTube para sugerir intervalos com timestamps; a análise por URL não baixa o vídeo nem gera MP4.

## 2. O que já está pronto e funcionando

### Evidência de execução real no preview desktop
- Análise de vídeo local com Gemini concluída após autorização explícita para envio de transcrição e quadros.
- Foram retornados cinco cortes com timestamps; o editor abriu o vídeo original e as legendas.
- Exportação vertical 1080p gerou MP4 real com 1.714.203 bytes.
- Projeto salvo e reaberto pela biblioteca, restaurando os cinco cortes.
- Duplicação de projeto testada; a cópia reabriu preservando os cinco cortes e o original permaneceu intacto.
- Backup portátil `.corta` gerado (38.196.560 bytes).
- Exportação em lote horizontal 720p concluída para 5/5 cortes, sem falhas; os itens foram persistidos como MP4.
- Análise de link público do YouTube chamou Gemini e retornou sugestões com timestamps; o player oficial abriu o intervalo selecionado. Esse fluxo não baixa o vídeo e não entrega MP4.

### Implementação e testes automatizados
- Editor com timeline, edição de legendas, estilos, enquadramento, orientação vertical/horizontal, áudio, B-roll e estruturas de multicâmera.
- Exportação local no navegador e conversão/validação para MP4.
- Biblioteca local IndexedDB com criação, pesquisa, renomeação, duplicação, reabertura e exclusão implementadas.
- Backup portátil `.corta` com validação e testes automatizados.
- Processamento incremental de áudio com Mediabunny, checkpoints por bloco, cancelamento e lógica de retomada local.
- Rotas server-side para transcrição, seleção de cortes e análise YouTube; validação de entrada, limites de payload, timeout, cancelamento e sessão privada.
- Sessão privada de operador assinada por HMAC-SHA256, cookie HttpOnly, SameSite e expiração de até 8 horas.
- Adaptadores server-only para Gemini e Lovable AI Gateway.
- CI no commit de referência: workflow `CI` concluído com sucesso (run 48370592860).

## 3. O que falta terminar, validar ou está bloqueado

### Homologação manual pendente
- Importar um backup `.corta` e confirmar restauração integral; transferir e importar em outro navegador/dispositivo.
- Testar renomear e excluir projetos, sem perda acidental de dados.
- Testar quota baixa/armazenamento indisponível e concorrência entre abas.
- Testar retomada após fechar abruptamente o navegador, inclusive no Android.
- Validar editor/timeline por toque no Android, multicâmera real com múltiplas fontes, B-roll simultâneo, áudio, legendas e enquadramento.
- Abrir os arquivos exportados em reprodutor independente e validar MIME, resolução, duração, áudio e legendas. O lote horizontal foi gerado, mas a reprodução independente ainda não foi registrada.
- Repetir a matriz de homologação em Android; os testes reais documentados foram feitos em desktop.

### Runtime de homologação — preview Lovable (decisão P0-2, 10/12/2026)

O runtime oficial da Etapa 11 é o preview Lovable
`https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app`
(projeto `bc476874-6ce5-4433-8dd7-e050cd3561a5`, `is_published=false`),
sincronizado com o HEAD da branch `preview/novo-visual-roxo`. A
identificação do host foi feita por consulta somente leitura ao projeto
Lovable em 08/12/2026 e a execução server-side foi comprovada em
08–09/12/2026 (sessão privada aceita; chamadas reais ao Gemini para
YouTube e para corte local; exportações MP4 no navegador).
Limites: sem FFmpeg server-side, sem fila durável, sem storage remoto
(R2) e sem sincronização entre dispositivos; segredos server-side somente
no painel do Lovable; sessão privada de 8 horas. O target Cloudflare do
Nitro continua sendo apenas configuração de build e não prova de deploy.
O runtime de produção e o worker de mídia continuam sem decisão — não
presumir Cloudflare Workers, Supabase Edge Functions ou R2 como conectados.
- **Seguir rosto (YuNet, 10/12/2026):** ONNX Runtime Web 1.31.1 só WASM (lazy, `wasmPaths` `/ort/`); não verificado se o preview Lovable serve `public/ort/*.wasm` e `public/models/*.onnx` — homologação manual (Passo 7) pendente.


### Infraestrutura ainda não operacional
- O runtime de homologação é o preview Lovable (ver subseção acima, decisão P0-2). O runtime de produção/worker continua sem identificação independente; o target Cloudflare padrão do Nitro é configuração de build, não prova de deploy em Cloudflare.
- Não há pipeline de deploy identificado; o workflow presente é CI (lint, testes, typecheck e build).
- Armazenamento remoto, bucket R2, URLs assinadas, fila durável e worker FFmpeg não estão conectados. Os contratos/helpers são preparação técnica.
- Não há sincronização da biblioteca entre dispositivos; os projetos ficam no IndexedDB local. O backup `.corta` é o mecanismo portátil disponível.
- As rotas de IA dependem de sessão privada do operador e segredos server-side. Não habilitar visitantes, cadastro público ou multiusuário nesta fase.
- A análise YouTube exige vídeo público e consentimento. Para editar/exportar, o usuário precisa fornecer o arquivo original autorizado.
- O fallback OfflineAudioContext pode decodificar áudio inteiro em memória e consumir muita RAM em vídeos longos/celulares.

### Progresso registrado no QA
- Etapas 1, 2 e 4: 100%.
- Etapa 3 (editor/exportação): implementação ampla concluída; homologação manual ampliada ainda pendente.
- Etapa 5 (IA): 100% no escopo testado do preview desktop; não significa homologação Android.
- Etapa 6 (processamento/armazenamento): 66,7%; integração de storage remoto/worker permanece pendente.
- Etapa 7 (biblioteca): 50% (7/14 itens); importação `.corta`, transferência, quota e outros cenários ainda pendentes.
- Etapa 8 (retomada): 14,3% no checklist de homologação registrado; boa parte da implementação local e dos testes automatizados existe, mas a validação manual de interrupção/retomada real permanece pendente.
- Etapas 9–12: consultar `roadmap.md` e `MANUAL_QA_RUNBOOK.md`; não considerar login público, segurança de produção ou publicação concluídos.

## 4. Estrutura de pastas

Estrutura resumida do commit de referência:

```text
.
├── .github/
│   └── workflows/
│       └── ci.yml
├── .lovable/
├── docs/
│   └── architecture/
│       └── own-video-engine.md
├── public/
├── src/
│   ├── components/
│   │   ├── corta/          # Upload, editor, cards, progresso e exportação em lote
│   │   └── ui/             # Componentes de interface reutilizáveis
│   ├── hooks/              # Hooks de interface
│   ├── lib/                # Domínio, áudio/vídeo, IA, projetos, backup, sessão e testes
│   ├── routes/
│   │   ├── api/
│   │   │   └── auth/       # Login/logout/signup server-side
│   │   ├── index.tsx       # Tela principal
│   │   └── __root.tsx      # Raiz do app
│   ├── test/
│   ├── router.tsx
│   ├── routeTree.gen.ts
│   ├── server.ts
│   └── start.ts
├── .env.example
├── AGENTS.md
├── ARCHITECTURE.md
├── DATA_HANDLING_DRAFT.md
├── MANUAL_QA_RUNBOOK.md
├── QA_CHECKLIST.md
├── README.md
├── roadmap.md
├── package.json
├── bun.lock
├── vite.config.ts
├── vitest.config.ts
├── tsconfig.json
└── eslint.config.js
```

Observações:
- `src/lib` contém módulos de áudio/transcrição, seleção de cortes, Gemini, YouTube, IndexedDB, jobs/checkpoints, backup `.corta`, renderização, exportação MP4, armazenamento remoto (contratos/adaptadores), sessão privada e testes.
- Não existe diretório `supabase/` nem migrations SQL versionadas no commit auditado.
- Arquivos de mídia de teste não fazem parte do repositório.

## 5. Supabase: tabelas, colunas, RLS e Edge Functions

Projeto dedicado:
- Nome: Corta AI Studio
- Project ref: `iervzrytwkkebdgksguc`
- Região: `sa-east-1`
- URL: `https://iervzrytwkkebdgksguc.supabase.co`

### Tabelas e colunas
- O repositório não contém migrations/schema SQL de aplicação nem diretório `supabase/migrations`.
- A última auditoria documentada do banco informou schema `public` sem tabelas de aplicação e sem migrations ativas para o fluxo principal. O roadmap menciona uma migration de cotas antiga/inativa, sem uso pelo app.
- Nesta auditoria, a consulta direta de tabelas/migrations ao banco falhou por timeout/indisponibilidade de conexão. Portanto, **não consigo atestar o inventário atual de tabelas/colunas do banco ao vivo**. Não inventar nomes/colunas: antes de continuar no Muse, reconsultar o banco. O app atual usa IndexedDB local para projetos e checkpoints, não tabelas Supabase para essa biblioteca.

### RLS
- Não há políticas RLS de tabelas de aplicação versionadas no repositório.
- Como não há schema de aplicação/migrations versionadas, não há conjunto de policies de aplicação documentado para transferir.
- Não criar policies genéricas. Ao introduzir tabelas, definir ownership e RLS por identidade no desenho da migration e testar isolamento antes de expor dados.

### Edge Functions
- A consulta atual ao projeto retornou **zero Supabase Edge Functions**.
- As rotas server-side do app (`/api/transcribe`, `/api/find-clips`, `/api/youtube-analysis`, `/api/test-session` e rotas de auth) são rotas da aplicação TanStack Start/Nitro, não Supabase Edge Functions.

## 6. Variáveis de ambiente

Nomes encontrados em `.env.example` (sem valores):

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `CORTA_PRIVATE_TEST_SECRET`
- `GEMINI_API_KEY`
- `LOVABLE_API_KEY`

Segredos devem permanecer no ambiente server-side; nunca usar prefixo `VITE_` para segredos nem commitar valores.

## 7. Como rodar localmente

Requisitos: Node.js compatível com Vite 8 e npm.

```bash
git clone https://github.com/Comunibase/corta-ai-studio.git
cd corta-ai-studio
git checkout preview/novo-visual-roxo
npm install
npm run dev
```

Scripts disponíveis:

```bash
npm run dev        # servidor de desenvolvimento Vite
npm run build      # build de produção
npm run preview    # servir build localmente
npm test           # testes automatizados (Vitest)
npm run lint       # ESLint
npm run typecheck  # TypeScript sem emitir arquivos
```

Para validar antes de enviar alterações:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

As funcionalidades locais de editor/biblioteca podem ser exploradas sem configurar banco, mas as rotas de IA exigem a sessão privada e as credenciais server-side adequadas. Não compartilhe segredos no chat ou em commits.

## 8. Sincronização GitHub ↔ Lovable

Auditoria em 10/12/2026:
- HEAD da branch/PR de trabalho: `a10cb5f6cb2c9c5aa263b0042a2fe634c3aa0847`.
- `latest_commit_sha` retornado pelo projeto Lovable: `a10cb5f6cb2c9c5aa263b0042a2fe634c3aa0847`.
- **Os SHAs são idênticos. A versão do preview Lovable está sincronizada com o commit de referência do GitHub nesta auditoria.**
- Projeto Lovable: `ready`; `is_published=false`. Isso confirma o preview, não uma publicação de produção.
- CI no mesmo commit: sucesso, workflow run 48370592860.
- PR #1: aberto como draft, sem merge; base `main`. A branch `main` não foi alterada.

Preview: https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app

## 9. Regras para continuidade no Muse

1. Usar este repositório e a branch `preview/novo-visual-roxo` como fonte do código mais atualizado.
2. Preservar `main`; não mesclar PR #1 sem autorização explícita.
3. Não usar Lovable como agente de programação; apenas como preview visual.
4. Não habilitar login público, visitantes ou multiusuário até a homologação funcional e nova autorização.
5. Não assumir Cloudflare como host efetivo apenas pelo target Nitro.
6. Não criar storage remoto, fila, worker, serviços pagos ou novos secrets sem decisão/autorização.
7. Retomar pelos itens pendentes do `MANUAL_QA_RUNBOOK.md` e `QA_CHECKLIST.md`, sem repetir etapas comprovadamente concluídas.
8. **Decisão P0-1 (10/12/2026) — seleção de cortes oficial.** Na fase privada, a seleção de cortes de arquivo local usa exclusivamente `POST /api/find-clips` com Gemini 3.5 Flash-Lite, sessão privada do operador e consentimento explícito por execução (`videoVisibility: "test"`). A server function `findClips` (`src/lib/clips.functions.ts`, Lovable AI Gateway / `openai/gpt-6-astra`) está congelada e não deve ser chamada pela UI; sua autenticação foi alinhada para sessão privada apenas e seu schema carrega `consent` opcional com verificação obrigatória no handler, sem apagar os builders/schema compartilhados com a rota oficial. O piloto multimodal (`src/lib/gemini-pilot.server.ts`) é adaptador de teste sem chamador em produção e não deve ser exposto em rota sem decisão explícita. A transcrição (`POST /api/transcribe`, Lovable AI Gateway) e a análise YouTube (`POST /api/youtube-analysis`, Gemini 3.5 Flash-Lite) são caminhos separados e não são alterados por esta decisão. **Decisão P0-2 (10/12/2026) — runtime de homologação.** O runtime oficial da Etapa 11 é o preview Lovable (ver §3); o runtime de produção/worker continua sem decisão.

9. **Seguir rosto (YuNet local, 10/12/2026).** O modelo YuNet `face_detection_yunet_2026may.onnx` (229.738 bytes, SHA-256 `ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0`, licença MIT, Copyright 2020 Shiqi Yu) fica em `public/models/` com `LICENSE-yunet.txt`; o runtime é ONNX Runtime Web 1.31.1 só WASM (lazy, `wasmPaths` `/ort/`, binários `ort-wasm-simd-threaded.mjs` + `.wasm` em `public/ort/`); a decodificação YuNet é própria, com score = `sqrt(cls × obj)` (não `cls × obj`), validada no spike contra o `rosto.py` do app de referência (mesma contagem de rostos, IoU 0,85–0,88, centro-x a no máximo 0,36 pp); gera `cropKeyframes` em um clique (amostragem 0,5 s, 320 px; modo leve 1 s / 256 px quando `hardwareConcurrency <= 4`), desligado por padrão, nunca apaga keyframes manuais sem confirmação; só em modo focus + vertical 9:16 + arquivo local; prévia e exportação MP4 usam o mesmo `getCropXAtTime`, então a paridade é por construção; sem API paga, sem chave nova, sem upload de vídeo; sem download de YouTube (regra mantida); multi-IA/fallback continua bloqueado pela decisão P0-1. Limites: homologação manual (Passo 7) ainda pendente — não testado com vídeo real do usuário, tempo por quadro não medido em PC/celular real, e não verificado se o preview Lovable serve `public/ort/*.wasm` e `public/models/*.onnx`; nenhum item da Etapa 11 é aprovado por este registro.

10. **Redesign profissional (11/12/2026).** Logo real do usuário (PNGs recortados da arte dele em `public/logo-full.png`, `logo-mark.png`, `logo-watermark.png`, `favicon.png`; fidelidade pedida por ele, sem redesenho), paleta violeta→ciano (#7C3AED → #22D3EE) sobre fundo escuro, tema escuro no app inteiro, herói com quadro real do projeto mais recente, editor com prévia fixa (desktop 2 colunas, mobile fixa no topo) e amostra de legenda na prévia pausada, legendas estilo próprio/CapCut (10 presets + Fina legada, fontes Google, karaokê, MAIÚSCULAS, palavras por bloco 2–5, galeria na aba Legendas, "Voltar ao texto falado", desenho no canvas com paridade prévia/export), modos de vídeo (Fundo desfocado / Recortado / Original, `clip.videoMode`, cartões na aba Vídeo, fundo desfocado na prévia e no export com fallback sem blur), gancho no topo nos primeiros 3s (prévia e export, liga/desliga `hookEnabled`, texto editável), "Seguir rosto" só no modo Recortado. Limites honestos: nada disso foi homologado com vídeo real ainda (Passo 16 / Etapa 11 pendente), nenhum item da Etapa 11 aprovado pelo código, publicação (Etapa 12) continua 0/7 aguardando autorização explícita, `main` intocada e PR #1 em rascunho sem merge.

## 10. Passo 51 — Instalável no celular (PWA) (14/12/2026)

Aprovado pelo Jefferson ("Faz o instalável do celular agora"). O site agora
instala na tela inicial do Android como app — ícone com a logo, nome
**Corta AI Studio**, tela cheia, sem loja.

**O que entrou:**

- `public/manifest.webmanifest`: nome "Corta AI Studio", `short_name`
  "Corta AI", `display: standalone`, orientação portrait, tema/fundo
  `#141033`, `start_url: "/"` e ícones 192/512 (`any` + `maskable`) em
  `public/icons/`, gerados da logo existente `public/logo-mark.png`
  (o "C" violeta→ciano; não há `logo-icon.png` no repo) sobre o fundo da
  marca, com respiro (logo a ~80% no `any`, ~64% no `maskable`) para a
  máscara circular/quadrada do Android não cortar a logo. Também há
  `apple-touch-icon.png` (180×180). Limite honesto: a logo-fonte tem só
  241×235 px, então o ícone 512 é uma ampliação suave — se um dia houver a
  logo em alta resolução, regenerar os ícones melhora a nitidez.
- Documento raiz (`src/routes/__root.tsx`): link do manifest,
  `theme-color`, `mobile-web-app-capable`, metas Apple e registro do
  service worker **só em build de produção/preview HTTPS** (ou localhost);
  em dev ele fica desligado para não quebrar o hot-reload.
- `public/sw.js` (mínimo e seguro): cache **só do casco estático**
  (offline/manifest/ícones pré-cacheados + assets estáticos same-origin
  com hash). **Nunca** cacheia API, rotas de servidor, chaves, vídeos,
  requisições não-GET, cross-origin ou com `Authorization`. Navegação é
  network-first (publicação nova aparece na hora; HTML do app não fica em
  cache) com fallback offline simples em português (`public/offline.html`).
  Cache versionado (`corta-ai-shell-v1`): ao subir a versão, a ativação
  apaga os caches antigos, então service worker velho não trava atualização.
- Convite dentro do app (`InstallAppCard`): botão **"Instalar no celular"**
  no topo da tela inicial e em **Configurações**. Captura o
  `beforeinstallprompt` e dispara a instalação nativa no clique; sem
  prompt do navegador, mostra a instrução manual em português. Não aparece
  se já estiver instalado (`display-mode: standalone`).
- Lógica pura testada em `src/lib/pwa.ts` + `src/lib/pwa.test.ts`
  (detecção de instalado, decisão do convite, quando registrar o SW).

**Como o Jefferson instala no celular (a partir do preview):**

1. Abrir o endereço do preview no **Chrome do Android** (precisa ser o
   endereço HTTPS que serve esta branch, não um link dentro de outro app).
2. Tocar em **"Instalar no celular"** no topo da tela inicial (ou em
   Configurações) e confirmar em **"Instalar"**.
3. Se o botão só mostrar as instruções: menu **⋮** do Chrome →
   **"Instalar app"** (ou **"Adicionar à tela inicial"**) → **"Instalar"**.
4. O ícone **Corta AI** aparece na tela inicial; abrir por ele entra em
   tela cheia, sem barra do navegador. Para testar o offline: abrir o app
   instalado uma vez com internet, ligar o modo avião e reabrir — deve
   aparecer a página "Você está sem conexão" em português.

**Limites honestos (preview Lovable × domínio próprio):**

- PWA exige HTTPS e que `manifest.webmanifest`, `sw.js`, `offline.html` e
  `icons/` sejam servidos **na raiz do mesmo domínio** do site, sem
  redirecionamento para outro domínio. Se o preview do Lovable servir o
  site dentro de um iframe, em subcaminho ou com cabeçalhos que bloqueiem
  service worker, o Chrome pode não oferecer a instalação nativa a partir
  dele — nesse caso o caminho manual (⋮ → Adicionar à tela inicial) cria
  só um atalho, possivelmente sem tela cheia/ícone do manifest.
- O que só fica garantido no **domínio próprio** (publicação real):
  instalação nativa com o ícone/nome do manifest, tela cheia standalone,
  service worker com fallback offline e atualização limpa do casco.
  No preview, tratar a instalação como teste: se o prompt não aparecer,
  não é bug do código necessariamente — conferir primeiro se o endereço
  aberto é mesmo o preview HTTPS desta branch e se `/manifest.webmanifest`
  e `/sw.js` abrem nesse mesmo domínio.
- iPhone/Safari: sem prompt nativo; o caminho é Compartilhar →
  "Adicionar à Tela de Início" (o `apple-touch-icon` já está ligado).

**O que falta para APK fora da loja (decisão separada, não feita aqui):**

- Empacotar o PWA como APK/AAB assinado (ex.: TWA via Bubblewrap/PWABuilder)
  exige domínio próprio publicado com HTTPS, `assetlinks.json` no domínio
  para verificar a posse, chave de assinatura guardada com segurança e
  decisão sobre distribuição/atualização fora da Play Store. Nada disso
  foi criado neste passo; o PWA instalável é o pré-requisito e já entrega
  o uso no celular sem loja.
