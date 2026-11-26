<?php
// CLI only. Admin credentials remain in environment; never printed or saved.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$dsn = getenv('FATEC_MYSQL_DSN') ?: 'mysql:host=127.0.0.1;port=3308;charset=utf8mb4';
$admin = new PDO($dsn, getenv('FATEC_MYSQL_ADMIN') ?: 'root', getenv('FATEC_MYSQL_PASSWORD') ?: '', [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES=>false]);
$admin->exec(file_get_contents(__DIR__.'/schema.sql'));
$admin->exec('USE fatec_bd_didatico');
$routineSql = preg_replace('/^DELIMITER.*$/m', '', file_get_contents(__DIR__.'/routines.sql'));
// USE belongs to schema.sql; each routine is sent as one complete statement.
$routineSql = preg_replace('/^USE fatec_bd_didatico;\s*/', '', $routineSql);
foreach (explode('//', $routineSql) as $statement) if (trim($statement) !== '') $admin->exec(trim($statement));
$password = bin2hex(random_bytes(24));
$account = "'fatec_relatorios'@'127.0.0.1'";
$admin->exec("CREATE USER IF NOT EXISTS $account IDENTIFIED BY ".$admin->quote($password));
$admin->exec("ALTER USER $account IDENTIFIED BY ".$admin->quote($password));
$admin->exec("REVOKE ALL PRIVILEGES, GRANT OPTION FROM $account");
$admin->exec("GRANT SELECT ON fatec_bd_didatico.* TO $account");
foreach (['PROCEDURE atividade_comunidades','PROCEDURE atividade_mensal','FUNCTION percentual_participacao'] as $routine) {
  $admin->exec("GRANT EXECUTE ON $routine TO $account");
}
$reader = new PDO($dsn, 'fatec_relatorios', $password, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
$reader->exec('USE fatec_bd_didatico');
function check(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function routine(PDO $db,string $name,array $args): array {
  // Name comes exclusively from this fixed allowlist, never from user input.
  check(in_array($name,['atividade_comunidades','atividade_mensal'],true),'Rotina nao permitida');
  $stmt=$db->prepare("CALL $name(?,?,?)"); $stmt->execute($args);
  $rows=$stmt->fetchAll(PDO::FETCH_ASSOC); while($stmt->nextRowset()){} $stmt->closeCursor();return $rows;
}
$args=['2026-01-01 00:00:00','2026-03-01 00:00:00',0];
$communities=routine($reader,'atividade_comunidades',$args);
check(count($communities)===2 && (int)$communities[0]['publicacoes']===3 && (int)$communities[1]['publicacoes']===0,'Contagem de comunidades incorreta');
$monthly=routine($reader,'atividade_mensal',$args);
check(count($monthly)===2 && (int)$monthly[0]['publicacoes']===2 && (int)$monthly[1]['publicacoes']===1,'Agrupamento mensal incorreto');
$filtered=routine($reader,'atividade_mensal',[$args[0],$args[1],2]);check(count($filtered)===1,'HAVING incorreto');
$stmt=$reader->prepare('SELECT percentual_participacao(?,?) percentual');$stmt->execute([3,4]);
$percentage=(float)$stmt->fetchColumn();$stmt->closeCursor();check($percentage===75.0,'Funcao incorreta');
$stmt->execute([3,0]);check((float)$stmt->fetchColumn()===0.0,'Divisao por zero');$stmt->closeCursor();
$rejected=false;try{routine($reader,'atividade_comunidades',[$args[1],$args[0],0]);}catch(PDOException $e){$rejected=$e->getCode()==='45000';}check($rejected,'Periodo invalido aceito');
$denied=false;try{$reader->exec("INSERT INTO usuarios VALUES(999,'Nao deve gravar')");}catch(PDOException $e){$denied=in_array((int)$e->errorInfo[1],[1142,1143],true);}check($denied,'Conta de relatorios conseguiu gravar');
$planStmt=$reader->prepare('EXPLAIN SELECT id FROM postagens WHERE comunidade_id=? AND created_at>=? AND created_at<?');
$planStmt->execute([1,$args[0],$args[1]]);$plan=$planStmt->fetchAll(PDO::FETCH_ASSOC);$planStmt->closeCursor();
$grants=$admin->query("SHOW GRANTS FOR $account")->fetchAll(PDO::FETCH_COLUMN);
// SHOW GRANTS may include authentication hash: redact it before writing evidence.
$grants=array_map(fn($g)=>preg_replace('/IDENTIFIED BY PASSWORD.*$/','[autenticacao omitida]',$g),$grants);
$result=['server'=>$admin->getAttribute(PDO::ATTR_SERVER_VERSION),'driver'=>'PDO MySQL, emulacao desativada','schema'=>'fatec_bd_didatico','communities'=>$communities,'monthly'=>$monthly,'having_min_2'=>$filtered,'percentage'=>$percentage,'zero_division'=>0,'invalid_period_rejected'=>$rejected,'write_denied'=>$denied,'explain'=>$plan,'grants'=>$grants];
$evidence=dirname(__DIR__,2).'/docs/evidence/mysql-routines.json';
if (!is_dir(dirname($evidence))) mkdir(dirname($evidence),0777,true);
file_put_contents($evidence,json_encode($result,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE));
echo json_encode($result,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE).PHP_EOL;
