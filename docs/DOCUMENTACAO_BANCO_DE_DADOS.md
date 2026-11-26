# Rede Social FATEC - Projeto final semestral

Documentação técnica com ênfase em Banco de Dados. Atualizada em 26/11/2026.

Alunos: Carlos Eduardo Pereira; Carlos Rodrigo Simão; Emily Sophie De pietro.

Sistema: https://rede-social-fatec.carlosed-pe.workers.dev/login

Repositório: https://github.com/CarlosEdPe/rede-social-fatec

Relatórios: https://rede-social-fatec.carlosed-pe.workers.dev/relatorios - acesso com papel de moderação ou coordenação.

As capturas deste documento são telas reais; as tabelas de ensaio identificam explicitamente os dados sintéticos.

## 1. Objetivo, escopo e requisitos

A Rede Social FATEC reúne comunicação e produção acadêmica: perfis, publicações, comunidades, mensagens, projetos e avisos. O banco relaciona essas entidades e permite consultar atividade sem perder integridade nem expor dados a pessoas sem permissão.

O trabalho implementa consultas avançadas, análise de desempenho e segurança em funcionalidades concretas. Os relatórios do site usam SQL no D1/SQLite. O laboratório complementar usa MariaDB/PHP/PDO para criar e chamar procedures/functions, recursos que não existem como rotinas armazenadas no D1. Não se apresenta uma função JavaScript como procedure de banco.

| Requisito | Implementação e verificação |
| --- | --- |
| Dados consistentes e relacionados | PK, FK, UNIQUE, NOT NULL, CHECK e exclusões CASCADE/SET NULL nas migrações. |
| Operações da rede social | INSERT, SELECT, UPDATE e DELETE com valores vinculados e autorização por autoria/papel. |
| Resumos por comunidade | COUNT, SUM, AVG, MIN e MAX, preservando comunidades com zero publicações. |
| Relatório por mês e comunidade | GROUP BY por múltiplas colunas; WHERE seleciona linhas e HAVING filtra os grupos. |
| Relatório por pessoa | LEFT JOIN conserva pessoas sem atividade; mínimo de publicações aplicado por HAVING. |
| Performance demonstrável | EXPLAIN QUERY PLAN das consultas reais e comparação isolada de um índice, incluindo custo de escrita. |
| Rotinas armazenadas | Duas procedures e uma function executadas via PDO no laboratório MySQL/MariaDB. |
| Segurança e rastreabilidade | Prepared statements, validação, escape, sessão, CSRF, logs com correlação e dados permitidos. |
| Privilégios mínimos | Conta SQL didática limitada a SELECT/EXECUTE, com teste que comprova INSERT negado. |

## 2. Arquitetura e ambientes

No ambiente publicado, o navegador envia a requisição ao Worker, que verifica sessão, papel e filtros. As consultas parametrizadas são executadas no D1 e o resultado vira HTML ou JSON. As imagens ficam no R2 privado. CSS/JavaScript são atendidos como assets estáticos. Os relatórios usam três consultas agrupadas por DB.batch, com datas limitadas a até 366 dias e até 100 linhas por tabela; resultados adicionais geram um aviso de refinamento.

No laboratório complementar, o cliente PHP/PDO chama o servidor MariaDB em localhost. Há um esquema próprio com dados fictícios e uma conta de leitura. O teste prepara a base, instala as rotinas, chama CALL e SELECT function, confere os resultados e demonstra as restrições. O servidor temporário é encerrado ao terminar. Os dados de produção não são copiados para esse ambiente.

```mermaid
flowchart LR
 N[Navegador] --> W[Worker]
 W --> D[D1 SQLite]
 W --> R[R2 privado]
 P[Cliente PHP PDO local] --> M[MariaDB local]
```

| Ambiente | Tecnologia | Finalidade |
| --- | --- | --- |
| Site publicado | Workers JavaScript + D1 SQLite + R2 | Rede social e relatórios usados pela coordenação. |
| Laboratório de rotinas | MariaDB 10.4.32 + PDO MySQL | Procedures/functions, EXPLAIN e privilégios SQL. |
| Ensaio de índice | SQLite real em memória pelo Node | Comparação controlada antes/depois sem alterar produção. |

