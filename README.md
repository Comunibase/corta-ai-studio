# Corta AI Studio

Aplicação web para transformar vídeos em cortes curtos com apoio de IA.

## Estado atual

- Upload local de vídeos (limite atual da interface: 600 MB e 30 minutos).
- Extração e transcrição do áudio no navegador, em janelas curtas.
- Sugestão de cortes com IA e editor para ajustar o resultado.
- Prévia e exportação vertical no navegador.
- Campo para links do YouTube com validação e player oficial; rota server-only de análise Gemini integrada à tela, com confirmação de vídeo público/uso de dados e autenticação Supabase obrigatória. A execução real depende das variáveis de ambiente dedicadas descritas em `.env.example`.
- Biblioteca local em IndexedDB: salva e reabre projetos analisados neste navegador, incluindo o arquivo original e os cortes; o contrato aceita snapshots de análise do YouTube e a biblioteca reabre/mostra os cortes com player oficial e timestamps; a análise automática por URL está conectada à rota Gemini autenticada e apresenta os cortes numa tela própria com player oficial e timestamps; para editar quadro a quadro e exportar MP4, é necessário fornecer o arquivo original local.
- Pontos de retomada locais: preservam o arquivo e cada bloco de áudio concluído; no caminho Mediabunny, a leitura recomeça no início do último bloco de um prefixo contíguo salvo para revalidá-lo antes de confiar nos anteriores, e somente os blocos pendentes são reenviados à IA; se houver lacuna entre checkpoints, o sistema não salta o bloco ausente e continua validando os blocos posteriores por índice e timestamp. Se for necessário o fallback OfflineAudioContext, o áudio ainda pode ser decodificado desde o início. Quando os cortes ficam prontos, podem ser reabertos sem repetir a análise.
- Biblioteca local de projetos com pesquisa por nome/arquivo/link, ordenação por atualização, renomeação, duplicação, reabertura e exclusão.
- Contratos técnicos testados para futura biblioteca privada de vídeos na nuvem: metadados, chaves de objeto, limites, cotas, ciclo de vida, transições de estado e upload multipart. Nenhum bucket ou endpoint está conectado.
- Proteções básicas nos endpoints: limite de corpo em stream, cancelamento de upload, validação de origem/Fetch Metadata, limites de duração/transcrição e resposta de IA limitada a 8 cortes/2.500 tokens. A transcrição admite até duas repetições curtas para falhas transitórias; a seleção de cortes por IA não repete automaticamente chamadas que falham.

**Processamento de vídeo:** o piloto solicita `processing: "agentic"`, recurso documentado para Gemini 3.5 Flash-Lite que permite inspecionar a linha do tempo de forma adaptativa, em vez de depender apenas da amostragem estática de 1 quadro por segundo. Isso não remove limites da camada gratuita nem altera o consentimento exigido.

**Modelo de IA:** a documentação atual também lista o Gemini 3.8 Flash como estável e multimodal, mas ele não substitui automaticamente o Gemini 3.5 Flash-Lite já aprovado para o piloto. A troca de modelo pode alterar custo, limites e condições de uso e exige nova avaliação/autorização. A entrada direta por URL do YouTube permanece sujeita às limitações e ao status de prévia documentados pelo Google.

**Importante:** as rotas de login, análise YouTube e transcrição/seleção de cortes exigem sessão Supabase validada no servidor. Tokens de sessão são guardados em cookies HttpOnly; a chave Gemini permanece server-only. O projeto Supabase exclusivo deste app já existe e está saudável (`corta-ai-studio`, região São Paulo), mas o runtime da aplicação ainda não está conectado: `SUPABASE_URL` e `SUPABASE_ANON_KEY` precisam ser configuradas com segurança no ambiente real de hospedagem, e `GEMINI_API_KEY` deve permanecer exclusivamente no servidor. O host/runtime real ainda não foi identificado; portanto, nenhum destino de deploy está presumido. Até configurar essas variáveis, login e análise respondem com erro de configuração e não executam chamadas externas. Não reutilize o projeto Supabase de outro aplicativo. Os contratos de armazenamento em nuvem são apenas preparação técnica: não há bucket, URL assinada, credencial, endpoint de upload ou sincronização ativa. Os pontos de retomada são locais; a biblioteca não sincroniza entre dispositivos. Existe backup portátil manual `.corta` por projeto, incluindo mídia e metadados. Não use o app com vídeos privados/sensíveis.

O caminho principal de áudio usa amostras incrementais do Mediabunny. Em navegadores/codecs incompatíveis, o fallback OfflineAudioContext ainda pode decodificar a faixa inteira na memória; vídeos longos nesse caminho podem consumir muita RAM, especialmente em celulares. O cancelamento impede novas etapas depois que a operação atual termina, mas a decodificação nativa do navegador não pode ser interrompida no meio.

## Desenvolvimento local

Requisitos: Node.js compatível com Vite 8 e npm.

```sh
git clone https://github.com/Comunibase/corta-ai-studio.git
cd corta-ai-studio
npm install
npm run dev
```

## Verificações

```sh
npm test
npm run lint
npm run build
```

Os testes automatizados incluem parser de URLs do YouTube, construtor/validador do piloto YouTube/Gemini (sem chamada real ao provedor), autenticação/renovação de sessão, captura local de áudio/imagem, helpers PCM/WAV, limites de upload, checkpoints e filtros da biblioteca local. Consulte o histórico de CI para a validação da revisão mais recente.

## Fluxo de contribuição deste projeto

- Desenvolvimento de código na branch `preview/novo-visual-roxo`.
- A branch `main` deve permanecer intacta até aprovação explícita.
- O Lovable é usado somente para visualizar/testar a interface, não como agente de programação.
- Consulte [roadmap.md](./roadmap.md) para decisões, limitações e próximas etapas. O roteiro de homologação manual está em [QA_CHECKLIST.md](./QA_CHECKLIST.md). O [rascunho interno de tratamento de dados](./DATA_HANDLING_DRAFT.md) registra os controles e decisões de privacidade ainda pendentes; não é uma política publicada.
- [Prévia visual no Lovable](https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app).
