# Corta AI Studio

Aplicação web para transformar vídeos em cortes curtos com apoio de IA.

## Estado atual

- Upload local de vídeos (limite atual da interface: 600 MB e 30 minutos).
- Extração e transcrição do áudio no navegador, em janelas curtas.
- Sugestão de cortes com IA e editor para ajustar o resultado.
- Prévia e exportação vertical no navegador.
- Campo para links do YouTube com validação e player oficial incorporado; construtor server-only de solicitação para análise direta de vídeos públicos via Gemini Interactions API preparado e coberto por testes, usando Gemini 3.5 Flash-Lite (modelo estável aprovado para o piloto), processamento de vídeo agentic para explorar a linha do tempo de forma adaptativa, 3.500 tokens de saída, thinking baixo e rejeição de interações incompletas; pode solicitar a duração ao modelo quando o projeto YouTube ainda não tem metadados locais, ainda sem rota/chave/chamada conectadas.
- Biblioteca local em IndexedDB: salva e reabre projetos analisados neste navegador, incluindo o arquivo original e os cortes; o contrato aceita snapshots de análise do YouTube e a biblioteca reabre/mostra os cortes com player oficial e timestamps; a análise automática por URL ainda não está conectada e a exportação exige o arquivo original local.
- Pontos de retomada locais: preservam o arquivo e cada bloco de áudio concluído; no caminho Mediabunny, a leitura recomeça no início do último bloco de um prefixo contíguo salvo para revalidá-lo antes de confiar nos anteriores, e somente os blocos pendentes são reenviados à IA; se houver lacuna entre checkpoints, o sistema não salta o bloco ausente e continua validando os blocos posteriores por índice e timestamp. Se for necessário o fallback OfflineAudioContext, o áudio ainda pode ser decodificado desde o início. Quando os cortes ficam prontos, podem ser reabertos sem repetir a análise.
- Biblioteca local de projetos com pesquisa por nome/arquivo/link, ordenação por atualização, renomeação, duplicação, reabertura e exclusão.
- Contratos técnicos testados para futura biblioteca privada de vídeos na nuvem: metadados, chaves de objeto, limites, cotas, ciclo de vida, transições de estado e upload multipart. Nenhum bucket ou endpoint está conectado.
- Proteções básicas nos endpoints: limite de corpo em stream, cancelamento de upload, validação de origem/Fetch Metadata, limites de duração/transcrição e resposta de IA limitada a 8 cortes/2.500 tokens. A transcrição admite até duas repetições curtas para falhas transitórias; a seleção de cortes por IA não repete automaticamente chamadas que falham.

**Processamento de vídeo:** o piloto solicita `processing: "agentic"`, recurso documentado para Gemini 3.5 Flash-Lite que permite inspecionar a linha do tempo de forma adaptativa, em vez de depender apenas da amostragem estática de 1 quadro por segundo. Isso não remove limites da camada gratuita nem altera o consentimento exigido.

**Modelo de IA:** a documentação atual também lista o Gemini 3.8 Flash como estável e multimodal, mas ele não substitui automaticamente o Gemini 3.5 Flash-Lite já aprovado para o piloto. A troca de modelo pode alterar custo, limites e condições de uso e exige nova avaliação/autorização. A entrada direta por URL do YouTube permanece sujeita às limitações e ao status de prévia documentados pelo Google.

**Importante:** a análise automática por link do YouTube e a chamada multimodal real ao Gemini ainda não estão conectadas. Há adaptadores e construtores de requisição preparados, mas nenhuma chamada é feita sem rota autenticada e credencial autorizada. O navegador já pode preparar quadros e trechos WAV localmente, e o adaptador Gemini aceita os dois tipos de evidência, mas nenhuma mídia é enviada nem chamada de IA multimodal é feita nesta etapa. Os contratos de armazenamento em nuvem são apenas preparação técnica: não há bucket, URL assinada, credencial, endpoint de upload ou sincronização ativa. Os pontos de retomada são locais: durante a transcrição, o caminho Mediabunny retoma a leitura no início do último bloco de um prefixo contíguo salvo e o revalida; blocos já concluídos são reaproveitados e somente os pendentes são reenviados. Se houver lacunas nos checkpoints, a leitura volta ao início para não saltar blocos ausentes; no fallback OfflineAudioContext, a faixa ainda pode ser decodificada desde o início; depois que os cortes são encontrados, os resultados podem ser reabertos sem repetir a análise. Não são jobs em nuvem. A biblioteca atual é local ao navegador/dispositivo e não sincroniza automaticamente. Existe backup portátil manual `.corta` por projeto, incluindo mídia e metadados; ele deve ser exportado e guardado pelo usuário, não substitui sincronização cloud. A interface de login é apenas uma prévia. Não use o app com vídeos privados/sensíveis até que autenticação, armazenamento e política do provedor de IA estejam definidos.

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

Os testes automatizados incluem parser de URLs do YouTube, construtor do piloto YouTube/Gemini (sem chamada real), captura local de áudio/imagem, helpers PCM/WAV, limites de upload, checkpoints e filtros da biblioteca local. Consulte o histórico de CI para a validação da revisão mais recente.

## Fluxo de contribuição deste projeto

- Desenvolvimento de código na branch `preview/novo-visual-roxo`.
- A branch `main` deve permanecer intacta até aprovação explícita.
- O Lovable é usado somente para visualizar/testar a interface, não como agente de programação.
- Consulte [roadmap.md](./roadmap.md) para decisões, limitações e próximas etapas. O roteiro de homologação manual está em [QA_CHECKLIST.md](./QA_CHECKLIST.md). O [rascunho interno de tratamento de dados](./DATA_HANDLING_DRAFT.md) registra os controles e decisões de privacidade ainda pendentes; não é uma política publicada.
- [Prévia visual no Lovable](https://id-preview--bc476874-6ce5-4433-8dd7-e050cd3561a5.lovable.app).