O banco D1 publicado não recebeu alteração de esquema para esses relatórios: os índices e tabelas existentes já atendem às consultas. O laboratório usa esquema complementar reduzido, documentado em academic/mysql/schema.sql. A sintaxe das rotinas foi testada no MariaDB instalado; não se afirma execução em servidor Oracle MySQL.

## 3. Modelo relacional e integridade

A modelagem separa dados de autenticação (users), perfil acadêmico (perfis/cursos), interação social, comunicação e portfólio. Relações muitos-para-muitos usam tabelas associativas com pares únicos. Isso evita listas de IDs em colunas e duplicação de participações ou tecnologias.

```mermaid
erDiagram
 users ||--o| perfis : possui
 users ||--o{ membros_comunidade : participa
 comunidades ||--o{ membros_comunidade : possui
 users ||--o{ postagens : publica
 comunidades |o--o{ postagens : agrupa
 postagens ||--o{ comentarios : recebe
 projetos ||--o{ projeto_tecnologias : utiliza
 tecnologias ||--o{ projeto_tecnologias : classifica
```

| Tabela ou conjunto | Chave e regra principal |
| --- | --- |
| users | PK id, e-mail único sem distinção de maiúsculas; papel restrito por CHECK. |
| perfis / cursos | user_id único em perfis, RA único, curso_id com SET NULL se curso removido. |
| comunidades | slug único, parent_id autorreferente, status restrito; hierarquia por FK. |
| membros_comunidade | FKs para comunidade/usuário e UNIQUE(comunidade_id,user_id). |
| postagens | Autor obrigatório, comunidade e original compartilhado opcionais. |
| comentarios | FK para postagem/autor e comentário pai opcional. |
| reacoes | UNIQUE(postagem_id,user_id,tipo) impede curtida duplicada. |
| mensagens | FKs remetente/destinatário, resposta opcional e CHECK impedindo autoenvio. |
| projetos / tecnologias | Ligação N:N por projeto_tecnologias, com par único. |
| projeto_interacoes | FK projeto/autor, resposta por parent_id e tipo feedback/duvida. |
| conteudos_campus | Autor, título, conteúdo e tipo limitado a aviso/noticia. |
| denuncias / logs_auditoria | Registro de análise e rastreabilidade de decisões. |
| web_sessions / account_tokens / rate_limits | Sessões, tokens legados e limites de tentativas com expiração. |
| laravel_import_map | Referência entre IDs antigos/novos para importação repetível. |

No esquema, exclusão de usuário elimina dependentes pessoais por CASCADE; referências opcionais podem usar SET NULL. Registros polimórficos de denúncias/auditoria guardam tipo e ID, sem FK universal para todo alvo: sua validade depende da lógica da aplicação. Não se afirma que todas as referências desse tipo sejam protegidas por FK.

Exemplo real de restrições:

```sql
CREATE TABLE membros_comunidade (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 comunidade_id INTEGER NOT NULL REFERENCES comunidades(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 papel TEXT NOT NULL DEFAULT 'membro',
 aprovado_em TEXT DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(comunidade_id,user_id)
);
```

O esquema completo está nas migrações 0001, 0002 e 0003. A origem Laravel foi importada anteriormente com remapeamento de IDs: 205 registros, incluindo nove usuários, perfis, comunidades, publicações, comentários, curtidas, mensagens e projetos. O tamanho de 253.952 bytes é a medição histórica logo após aquela importação, não uma promessa de tamanho atual.

## 4. Consultas avançadas

O painel Relatórios disponibiliza três tabelas com filtros de datas. A contagem por comunidade inclui as comunidades ativas sem publicação. Comentários e curtidas são pré-agregados por postagem antes do JOIN: ligar diretamente três comentários a duas curtidas geraria seis linhas e inflaria a soma. O teste automatizado verifica que as quantidades não são multiplicadas.

COUNT(p.id) ignora o NULL produzido pelo LEFT JOIN, enquanto COUNT(*) contaria a linha preservada. SUM acumula os totais; COALESCE transforma agregações sem dados em zero. AVG considera também publicações sem comentários, representadas por zero, mas não cria uma publicação fictícia na comunidade vazia. MIN/MAX mostram o menor/maior número de comentários por publicação do período.

