# Rede Social FATEC

Aplicação web acadêmica para comunicação entre estudantes da FATEC, com perfis, publicações, comunidades, mensagens e portfólios.

[Acessar a aplicação](https://rede-social-fatec.carlosed-pe.workers.dev/login) · [Executar localmente](#executar-localmente) · [Documentação do banco](docs/DOCUMENTACAO_BANCO_DE_DADOS.md)

## Funcionalidades

- Perfis de estudantes, publicações com imagens, comentários e curtidas.
- Comunidades, subcomunidades e mensagens.
- Portfólios de projetos, tecnologias, dúvidas e feedbacks.
- Moderação, auditoria e relatórios de atividade.

## Tecnologias e arquitetura

| Camada | Tecnologias |
| --- | --- |
| Aplicação e rotas | JavaScript e Cloudflare Workers |
| Interface | HTML, CSS e JavaScript |
| Banco de dados | Cloudflare D1 / SQLite e migrações SQL |
| Imagens | Cloudflare R2 |
| Laboratório complementar | MariaDB e PHP/PDO |

O laboratório MariaDB complementa o estudo de procedures e functions. Essas rotinas não são executadas pelo Worker D1.

## Destaques técnicos

- Modelagem relacional com chaves, restrições e integridade referencial.
- Relatórios com agregações, JOINs, GROUP BY e HAVING.
- Consultas em lote no feed e redução de imagens no navegador.
- Testes de fluxos, permissões, privacidade e recuperação de contas.

As medições de desempenho, o método e suas limitações estão em [PERFORMANCE.md](PERFORMANCE.md).

## Executar localmente

Requer Node.js 22.13 ou superior, em versão suportada pelo Wrangler, e npm.

```powershell
npm ci
npm run db:local
npx wrangler d1 execute DB --local --file seeds/catalog.sql
npm run dev
```

Abra o endereço exibido no terminal, geralmente http://127.0.0.1:8787. Use dados fictícios no ambiente local.

## Validação

```powershell
npm test
npm run check
npm run build
```

O comando de build simula a publicação. Para o teste HTTP local, mantenha o Wrangler aberto e execute `node scripts/smoke-local.mjs`.

## Estrutura

- `src/`: rotas, contas, regras da aplicação e telas.
- `public/assets/`: estilos, scripts e processamento de imagens.
- `migrations/`: esquema de banco versionado.
- `tests/`: testes da aplicação.
- `scripts/`: verificação, importação e medições.
- `docs/` e `academic/`: documentação técnica e laboratório de banco de dados.

## Documentação

| Material | Conteúdo |
| --- | --- |
| [Banco de dados](docs/DOCUMENTACAO_BANCO_DE_DADOS.md) | Modelagem, consultas SQL e evidências acadêmicas |
| [SQL consolidado](database/README.md) | Esquema e instruções de importação |
| [Desempenho](PERFORMANCE.md) | Medições e limites dos resultados |
| [Publicação](DEPLOYMENT.md) | Configuração e verificações registradas |
| [Laboratório MariaDB](academic/mysql/README.md) | Procedures, functions e acesso com PHP/PDO |

As evidências e orientações técnicas refletem o contexto descrito em cada documento. Não inclua credenciais, arquivos de ambiente ou dados pessoais no repositório.

## Equipe

Carlos Eduardo Pereira, Carlos Rodrigo Simão e Emily Sophie De pietro.
