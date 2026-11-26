# Estado da publicação

Endereço: https://rede-social-fatec.carlosed-pe.workers.dev

Versão publicada: `4ff2be90-888c-4981-a9d2-e2943f008d47`.

## Configuração

- Worker: `rede-social-fatec`.
- D1: `rede-social-fatec-db`, binding `DB`.
- R2 privado: `rede-social-fatec-imagens`, classe Standard, binding `BUCKET`.
- Migrações: `0001_initial.sql`, `0002_recovery_codes.sql` e `0003_laravel_import_map.sql`.
- Catálogo inicial: curso ADS e comunidade oficial Avisos Gerais FATEC.
- Cadastro direto, sem confirmação por e-mail.
- Recuperação por código secreto de uso único; substituído a cada redefinição.
- Código armazenado somente como hash e exibido apenas na emissão.
- Regeneração de código e alteração do e-mail exigem a senha atual.
- Nenhum serviço de e-mail é necessário.

Os recursos novos foram preparados depois de confirmar que a instalação anterior estava sem usuários, publicações e mensagens. Em 25/11/2026, por solicitação do proprietário, os dados da versão Laravel foram importados do MySQL local. A origem foi lida e exportada sem alterações nos dados. O serviço MySQL, que estava desligado, foi iniciado temporariamente e encerrado normalmente após a exportação.

Foram migrados 205 registros: 9 usuários e 9 perfis, 7 comunidades, 45 participações, 12 publicações, 10 comentários, 47 curtidas, 12 mensagens, 8 avisos/notícias, 6 projetos, 19 vínculos de tecnologias, 6 interações de projetos, além de curso, tecnologias, denúncias e auditoria. Os IDs foram remapeados para preservar as referências e aproveitar o catálogo existente. As senhas das nove contas de demonstração foram preservadas, após conferir que correspondiam à senha padrão da origem, e convertidas para o formato de hash usado no Worker.

O D1 ocupou 253.952 bytes após a importação: aproximadamente 0,254 MB ou 0,000254 GB, incluindo tabelas, índices e o controle da migração. Não havia imagens referenciadas nos registros da origem; por isso, esta importação não acrescentou arquivos ao R2. Os arquivos locais não referenciados não foram publicados.

Os backups, a exportação de origem, o SQL aplicado e os códigos iniciais de recuperação ficam exclusivamente em `migration-private`, fora do ZIP e do Git. Quem consegue entrar pode gerar um código de recuperação próprio em Editar perfil, informando a senha atual.

## Verificação

Os 22 testes automatizados passaram, incluindo cadastro em produção sem serviço de e-mail, recuperação por código, bloqueio de reutilização, isolamento entre contas, revogação de sessões e a importação com colisões de IDs e repetição sem duplicatas, além das funcionalidades da rede social. Os testes adicionais cobrem consultas em lote, interações JSON com CSRF, restauração segura de formulários e autorização de imagens com ETag. O `PRAGMA foreign_key_check` no D1 não encontrou referências inválidas após a importação.

Após a migração, as nove contas de demonstração foram verificadas no site publicado: login com a senha preservada, perfil, feed, portfólio, comunidades, mensagens, avisos/notícias e permissões de moderação. As sessões usadas nessa verificação foram encerradas ao final. As gravações foram reabertas e `MAINTENANCE_MODE=false` ficou publicado.

Também foi executado um teste HTTP na publicação real: cadastro direto, emissão e uso do código, rejeição do código já utilizado, login com nova senha, imagem no R2, feed e portfólio. Apenas a conta fictícia criada pelo teste foi excluída ao término. As telas de cadastro e recuperação foram verificadas no navegador, sem erros no console.

O Worker e o banco anteriores foram removidos após a substituição. O bucket anterior foi removido somente depois de a consulta oficial confirmar zero objetos e tamanho de 0 B. O endereço anterior não é mais servido pela aplicação.

## Otimizações publicadas em 25/11/2026

Feed com comentários e compartilhamentos carregados em lote, consultas laterais agrupadas, curtidas e comentários assíncronos com preservação de rascunhos, imagens preparadas em WebP no navegador, erros junto aos campos e restauração dos dados não secretos. Os arquivos estáticos são atendidos diretamente pelo serviço de assets; as imagens continuam privadas, com ETag e autorização antes de responder 304. Smart Placement foi habilitado no Worker.

Na medição final do feed autenticado, a mediana de quatro requisições passou de 2.685,5 ms para 591,5 ms, redução aproximada de 78% no tempo até receber os cabeçalhos. Foram reduzidas de 20 para 10 as consultas SQL e de 20 para 6 as chamadas ao D1. Detalhes e limites da medição em `PERFORMANCE.md`. Nenhuma alteração de esquema ou reimportação de dados foi necessária.

O teste HTTP na publicação confirmou cadastro, recuperação, upload no R2, ETag/304 privado, curtida e comentário JSON, portfólio e exclusão apenas da conta temporária. O navegador local confirmou compressão e salvamento de uma imagem de 942 KB para 112 KB, atualização de comentários sem navegação, rascunho preservado ao curtir e formulário com campos preservados após erro.

As nove contas importadas foram verificadas novamente após a otimização, incluindo portfólio, comunidades, mensagens e permissões. O feed publicado também foi conferido no navegador, sem erros no console; a sessão de teste foi encerrada. A consulta final confirmou zero contas temporárias com o identificador usado pelo teste, zero membros órfãos e nenhum resultado no `PRAGMA foreign_key_check`.

## Relatórios e laboratório de Banco de Dados - 26/11/2026

Publicados `/relatorios` e `/relatorios.json`, autorizados somente a moderador/coordenador. Consultas parametrizadas implementam COUNT/SUM/AVG/MIN/MAX, preservação de zeros por LEFT JOIN/COALESCE, agrupamento por comunidade e mês e filtros HAVING. Não houve migração de esquema nem reimportação. O relatório lista até 100 linhas por tabela, com aviso de resultados adicionais e filtro de período em UTC de até 366 dias.

Logs técnicos agora usam uma lista fixa de campos com referência X-Request-ID; SQL, exceção bruta e formulário não são registrados. Novas auditorias aceitam metadados permitidos e não registram IP, preservando registros históricos.

Os 26 testes passaram. A validação remota confirmou HTML/JSON 403 para aluno e 200 para coordenação, sete comunidades, dez pessoas, filtro mínimo, data inválida 422, no-store e correlação. As dez pessoas incluem as contas existentes, sem criação de conta de teste nesta verificação. As sessões foram encerradas.

Procedures/functions e GRANTs foram implementados no módulo acadêmico MariaDB/PDO local, com base fictícia isolada; não fazem parte do runtime D1. Evidências, código e limites estão no documento final com foco em Banco de Dados. A revisão P1 danificada e os áudios não transcritos permanecem fora da cobertura verificável.
