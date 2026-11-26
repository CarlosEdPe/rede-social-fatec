import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync,mkdirSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { communityReportSql,monthlyReportSql,memberReportSql } from '../src/report-queries.js';
const db=new DatabaseSync(':memory:');
for(const file of readdirSync('migrations').filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync('migrations/'+file,'utf8'));
db.exec(`INSERT INTO users(name,email,password) VALUES('Pessoa fictícia','exemplo@aluno.cps.sp.gov.br','conta-desabilitada');
INSERT INTO comunidades(nome,slug,status) VALUES('Banco de Dados','bd','ativo'),('Sem atividade','vazia','ativo');
BEGIN`);
const post=db.prepare("INSERT INTO postagens(user_id,comunidade_id,created_at) VALUES(1,1,?)");
for(let i=0;i<5000;i++)post.run(i%2?'2026-02-10 10:00:00':'2026-01-10 10:00:00');
const comment=db.prepare('INSERT INTO comentarios(postagem_id,user_id,conteudo) VALUES(?,1,?)');
for(let i=0;i<50000;i++)comment.run(i%5000+1,'Comentário sintético '+i);
db.exec('COMMIT');
const sql='SELECT id,conteudo FROM comentarios WHERE postagem_id=? ORDER BY id DESC LIMIT 10';
const plan=()=>db.prepare('EXPLAIN QUERY PLAN '+sql).all(2500);
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function timeReads(){const stmt=db.prepare(sql);stmt.all(2500);const times=[];for(let r=0;r<31;r++){const start=performance.now();stmt.all(2500);times.push(performance.now()-start);}return median(times);}
function timeWrites(){const times=[];for(let r=0;r<9;r++){db.exec('BEGIN');const start=performance.now();for(let i=0;i<1000;i++)comment.run(i%5000+1,'Inserção reversível');times.push(performance.now()-start);db.exec('ROLLBACK');}return median(times);}
db.exec('DROP INDEX comments_post');
const before={plan:plan(),median_read_ms:timeReads(),median_1000_inserts_ms:timeWrites(),rows:db.prepare(sql).all(2500)};
db.exec('CREATE INDEX comments_post ON comentarios(postagem_id,id DESC)');
const after={plan:plan(),median_read_ms:timeReads(),median_1000_inserts_ms:timeWrites(),rows:db.prepare(sql).all(2500)};
assert.deepEqual(before.rows,after.rows);delete before.rows;delete after.rows;
const args=['2026-01-01 00:00:00','2026-03-01 00:00:00'];
const report={date:'2026-11-26',environment:'Node SQLite em memória; 5.000 publicações e 50.000 comentários sintéticos; sem rede/produção',method:'31 leituras (mediana) e 9 lotes de 1.000 inserções revertidas; somente comments_post difere; sem medir disco, D1 ou latência HTTP',sql,before,after,report_plans:{community:db.prepare('EXPLAIN QUERY PLAN '+communityReportSql).all(...args),monthly:db.prepare('EXPLAIN QUERY PLAN '+monthlyReportSql).all(...args,0),people:db.prepare('EXPLAIN QUERY PLAN '+memberReportSql).all(...args,0)},results:{communities:db.prepare(communityReportSql).all(...args),months:db.prepare(monthlyReportSql).all(...args,0),people:db.prepare(memberReportSql).all(...args,0)},foreign_key_check:db.prepare('PRAGMA foreign_key_check').all()};
mkdirSync('docs/evidence',{recursive:true});writeFileSync('docs/evidence/sqlite-performance.json',JSON.stringify(report,null,2));
writeFileSync('docs/evidence/report-queries.sql',`-- Parâmetros: início inclusivo, fim exclusivo em UTC; mínimo apenas nas duas últimas consultas.\n${communityReportSql};\n\n${monthlyReportSql};\n\n${memberReportSql};\n`);
console.log(JSON.stringify({before,after,results:report.results},null,2));db.close();