```sql
WITH selected_posts AS (
  SELECT id,comunidade_id FROM postagens
  WHERE created_at>=? AND created_at<? AND visibilidade='publica'
), comment_totals AS (
  SELECT cm.postagem_id,COUNT(*) total FROM comentarios cm
  JOIN selected_posts p ON p.id=cm.postagem_id GROUP BY cm.postagem_id
), reaction_totals AS (
  SELECT r.postagem_id,COUNT(*) total FROM reacoes r
  JOIN selected_posts p ON p.id=r.postagem_id WHERE r.tipo='curtida' GROUP BY r.postagem_id
), members AS (
  SELECT comunidade_id,COUNT(*) total FROM membros_comunidade GROUP BY comunidade_id
)
SELECT co.id,co.nome,COALESCE(m.total,0) membros,COUNT(p.id) publicacoes,
 COALESCE(SUM(cm.total),0) comentarios,COALESCE(SUM(r.total),0) curtidas,
 COALESCE(ROUND(AVG(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),2),0) media_comentarios,
 COALESCE(MIN(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),0) minimo_comentarios,
 COALESCE(MAX(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),0) maximo_comentarios
FROM comunidades co LEFT JOIN selected_posts p ON p.comunidade_id=co.id
LEFT JOIN comment_totals cm ON cm.postagem_id=p.id
LEFT JOIN reaction_totals r ON r.postagem_id=p.id
LEFT JOIN members m ON m.comunidade_id=co.id
WHERE co.status='ativo'
GROUP BY co.id,co.nome,m.total ORDER BY publicacoes DESC,co.id LIMIT 101;
```

Cada linha representa uma comunidade. Membros são a quantidade atual. Publicações são selecionadas pelo created_at em UTC. Comentários/curtidas são totais atuais dessas publicações, mesmo se a interação tiver ocorrido fora do período; por isso o relatório não deve ser interpretado como fluxo de comentários criados no mês.

O relatório mensal usa GROUP BY co.id, co.nome e mês, permitindo analisar duas comunidades no mesmo mês sem misturá-las. WHERE restringe status, visibilidade e período antes da agregação. HAVING COUNT(p.id)>=? restringe o resultado já agrupado, conforme o mínimo escolhido no formulário.

```sql
SELECT co.id,co.nome,strftime('%Y-%m',p.created_at) mes,
 COUNT(p.id) publicacoes,COUNT(DISTINCT p.user_id) autores
FROM comunidades co JOIN postagens p ON p.comunidade_id=co.id
WHERE co.status='ativo' AND p.visibilidade='publica' AND p.created_at>=? AND p.created_at<?
GROUP BY co.id,co.nome,strftime('%Y-%m',p.created_at)
HAVING COUNT(p.id)>=?
ORDER BY mes DESC,publicacoes DESC,co.id LIMIT 101;
```

O relatório por pessoa usa LEFT JOIN e MIN/MAX de created_at para indicar primeira e última publicação no período. As restrições de data ficam no ON, preservando a pessoa sem publicações. Com mínimo zero, essa pessoa aparece com contagem zero e datas nulas; a tela mostra um traço. Não há e-mails, RA, senhas ou mensagens privadas na exportação.

```sql
SELECT u.id,u.name,COUNT(p.id) publicacoes,
 MIN(p.created_at) primeira_publicacao,MAX(p.created_at) ultima_publicacao
FROM users u LEFT JOIN postagens p ON p.user_id=u.id
 AND p.created_at>=? AND p.created_at<? AND p.visibilidade='publica'
 AND (p.comunidade_id IS NULL OR EXISTS(SELECT 1 FROM comunidades co WHERE co.id=p.comunidade_id AND co.status='ativo'))
GROUP BY u.id,u.name HAVING COUNT(p.id)>=?
ORDER BY publicacoes DESC,u.id LIMIT 101;
```

As datas finais são inclusivas para o usuário e convertidas para limite exclusivo no dia seguinte. O teste cobre o último segundo do dia final, o primeiro instante do mês seguinte, datas impossíveis, período invertido, SQL indevido no mínimo e bloqueio de acesso de aluno à tela/exportação.

## 5. Resultados e capturas reais

![Relatórios publicados - captura real](evidence/relatorios-publicado.jpg)

