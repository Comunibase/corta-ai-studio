# CortaAI roadmap

## Produto aprovado
- [x] Interface inicial do estúdio: upload, seleção de cortes por IA, prévia e exportação vertical no navegador
- [x] Identidade visual roxa, branca, moderna e profissional
- [x] Branch de desenvolvimento separada da `main`
- [ ] Login obrigatório antes de acessar projetos
- [x] Campo de link do YouTube na interface, validação de URLs suportadas e prévia pelo player oficial incorporado
- [ ] Análise direta por URL pública do YouTube pelo provedor de IA (não conectada; depende de avaliação e integração)
- [ ] Análise multimodal dos melhores momentos: conteúdo visual + áudio, tanto para arquivos enviados quanto para links compatíveis do YouTube
- [ ] Salvar vídeos originais e projetos na nuvem para reabrir depois
- [ ] Biblioteca de projetos do usuário
- [ ] Processamento recuperável: jobs e progresso persistidos para não perder o trabalho ao fechar a página
- [ ] Segurança: autenticação e autorização em todos os endpoints que consomem IA ou acessam arquivos
- [ ] Testes automatizados, build e validação em dispositivos móveis

## Decisões e limites
- Priorizar o caminho mais simples, viável e gratuito; evitar custos recorrentes escondidos.
- Links do YouTube devem ser aceitos como fonte de projeto; guardar o URL/ID e metadados necessários, sem copiar nem armazenar o audiovisual do YouTube. Links privados/não listados ou restritos podem não ser processáveis.
- A documentação atual do Gemini descreve entrada direta por URL do YouTube para vídeos públicos como recurso em prévia, sem custo anunciado no momento e sujeito a limites/alterações; avaliar como candidata, não como dependência garantida.
- Não implementar download, scraping ou cache de vídeos do YouTube. A reprodução/visualização deve usar o player incorporado oficial; a análise deve usar apenas mecanismos autorizados e compatíveis com os termos aplicáveis.
- O usuário ainda não sabe se já possui um projeto Supabase. Tratar a integração como **não configurada** até confirmação.
- Não criar projetos externos, contratar serviços, alterar configurações de provedores ou solicitar segredos sem aprovação explícita.
- Não escolher definitivamente o provedor de IA antes de comparar qualidade multimodal, privacidade, limites gratuitos, preço e facilidade de integração.
- A camada gratuita do Gemini pode ter condições de uso de dados diferentes da camada paga; não enviar vídeos privados/sensíveis a um provedor sem avaliar e informar claramente essa condição.
- Supabase Storage gratuito tem limite de tamanho de arquivo incompatível com os vídeos grandes previstos; avaliar armazenamento de objetos separado (ex.: Cloudflare R2) antes de implementar upload em nuvem.
- A `main` permanece preservada. Alterações de código seguem somente pela branch `preview/novo-visual-roxo` e GitHub. Lovable é apenas para prévia visual.

## Plano técnico por etapas
1. **Preparação e segurança**
   - Mapear rotas e funções server-side, limites de upload, uso de memória e dependências.
   - Definir autenticação/autorização antes de abrir o app para usuários reais.
   - Bloquear ou proteger endpoints de transcrição e seleção de cortes para impedir consumo indevido da chave de IA.
2. **Fundação de conta e projetos**
   - Avaliar Supabase Auth + Postgres para contas, metadados, projetos e status dos jobs.
   - Só conectar depois de o usuário confirmar/criar o projeto e autorizar a configuração.
3. **Armazenamento**
   - Comparar armazenamento compatível com arquivos grandes, custos de saída, limites gratuitos, URLs assinadas e exclusão.
   - Manter vídeos privados; não usar links públicos permanentes.
4. **Análise inteligente e YouTube**
   - Comparar provedores para análise de áudio e imagem/vídeo, incluindo qualidade dos timestamps, limites, privacidade e custo real.
   - Testar a entrada direta de URL pública do YouTube no Gemini, atualmente documentada em prévia, verificando timestamps e limites antes de adotá-la.
   - Manter alternativa de upload do arquivo original para vídeos que não possam ser analisados por URL.
   - Fazer um protótipo pequeno antes de definir o provedor.
5. **Processamento e retomada**
   - Persistir jobs, etapas, erros e resultados para retomar após fechar/reabrir o projeto.
   - Avaliar worker/fila simples e gratuita antes de adotar infraestrutura adicional.
6. **Validação**
   - Executar lint, testes e build; validar upload, análise, editor, exportação, login e reabertura.
   - Testar especialmente em celular e com vídeos longos.

## Situação técnica conhecida
- O fluxo atual transcreve o áudio do vídeo enviado e escolhe cortes a partir da transcrição; ainda não faz análise visual do conteúdo.
- A interface já reconhece URLs padrão do YouTube, Shorts, lives e links curtos, e exibe o player oficial em modo de privacidade aprimorada. Isso ainda é apenas validação/prévia: não inicia análise automática nem extrai o vídeo.
- A seleção de cortes usa o Lovable AI Gateway e a transcrição usa o endpoint `/api/transcribe`.
- Os endpoints de transcrição e seleção de cortes ainda precisam de autenticação/autorização.
- O vídeo e o estado do projeto permanecem no navegador; não há persistência em nuvem implementada.
- O exportador atual usa Canvas + MediaRecorder no navegador.
- Upload atual: até 600 MB e até 30 minutos; validar compatibilidade e memória em celulares.
- A interface de login e biblioteca exibida nesta branch é uma prévia visual; não representa autenticação nem armazenamento conectados.

## Fora de escopo até autorização
- Não mesclar o PR na `main`.
- Não usar o agente de código do Lovable nem publicar pelo Lovable.
- Não criar/alterar serviços externos ou planos pagos.
- Integrações MCP/WebMCP permanecem adiadas; login obrigatório é a direção aprovada, portanto não assumir acesso público sem login.
