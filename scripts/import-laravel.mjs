import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { makeRecoveryCode, recoveryHash } from '../src/accounts.js';

// Offline conversion only. Never connects to the existing application/database.
const [sourcePath, outputPath='migration-private/import.sql']=process.argv.slice(2);
if(!sourcePath){console.error('Uso: node scripts/import-laravel.mjs caminho/database.sqlite [arquivo-saida.sql]');process.exit(1);}
const source=new DatabaseSync(resolve(sourcePath),{readOnly:true});
const target=new DatabaseSync(':memory:');
for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())target.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
const tables=['users','cursos','perfis','comunidades','membros_comunidade','postagens','comentarios','reacoes','denuncias','logs_auditoria','mensagens','conteudos_campus','projetos','tecnologias','projeto_tecnologias','projeto_interacoes'];
const literal=value=>value==null?'NULL':typeof value==='number'?String(value):"'"+String(value).replaceAll("'","''")+"'";
const sql=['-- Dados privados: não publicar, versionar ou enviar este arquivo a terceiros.','-- Importar em D1 vazio, após a migração do esquema e ANTES do catálogo inicial.','PRAGMA defer_foreign_keys = ON;'];
let count=0;const recoveryCodes=[];
for(const table of tables){
  if(!source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;
  const targetColumns=new Set(target.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name));
  const sourceColumns=source.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name);
  const columns=sourceColumns.filter(name=>targetColumns.has(name));
  const sourceRows=source.prepare(`SELECT ${columns.map(n=>'"'+n+'"').join(',')} FROM "${table}" ORDER BY id`).all();
  if(table==='users'&&!columns.includes('recovery_code_hash'))columns.push('recovery_code_hash');
  for(const row of sourceRows){
    if(table==='users'){
      const code=makeRecoveryCode();row.password='needs-reset';row.recovery_code_hash=await recoveryHash(code);
      recoveryCodes.push({user_id:row.id,email:row.email,code});
    }
    const statement=`INSERT INTO "${table}" (${columns.map(n=>'"'+n+'"').join(',')}) VALUES (${columns.map(n=>literal(row[n])).join(',')});`;
    sql.push(statement);count++;
  }
}
// Validate the complete export with real SQLite constraints before writing it.
target.exec(sql.join('\n'));
const foreignKeyErrors=target.prepare('PRAGMA foreign_key_check').all();
if(foreignKeyErrors.length)throw new Error('A origem contém referências inválidas. Corrija antes de importar.');
const output=resolve(outputPath);mkdirSync(dirname(output),{recursive:true});writeFileSync(output,sql.join('\n')+'\n','utf8');
writeFileSync(output+'.recovery-codes.json',JSON.stringify(recoveryCodes,null,2),'utf8');
source.close();target.close();
console.log(`${count} registros convertidos. Arquivo: ${output}`);
console.log('Códigos de acesso salvos no arquivo privado .recovery-codes.json ao lado do SQL. Entregue cada código somente à pessoa titular após verificar sua identidade.');
console.log('Copie as imagens separadamente para o R2 mantendo as chaves relativas.');