A primeira captura mostra o painel publicado, conferido com a conta de demonstração da coordenação. A segunda mostra o teste local do filtro, com uma cópia de demonstração que pode ter contagens diferentes por conter testes locais. As imagens substituem os esquemas de telas genéricos da documentação anterior; não são montagens nem evidência de execução no servidor MySQL.

![Filtro HAVING - captura real local](evidence/relatorios-having-local.jpg)

Ao mudar o mínimo para 2, os grupos mensais com somente uma publicação desaparecem, enquanto o resumo de comunidades permanece completo. Isso demonstra a diferença entre um filtro de grupos e o filtro de linhas aplicado por WHERE.

| Resultado do ensaio sintético | Valor confirmado |
| --- | --- |
| Publicações da comunidade Banco de Dados | 5.000 |
| Comentários totais e média por publicação | 50.000 e 10 |
| Mínimo e máximo de comentários por publicação | 10 e 10 |
| Comunidade Sem atividade | Zero publicações, comentários e agregações normalizadas a zero. |
| Agrupamento comunidade/mês | Janeiro e fevereiro de 2026, 2.500 publicações por mês. |

O ensaio usa 5.000 publicações e 50.000 comentários fictícios. Ele prova o comportamento das consultas nesse cenário, sem inflar o banco real nem publicar massa de teste.

## 6. Índices e planos de execução

As migrações criam 14 índices explícitos: datas de postagens, autor, comunidade, comentários, membros, mensagens recebidas/enviadas, projetos, interações, tipo de conteúdo, status de comunidade e expirações. Também existem índices automáticos por UNIQUE/PK. O objetivo é atender filtros e JOINs usados de fato.

```sql
CREATE INDEX posts_date ON postagens(created_at DESC,id DESC);
CREATE INDEX posts_author ON postagens(user_id,created_at DESC);
CREATE INDEX posts_community ON postagens(comunidade_id,created_at DESC);
CREATE INDEX comments_post ON comentarios(postagem_id,id DESC);
CREATE INDEX messages_received
 ON mensagens(destinatario_id,lida_em,remetente_id);
```

O arquivo sqlite-performance.json contém EXPLAIN QUERY PLAN completo dos três relatórios. O planejador usa posts_community para filtrar comunidade e intervalo; comments_post para buscar comentários por postagem; e índices temporários/B-trees para determinados agrupamentos e ordenações. Uma B-tree temporária não é automaticamente um defeito: indica custo que precisa ser avaliado com o volume real.

Foi isolado o índice comments_post no banco em memória. A mesma consulta, com o mesmo conteúdo, foi executada sem o índice e após criá-lo. Trinta e uma leituras por condição produziram a mediana; nove lotes de mil inserções, revertidos, mediram custo de escrita. As linhas retornadas foram comparadas e permaneceram idênticas.

```sql
EXPLAIN QUERY PLAN
SELECT id,conteudo FROM comentarios
WHERE postagem_id=? ORDER BY id DESC LIMIT 10;
```

| Condição | Plano de acesso | Mediana leitura (ms) | Mil inserções (ms) |
| --- | --- | --- | --- |
| Sem comments_post | SCAN comentarios | 3,124 | 3,174 |
| Com comments_post | SEARCH USING INDEX comments_post | 0,010 | 4,963 |

O resultado não é latência do D1 em nuvem. É um ensaio local em memória, sem custo de disco/rede, sujeito a cache e variações da máquina. Serve para demonstrar seletividade e o custo de manutenção do índice. O ganho histórico do feed de 2.685,5 ms para 591,5 ms mediu uma mudança diferente: agrupamento de chamadas e consultas. Não se atribui aquele ganho exclusivamente a criar índices.

## 7. Procedures e functions executáveis

Para demonstrar os recursos da aula que dependem de MySQL, o projeto inclui academic/mysql. O esquema fatec_bd_didatico possui usuários, comunidades e postagens com FKs e índice. É inicializado numa instância MariaDB 10.4.32 do XAMPP, restrita ao loopback. A execução foi conferida com PDO MySQL e emulação de prepared statements desativada.

