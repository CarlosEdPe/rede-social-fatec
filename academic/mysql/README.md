# Laboratório de rotinas e privilégios

Este módulo complementa os relatórios publicados no D1. O servidor público continua usando JavaScript/SQLite; procedures e functions desta pasta são executadas no laboratório SQL por PHP/PDO, com dados fictícios da mesma área de negócio.

Verificado em 26/11/2026 com MariaDB 10.4.32 do XAMPP e driver PDO MySQL. A sintaxe usa recursos de rotinas MySQL/MariaDB; não foi executado teste em servidor Oracle MySQL. Nenhum banco Laravel ou dado pessoal é utilizado.

## Executar no Windows com XAMPP

Na raiz do projeto:

```powershell
./academic/mysql/run-local.ps1
```

O comando inicializa `.runtime/`, inicia uma instância somente em `127.0.0.1:3308`, executa as verificações e encerra o servidor. Se a porta estiver ocupada, ele interrompe sem reutilizar outro servidor. Não registra serviço Windows nem inicia o MySQL padrão do XAMPP. A pasta `.runtime` é local, ignorada pelo Git e excluída da distribuição.

Este laboratório local usa a conta administrativa sem senha gerada pela inicialização do XAMPP, vinculada ao loopback, apenas enquanto o teste está em execução. Não publique essa instância. A conta utilizada pelas consultas é outra: `fatec_relatorios`, com senha aleatória em memória, SELECT nas tabelas didáticas e EXECUTE nas três rotinas. Nenhuma senha é incluída nos resultados.

Em uma instância de laboratório já criada, configure `FATEC_MYSQL_DSN`, `FATEC_MYSQL_ADMIN` e `FATEC_MYSQL_PASSWORD` no ambiente e execute `php academic/mysql/verify.php`. Esse comando instala/atualiza somente o esquema `fatec_bd_didatico` e a conta didática identificada. Utilize uma instância de laboratório própria. O executor com DSN externo não encerra o servidor externo.

## Entregáveis e resultados

- `schema.sql`: DDL, chaves estrangeiras, índice e dados fictícios.
- `routines.sql`: duas procedures com parâmetros, GROUP BY/HAVING e function determinística.
- `verify.php`: chamadas reais por PDO com parâmetros vinculados e preparação emulada desativada.
- `docs/evidence/mysql-routines.json`: resultados, EXPLAIN e GRANTs, sem senha/hash de autenticação.

Testes: três publicações públicas, comunidade sem publicação igual a zero, dois meses distintos, HAVING mínimo 2 mantendo apenas janeiro, function de percentual igual a 75%, denominador zero tratado, período invertido rejeitado e INSERT negado à conta de relatórios. `SQL SECURITY INVOKER` impede que a rotina herde os privilégios administrativos de quem a criou.

As rotinas não são chamadas pelo Worker D1: são a demonstração executável PHP/PDO do projeto para os recursos do ambiente ensinado em aula. A documentação distingue essa execução local do site publicado. O aceite acadêmico dessa composição depende do professor.
