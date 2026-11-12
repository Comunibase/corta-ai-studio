## Etapa 6 — configuração Cloudflare R2 (preparação local; sem credenciais)
- [ ] Sem variáveis R2, confirmar que o servidor informa somente os nomes ausentes e não tenta conexão.
- [ ] Com variáveis válidas em ambiente de teste autorizado, confirmar que endpoint deriva do Account ID e usa o host `.r2.cloudflarestorage.com`.
- [ ] Confirmar que nenhuma rota, bundle de navegador, log ou mensagem de erro expõe Access Key ID ou Secret Access Key.
- [ ] Confirmar que endpoint arbitrário enviado pelo cliente não altera o destino R2.
- [ ] Confirmar que Access Key ID e Secret Access Key contendo caracteres de controle são rejeitadas antes de qualquer inicialização do cliente S3.
- [ ] Confirmar que URLs temporárias de upload/download usam HTTPS, não incluem credenciais embutidas e expiram dentro dos TTLs máximos (5 min upload; 2 min download).
- [ ] Confirmar que manifesto multipart rejeita partes ausentes, duplicadas, fora de ordem e ETags inválidas antes de concluir o upload.
- [ ] Após autenticação e autorização, testar bucket privado, upload simples/multipart, HEAD, download assinado, exclusão, abort multipart e limpeza por expiração.
- [ ] Testar concorrência/idempotência de cotas e isolamento entre duas contas distintas.