atividade_comunidades recebe início, fim exclusivo e mínimo; inclui comunidades sem atividade por LEFT JOIN e filtra contagens com HAVING. atividade_mensal agrupa por comunidade e mês. Ambas usam SQL SECURITY INVOKER, READS SQL DATA e rejeitam filtros inválidos com SIGNAL SQLSTATE 45000.

```sql
USE fatec_bd_didatico;
DELIMITER //
DROP PROCEDURE IF EXISTS atividade_comunidades //
CREATE PROCEDURE atividade_comunidades(IN p_inicio DATETIME, IN p_fim DATETIME, IN p_minimo INT)
SQL SECURITY INVOKER
READS SQL DATA
BEGIN
 IF p_inicio IS NULL OR p_fim IS NULL OR p_fim<=p_inicio
    OR DATEDIFF(p_fim,p_inicio)>366 OR p_minimo IS NULL OR p_minimo<0 THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Filtros invalidos';
 END IF;
 SELECT co.id,co.nome,COUNT(p.id) publicacoes,COUNT(DISTINCT p.user_id) autores
 FROM comunidades co LEFT JOIN postagens p ON p.comunidade_id=co.id
   AND p.created_at>=p_inicio AND p.created_at<p_fim AND p.visibilidade='publica'
 WHERE co.status='ativo'
 GROUP BY co.id,co.nome HAVING COUNT(p.id)>=p_minimo
 ORDER BY publicacoes DESC,co.id;
END //
DROP PROCEDURE IF EXISTS atividade_mensal //
CREATE PROCEDURE atividade_mensal(IN p_inicio DATETIME, IN p_fim DATETIME, IN p_minimo INT)
SQL SECURITY INVOKER
READS SQL DATA
BEGIN
 IF p_inicio IS NULL OR p_fim IS NULL OR p_fim<=p_inicio
    OR DATEDIFF(p_fim,p_inicio)>366 OR p_minimo IS NULL OR p_minimo<0 THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Filtros invalidos';
 END IF;
 SELECT co.id,co.nome,DATE_FORMAT(p.created_at,'%Y-%m') mes,COUNT(p.id) publicacoes
 FROM comunidades co JOIN postagens p ON p.comunidade_id=co.id
 WHERE co.status='ativo' AND p.visibilidade='publica' AND p.created_at>=p_inicio AND p.created_at<p_fim
 GROUP BY co.id,co.nome,DATE_FORMAT(p.created_at,'%Y-%m')
 HAVING COUNT(p.id)>=p_minimo ORDER BY mes,co.id;
END //
DROP FUNCTION IF EXISTS percentual_participacao //
CREATE FUNCTION percentual_participacao(p_parte INT,p_total INT)
RETURNS DECIMAL(10,2) DETERMINISTIC NO SQL SQL SECURITY INVOKER
RETURN CASE WHEN p_parte IS NULL OR p_total IS NULL OR p_total<=0 OR p_parte<0 THEN 0
 ELSE ROUND(p_parte*100.0/p_total,2) END //
DELIMITER ;

```

percentual_participacao recebe parte e total e retorna um único DECIMAL. É DETERMINISTIC e NO SQL: para a mesma entrada retorna o mesmo resultado sem consultar tabelas. Denominador zero, entradas nulas ou parte negativa retornam zero conforme a regra didática. A function é invocada em expressão SELECT, diferentemente da procedure chamada por CALL.

```php
function routine(PDO $db,string $name,array $args): array {
  // Name comes exclusively from this fixed allowlist, never from user input.
  check(in_array($name,['atividade_comunidades','atividade_mensal'],true),'Rotina nao permitida');
  $stmt=$db->prepare("CALL $name(?,?,?)"); $stmt->execute($args);
  $rows=$stmt->fetchAll(PDO::FETCH_ASSOC); while($stmt->nextRowset()){} $stmt->closeCursor();return $rows;
}
$rows=routine($reader,'atividade_comunidades',
  ['2026-01-01 00:00:00','2026-03-01 00:00:00',0]);
$stmt=$reader->prepare('SELECT percentual_participacao(?,?)');
$stmt->execute([3,4]);
```

O nome de rotina vem de uma lista fixa no código e não de conteúdo do usuário. Valores são vinculados por parâmetros. Depois de CALL, os result sets adicionais são consumidos e o cursor é fechado antes da próxima consulta.

