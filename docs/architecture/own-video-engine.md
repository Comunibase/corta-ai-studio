# Corta AI — arquitetura do motor próprio

Status: arquitetura versionada; implementação incremental em andamento no branch `preview/novo-visual-roxo`. Observação: a transcrição e a seleção ainda chamam o Lovable AI Gateway; a independência de provedor de IA não está concluída.
Data: 2026-12-05.

## Decisão de produto

O Corta AI terá pipeline próprio de ingestão, análise, seleção, enquadramento, renderização e entrega. OpusClip e SubMagic são referências de experiência e conjunto de funcionalidades; não são dependências do produto e não serão usados como motores de processamento em produção.

O produto deve entregar arquivos MP4 finais, não apenas timestamps, sugestões ou um player apontando para o vídeo original.

## Fluxo do produto

1. Entrada de vídeo:
   - Upload de MP4/MOV/WebM a partir do dispositivo.
   - Link de YouTube somente quando houver um caminho de ingestão permitido e autorizado (por exemplo, arquivo fornecido pelo titular ou integração oficial autorizada). Não contornar DRM, restrições de acesso ou termos da plataforma.
2. Ingestão e normalização:
   - Validar MIME real, duração, resolução, áudio, tamanho e integridade.
   - Criar ativo de mídia e job com identificador, estado, tentativas e checkpoints.
   - Extrair metadados e gerar proxy/áudio de análise.
3. Evidências:
   - Transcrição com timestamps por palavra e identificação de falantes quando disponível.
   - Amostragem visual distribuída por toda a duração, complementada por detecção de mudanças de cena.
   - Evidências de áudio (pausas, energia, risos, ênfase) sincronizadas com transcrição e quadros.
4. Seleção editorial:
   - Detectar candidatos a gancho, setup, desenvolvimento, payoff/piada, reação e clímax.
   - Pontuar relevância, clareza, autonomia narrativa, contexto, retenção provável e qualidade audiovisual.
   - Selecionar início e fim sem cortar a preparação nem a conclusão; eliminar duplicatas e distribuir os melhores momentos ao longo do vídeo.
   - Não preencher quantidade artificialmente: se não houver bons momentos suficientes, retornar menos cortes e explicar.
5. Enquadramento:
   - Preservar o original em 16:9.
   - Para 9:16, rastrear rosto/pessoa/objeto principal ao longo do tempo e gerar keyframes de crop.
   - Em diálogos, preservar os participantes relevantes; não cortar rostos ou legendas importantes.
6. Renderização:
   - Motor próprio baseado em FFmpeg no worker de processamento, com presets determinísticos.
   - Gerar MP4 H.264/AAC, proporções 9:16 e 16:9, legendas queimadas opcionais e arquivo de legenda separado.
   - Cada corte tem arquivo independente, duração, resolução, tamanho, URL de reprodução e URL de download.
7. Entrega:
   - Prévia do arquivo renderizado (nunca do trecho do YouTube como substituto).
   - Download individual e em lote.
   - Persistir estado e permitir retomar jobs após falhas.

## Arquitetura técnica inicial

- Frontend: manter TanStack Start/React existente; não redesenhar a interface sem necessidade.
- API: endpoints próprios para criar job, consultar estado, listar cortes e baixar/exportar.
- Worker: processo separado para tarefas pesadas de FFmpeg; não executar renderização longa dentro de uma requisição HTTP nem no navegador.
- Armazenamento: object storage compatível com S3 para originais, proxies e MP4s; banco para jobs, ativos, cortes, checkpoints e uso.
- Fila: jobs assíncronos com idempotência, retries limitados e estados explícitos.
- IA: camada substituível para transcrição e raciocínio editorial. O motor de seleção recebe evidências estruturadas; não depende de um único provedor.
- Observabilidade: logs por job/etapa, duração, custo, tentativas e erro sanitizado.

## Estratégia de custos

- Usar FFmpeg para edição/renderização; não pagar uma API de clipping por vídeo.
- Medir separadamente custo de transcrição, inferência, armazenamento, tráfego e CPU/GPU do worker.
- Começar com upload local e pipeline completo; adicionar ingestão de URL após validar uma fonte autorizada e economicamente sustentável.
- Não contratar serviço pago nem adicionar segredo de fornecedor sem decisão explícita.

## Critérios de aceite do MVP

- Um vídeo de teste com duração conhecida é processado do início ao fim.
- A seleção contém segmentos reais com começo/contexto e payoff, não blocos sequenciais arbitrários.
- Os candidatos cobrem a linha do tempo inteira e não se concentram apenas no começo.
- Cada corte tem início/fim válidos, sem duplicação relevante e dentro do limite de duração.
- O MP4 exportado reproduz exatamente o intervalo selecionado.
- O enquadramento vertical acompanha o assunto sem cortar rostos de forma indevida.
- MP4 horizontal preserva a composição original.
- A interface reproduz e baixa os arquivos finais.
- Um job interrompido pode ser retomado sem repetir etapas concluídas.
- Testes reais automatizados e manuais passam antes de marcar a etapa como concluída.

## Fases de implementação

1. **Desacoplar OpusClip — concluído no código:** removida a chamada à API e removido o endpoint server-side externo. A interface não promete mais gerar cortes por URL antes do motor próprio estar pronto.
2. **Exportação MP4 própria — primeira implementação:** o editor continua compondo os quadros localmente e agora converte a saída WebM temporária para MP4 com Mediabunny quando o navegador não grava MP4 diretamente. Foram adicionados testes para validações e cancelamento prévio; ainda falta teste real em navegadores/dispositivos.
3. **Acesso de testes para processamento — corrigido no código:** os endpoints de transcrição e seleção usam a sessão privada temporária, sem exigir login Supabase definitivo. A configuração de `CORTA_PRIVATE_TEST_SECRET` continua obrigatória no ambiente de preview.
4. **Diversidade temporal da seleção — implementada no código:** após a IA propor candidatos, o backend reserva vagas por regiões da linha do tempo e preenche as restantes por pontuação. A resposta é ordenada cronologicamente. Testes unitários cobrem distribuição no começo, meio e fim; ainda depende da execução verde da CI e validação com vídeos reais.
5. Consolidar o pipeline próprio de vídeo enviado: ingestão, job, evidências, seleção e renderização com worker/FFmpeg onde necessário.
6. Implementar armazenamento e worker assíncrono com retomada.
7. Melhorar a seleção editorial com avaliação de gancho/setup/payoff e cobertura integral.
8. Implementar rastreamento de assunto e crop 9:16 automático.
9. Substituir o gateway de IA da Lovable por um provedor configurável e independente, medindo custo por minuto antes de comercialização.
10. Implementar ingestão de YouTube por caminho autorizado, sem contornar controles da plataforma.
11. Testar custo por minuto, limites, concorrência e qualidade antes de preparar comercialização.

## Regra de execução

Trabalhar a partir do estado comprovado do branch. Não repetir etapas concluídas, não alterar Lovable para implementar código (Lovable é somente preview), não configurar login/usuários de produção antes da validação funcional e não declarar etapa concluída sem evidência de teste.
