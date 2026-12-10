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

### Infraestrutura ainda não operacional
- O host/runtime que executa as rotas server-side ainda não foi identificado de forma independente. O target Cloudflare padrão do Nitro é configuração de build, não prova de deploy em Cloudflare.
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