| Teste PHP/PDO executado | Resultado |
| --- | --- |
| Servidor de laboratório | 10.4.32-MariaDB |
| Comunidade Banco de Dados | 3 publicações públicas e 2 autores |
| Comunidade sem atividade | 0 publicações e 0 autores |
| Agrupamento mensal | Janeiro 2 e fevereiro 1 |
| HAVING mínimo 2 | Somente janeiro |
| Function percentual_participacao(3,4) | 75% |
| Function com denominador zero | 0 |
| Período invertido | Rejeitado com SQLSTATE 45000 |
| INSERT pela conta de relatórios | Bloqueado |
| EXPLAIN | type=ref; key=posts_community_date; rows=4; Extra=Using where; Using index |

A demonstração comprova criação e chamada real das rotinas, tratamento de erro e permissões no laboratório. As rotinas SQL não são executadas no D1 nem chamadas pelo Worker público. O conteúdo MySQL está no mesmo projeto como módulo didático reproduzível; o aceite dessa composição pelo professor não pode ser presumido.

## 8. Segurança, transações e privilégios

O helper stmt usa DB.prepare(sql).bind(...args). Assim, dados de formulário não viram comandos SQL. Nomes dinâmicos de colunas/ordenações são selecionados de listas fixas. Os filtros de relatório validam data real, intervalo máximo e inteiro entre zero e cem mil. Validação não substitui vincular parâmetros.

```javascript
export const stmt = (c, sql, ...args) => c.env.DB.prepare(sql).bind(...args);
// O valor é vinculado separadamente da estrutura da consulta.
```

No HTML, esc converte &, <, >, aspas e apóstrofos. O teste submete tags script como conteúdo e confirma texto escapado. O fragmento de comentários é construído no servidor com esse escape antes da inserção por innerHTML; o contrato de não fornecer HTML bruto de usuário continua necessário. CSP restringe scripts à própria origem.

A autenticação compara PBKDF2-SHA-256 nativo com salt aleatório e 100.000 iterações. O ID de sessão é rotacionado após login e invalidado no logout. Cookie HttpOnly, SameSite=Lax e Secure em HTTPS; CSRF valida as mutações. Recuperação usa código secreto de uso único armazenado por hash; a troca revoga sessões. Isso implementa os princípios da aula em JavaScript, sem afirmar uso de password_hash/password_verify do PHP no Worker.

As operações relacionadas usam DB.batch para evitar persistência parcial em cadastros e alterações sensíveis. Os testes locais reproduzem transações com BEGIN/COMMIT/ROLLBACK. A recuperação verifica que apenas uma alteração consome o código. Os arquivos R2 exigem autorização na leitura e validação de tamanho/assinatura no upload; o banco guarda chaves de arquivos.

O log técnico agora contém somente evento de lista permitida, horário ISO, request_id, status e user_id. Não recebe mensagem bruta da exceção, SQL, formulário, parâmetros de URL ou cookie. A resposta traz X-Request-ID, e falhas internas mostram a mesma referência para rastreio. A auditoria de negócio aceita apenas status/decision limitados e request_id; novos registros não armazenam IP. Dados históricos já gravados não foram apagados.

```json
{"event":"request_failed","timestamp":"<horário ISO>","request_id":"<UUID>","status":500,"user_id":null}
```

No laboratório, fatec_relatorios recebe SELECT nas tabelas do esquema didático e EXECUTE nas três rotinas, sem INSERT/UPDATE/DELETE/DDL. A senha é aleatória e mantida em memória pelo teste. SHOW GRANTS é salvo com o trecho de autenticação removido. Uma tentativa real de INSERT é recusada. SQL SECURITY INVOKER impede executar as rotinas herdando privilégios administrativos.

No D1, o controle é pelo binding do Worker e pelos papéis da aplicação, não pelos GRANTs do MySQL. Uma conta de aluno não acessa relatórios; moderador/coordenador acessam. As permissões administrativas de tokens e usuários da conta Cloudflare dependem de configuração externa e não foram alteradas nem declaradas como auditadas. Privilégio mínimo foi demonstrado integralmente no laboratório SQL, com esse limite explícito para a infraestrutura de produção.

## 9. Validação, execução e entrega

