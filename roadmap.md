## Decisão de produto — testes funcionais sem login (03/12/2026)

- [x] Decisão confirmada pelo usuário: durante a etapa de testes funcionais, o Corta AI Studio não deverá exigir login nem cadastro.
- [ ] Adiar a ativação e os fluxos de autenticação de usuários até que o usuário conclua os testes de funcionamento e autorize essa etapa.
- [ ] Antes de liberar o uso sem conta, revisar no GitHub as rotas e telas que hoje dependem de sessão; não basta esconder a tela de login. Garantir que nenhuma chave privada seja exposta no cliente e que endpoints de IA/armazenamento tenham controles contra abuso compatíveis com o ambiente de teste.
- [ ] Preservar os testes unitários e a implementação existente de autenticação; não remover nem considerar a autenticação validada/concluída.
- [ ] Supabase permanece disponível para preparação do banco e serviços necessários, mas não criar tabelas/políticas sem desenho e necessidade definidos.
- [ ] Lovable permanece exclusivamente como visualização do preview. Todas as alterações de código e documentação devem ocorrer no GitHub.
- [ ] Não publicar, mesclar o PR nem alterar `main` sem autorização explícita.

