# Rede Social FATEC

Projeto acadêmico de rede social para estudantes da FATEC. Reúne feed, comunidades, mensagens e portfólios em uma aplicação web, com moderação e relatórios de atividade.

[Acessar a aplicação](https://rede-social-fatec.carlosed-pe.workers.dev/login) · [Rodar localmente](#rodar-localmente) · [Documentação do banco](docs/DOCUMENTACAO_BANCO_DE_DADOS.md)

**Equipe:** Carlos Eduardo Pereira, Carlos Rodrigo Simão e Emily Sophie De pietro.

## Arquitetura

| Componente | Responsabilidade |
| --- | --- |
| JavaScript e Cloudflare Workers | Rotas da aplicação e páginas HTML |
| Cloudflare D1 (SQLite) | Usuários, publicações, comunidades, mensagens, projetos e sessões |
| Cloudflare R2 | Armazenamento privado de fotos, capas e imagens |

O [SQL consolidado](database/rede-social-fatec.sql) contém o esquema e o catálogo inicial, sem dados de produção. Consulte as [instruções de importação](database/README.md).

## Acesso sem e-mail

O cadastro usa nome, e-mail institucional, RA, curso e senha. O acesso é liberado diretamente, sem envio de confirmação. O endereço institucional é usado como identificador; sua titularidade não é verificada por e-mail.

Ao criar a conta, o usuário recebe um código secreto de recuperação. Ele aparece somente nessa resposta e deve ser guardado. O banco armazena apenas o hash do código.

Em **Esqueceu a senha?**, é necessário informar e-mail ou RA, o código secreto e a nova senha. O código é usado uma única vez, todas as sessões da conta são encerradas e um código substituto é apresentado. Saber apenas o e-mail ou RA não permite trocar a senha.

Quem ainda consegue entrar pode gerar outro código em **Editar perfil**, confirmando a senha atual. Se perder a senha e o código, precisa procurar a coordenação para verificação de identidade. Não existe redefinição pública sem prova de acesso.

Alterar o e-mail de login também exige a senha atual. Não é necessário configurar Resend, domínio remetente ou serviço de e-mails.

## Funcionalidades

- **Contas e perfis:** cadastro, acesso por e-mail institucional ou RA, recuperação por código, edição e exclusão de conta, fotos e controle de visibilidade.
- **Feed:** publicações com imagens, comentários, curtidas, compartilhamentos e denúncias.
- **Comunidades e mensagens:** comunidades e subcomunidades com aprovação, conversas com respostas e indicação de leitura.
- **Vida acadêmica:** portfólio, tecnologias, dúvidas, feedbacks, avisos e notícias.
- **Moderação:** permissões de coordenação, auditoria e relatórios de atividade.

O cadastro público sempre cria um aluno. Moderação e coordenação têm permissões verificadas no servidor. Formulários usam CSRF, cookies HttpOnly/SameSite, consultas parametrizadas, validação de imagens e limites de tentativas.

## Desempenho e interação

O feed busca comentários e compartilhamentos em lote e agrupa as consultas das barras laterais. Curtidas e comentários atualizam somente a publicação, preservando a rolagem e os demais rascunhos. Sem JavaScript, os formulários continuam funcionando com navegação normal.

Fotos JPEG, PNG e WebP podem ser reduzidas antes do envio: foto de perfil até 512 pixels no maior lado; capas e publicações até 1.600 pixels. O navegador usa WebP quando há suporte e vantagem de tamanho ou necessidade de redimensionar. Os limites de upload do servidor continuam sendo 2 MB para foto de perfil e 4 MB para capa ou publicação. A conversão ocorre no aparelho do usuário.

Erros aparecem no formulário e junto ao campo identificado. Os dados não secretos são preservados; senhas e arquivos não são devolvidos no HTML. Imagens no R2 exigem autorização em cada requisição e usam ETag privado. Assets estáticos são servidos diretamente pela Cloudflare, e o Worker usa Smart Placement.

Veja `PERFORMANCE.md` para a comparação medida antes e depois.

## Rodar localmente

Requer Node.js 22.13 ou superior, preferencialmente uma versão LTS suportada pelo Wrangler, e npm.

```powershell
npm ci
npm run db:local
npx wrangler d1 execute DB --local --file seeds/catalog.sql
npm run dev
```

Abra o endereço mostrado, geralmente http://127.0.0.1:8787. O fluxo de cadastro e recuperação local é o mesmo da produção, sem e-mail. Não há contas nem senhas predefinidas. D1 e R2 locais ficam em `.wrangler/state` e não acessam os dados de produção.

Para dar o papel de coordenação a uma conta local já criada:

```powershell
npx wrangler d1 execute DB --local --command "UPDATE users SET tipo='coordenador' WHERE email='seu-email@aluno.cps.sp.gov.br';"
```

## Publicar alterações

O arquivo `wrangler.jsonc` deste repositório é um modelo sem o identificador da conta e com o ID do banco preenchido por zeros. Para publicar uma instância própria, crie seu D1/R2, informe o ID real do seu banco e ajuste os nomes dos recursos na sua conta Cloudflare. A cópia pública não altera a configuração da instância já publicada.

```powershell
npx wrangler login
npm test
npm run check
npm run db:remote
npm run build
npm run deploy
```

`build` simula a publicação sem alterar o site. `deploy` publica a aplicação. O destino é Workers com Static Assets, dentro de Workers & Pages, e não o upload estático do Pages.

Recursos desta instalação: Worker `rede-social-fatec`, banco `rede-social-fatec-db`, bucket privado `rede-social-fatec-imagens`. O bucket usa classe Standard. A cobrança depende das franquias e do uso dos serviços da Cloudflare.

Para configurar a primeira conta da coordenação, cadastre-a normalmente e depois atribua o papel no D1 remoto:

```powershell
npx wrangler d1 execute DB --remote --command "UPDATE users SET tipo='coordenador' WHERE email='seu-email@aluno.cps.sp.gov.br';"
```

O comando deve ser executado apenas pelo proprietário da aplicação. Não torna outros usuários administradores automaticamente.

## Migração de uma origem Laravel

A instância publicada já recebeu os 9 usuários, perfis e conteúdos da versão Laravel, conforme solicitado pelo proprietário. As senhas das contas de demonstração foram preservadas após validação contra a origem. Os detalhes e o tamanho estão em `DEPLOYMENT.md`.

Para outras instalações, o conversor offline simples aceita SQLite, abre a origem somente para leitura e gera SQL para importar num D1 vazio, com todas as migrações aplicadas e antes do catálogo inicial:

```powershell
node scripts/import-laravel.mjs "C:/caminho/database/database.sqlite"
```

O conversor mantém IDs e referências. Senhas PHP não são reutilizadas. Um arquivo privado `.recovery-codes.json` é criado ao lado do SQL com os códigos iniciais das contas importadas. A coordenação deve entregar cada código somente à pessoa titular, após verificar sua identidade. A pessoa usa o fluxo de recuperação para definir sua senha e recebe um código substituto.

Não publique o SQL nem os códigos; ambos contêm dados privados. O diretório `migration-private` é ignorado pelo Git. Não execute dumps MySQL diretamente no D1.

O planejador `scripts/plan-laravel-import.mjs` aceita uma exportação JSON das tabelas Laravel e um backup SQL do D1. Ele remapeia IDs, mantém contas existentes, reutiliza o catálogo e registra o mapeamento para evitar duplicatas. Antes de usá-lo, aplique as migrações, mantenha um backup e bloqueie temporariamente gravações com `MAINTENANCE_MODE=true`. Valide o plano localmente antes da execução remota e reabra as gravações ao concluir. A senha padrão de demonstração só é convertida quando o exportador confirma que ela corresponde ao hash da origem; outras contas recebem códigos privados de recuperação, sem redefinição pública de senha.

As imagens devem ser copiadas para R2 mantendo as chaves relativas de `avatar`, `capa` e `imagem`. Não envie arquivos `.env`, sessões, logs ou configurações da aplicação PHP para o bucket.

## Estrutura e validação

- `src/index.js`: entrada do Worker e rotas.
- `src/accounts.js`: cadastro, login, senhas, recuperação e perfil.
- `src/core.js`: banco, sessões, segurança e uploads.
- `src/social.js`: funcionalidades da rede social e moderação.
- `src/views.js`: telas HTML em português.
- `migrations/`: esquema D1 versionado; não editar migrações já aplicadas.
- `scripts/`: checagem, conversor e teste HTTP local.
- `tests/`: fluxos, permissões, privacidade e códigos de recuperação.

Os testes usam o mesmo Worker com SQLite real e adaptadores D1/R2. Com o Wrangler local aberto, execute `node scripts/smoke-local.mjs` para testar cadastro, upload, feed, portfólio e exclusão de uma conta fictícia local.

Veja `DEPLOYMENT.md` para o estado da publicação.

## Banco de dados e conteúdos das aulas

A documentação principal da disciplina está em `docs/DOCUMENTACAO_BANCO_DE_DADOS.md`, com PDF final em `output/pdf/Documentacao_Final_Banco_de_Dados_Rede_Social_FATEC.pdf`.

O menu **Relatórios** permite à moderação/coordenação consultar resumos por comunidade, comunidade/mês e pessoa, com COUNT/SUM/AVG/MIN/MAX, LEFT JOIN, GROUP BY múltiplo, HAVING e exportação JSON. O período é em UTC, limitado a 366 dias. O mínimo de publicações filtra as tabelas mensal e de pessoas; o resumo preserva comunidades sem atividade. Cada tabela retorna até 100 linhas e avisa se houver mais resultados.

```powershell
node scripts/database-evidence.mjs
./academic/mysql/run-local.ps1
node scripts/verify-database-deployment.mjs --allow-remote
```

O primeiro comando gera planos e comparação isolada de índice num SQLite em memória com 5.000 publicações e 50.000 comentários sintéticos. O segundo inicia, verifica e encerra uma instância MariaDB didática em localhost:3308, criando duas procedures, uma function e uma conta SELECT/EXECUTE chamada por PHP/PDO. Requer XAMPP ou ajuste do caminho `-XamppRoot`. O último verifica relatórios publicados com as contas importadas de demonstração e encerra as sessões.

Os testes remotos exigem identificadores e senha fornecidos por variáveis de ambiente: `FATEC_STUDENT_EMAIL`, `FATEC_ADMIN_EMAIL` e `FATEC_TEST_PASSWORD`. O benchmark utiliza `FATEC_TEST_EMAIL` e `FATEC_TEST_PASSWORD`. Nenhuma credencial é incluída no repositório. O planejador de importação exige `FATEC_DEMO_PASSWORD` para preservar uma senha de demonstração já validada na origem; sem essa variável, emite códigos de recuperação.

As rotinas armazenadas são executadas no laboratório complementar; não são chamadas pelo Worker D1. Consulte `academic/mysql/README.md` para regras, ambiente, privilégios e reprodução. Evidências sem segredos ficam em `docs/evidence/`. Logs técnicos utilizam campos permitidos e X-Request-ID; não incluem mensagens brutas de exceções, SQL ou formulário.