Foram aprovados 26 testes automatizados do Worker, incluindo consultas sem multiplicação por JOIN, comunidades sem atividade, limite de período, HAVING, visibilidade, escape, autorização HTML/JSON, correlação e remoção de segredos. O teste de erro força uma exceção contendo SQL e senha fictícia e confirma que nenhum deles aparece na resposta ou no log.

A versão publicada 4ff2be90-888c-4981-a9d2-e2943f008d47 foi validada no D1 real: HTML e JSON retornaram 403 para aluno e 200 para coordenação, com sete comunidades e dez pessoas existentes. O filtro HAVING, data inválida 422, Cache-Control no-store e X-Request-ID foram confirmados. A sessão utilizada no navegador foi encerrada e não houve erro de console na conferência.

O comando de laboratório também foi executado de ponta a ponta: inicialização em porta própria, instalação das rotinas, testes por PDO, verificação de GRANTs e encerramento normal. O MySQL padrão da origem Laravel não foi iniciado nem modificado por esse laboratório.

```powershell
npm ci
npm test
npm run check
node scripts/database-evidence.mjs
./academic/mysql/run-local.ps1
```

Para executar o site local vazio, aplique as migrações e seeds/catalog.sql com Wrangler antes de npm run dev. A base local fica separada da produção; os dados de demonstração existentes no ambiente de verificação não fazem parte do catálogo vazio distribuído. Para acesso aos relatórios, uma conta local precisa receber papel de moderador/coordenador pelo administrador.

| Artefato | Conteúdo |
| --- | --- |
| src/report-queries.js | SQL utilizado de fato pelo painel publicado. |
| src/reports.js | Validação, autorização, apresentação e exportação. |
| docs/evidence/report-queries.sql | Cópia das consultas gerada pelo ensaio. |
| docs/evidence/sqlite-performance.json | Planos completos, comparação de índice e resultados sintéticos. |
| academic/mysql/schema.sql e routines.sql | Modelo didático, seeds, procedures/functions. |
| academic/mysql/verify.php e run-local.ps1 | Execução PDO e instância isolada reproduzível. |
| docs/evidence/mysql-routines.json | Resultados, EXPLAIN e GRANTs sem autenticação. |
| tests/reports.test.js | Testes de relatório e de logs/correlação. |

O pacote de entrega exclui node_modules, .wrangler, .runtime, dumps privados, tokens e códigos de recuperação. A submissão acadêmica solicitada é um único PDF; SQL e código relevantes estão incluídos neste documento. O pacote-fonte adicional é para consulta/reprodução e não substitui o PDF solicitado pela atividade.

## 10. Correspondência com os materiais e limites

| Material | Conteúdo demonstrado |
| --- | --- |
| Consultas avançadas | COUNT/SUM/AVG/MIN/MAX, NULL, JOIN/LEFT JOIN, aliases, GROUP BY múltiplo, WHERE/HAVING e relatórios com evidências. |
| Performance, procedures e functions | Índices, custo de escrita, planos SQLite/MySQL, comparação controlada e rotinas armazenadas chamadas por PDO no laboratório. |
| Segurança e boas práticas | Vinculação de parâmetros, validação, escape/XSS, CSP, sessão/hash, erros correlacionados, logs restritos e GRANTs verificados. |
| Revisão P1 fornecida | Arquivo danificado, sem trailer/xref válido; conteúdo não pôde ser verificado. |

Os exercícios de vendas foram adaptados ao domínio acadêmico: comunidades, publicações e participação substituem clientes, pedidos e produtos, preservando os padrões SQL. Não há módulo financeiro ou preço histórico, pois o projeto não registra vendas. Os áudios não foram transcritos e não foram usados como fonte técnica desta versão. Portanto, não se afirma cobertura dos conteúdos inacessíveis nem aprovação formal pelo professor.

Fontes internas: migrações e código do projeto; 26 testes; evidence/sqlite-performance.json; evidence/mysql-routines.json; histórico registrado em DEPLOYMENT.md e PERFORMANCE.md. Fontes didáticas: materiais de Consultas Avançadas; Performance, Procedures e Functions; Segurança e Boas Práticas, fornecidos pelo usuário. As evidências dos ensaios foram geradas em 26/11/2026.
