# SQL consolidado do projeto

[Baixar rede-social-fatec.sql](rede-social-fatec.sql)

O arquivo reúne as três migrações versionadas e o catálogo inicial em um único script SQLite/Cloudflare D1. Inclui as 20 tabelas, chaves estrangeiras, restrições, índices, o curso ADS e a comunidade oficial inicial.

É uma cópia da estrutura do projeto para estudo e importação em banco vazio. Não é um backup dos dados de produção e não contém contas, hashes de senhas, mensagens, sessões nem códigos de recuperação. O campo de hash de recuperação existe na estrutura, mas não possui registros.

Para reproduzir a geração e a validação:

```powershell
node scripts/export-schema.mjs
```

Para executar a aplicação com Wrangler, prefira o fluxo de migrações descrito no README principal. Não aplique o SQL consolidado e as migrações separadas no mesmo banco: ambos criam a mesma estrutura. Não importe este script em um banco já preenchido.

Os scripts MySQL/MariaDB com procedures e function estão em [academic/mysql](../academic/mysql/README.md). Eles usam outro dialeto e uma base didática separada.
