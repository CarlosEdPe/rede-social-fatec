import { DatabaseSync } from 'node:sqlite';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { resolve,dirname } from 'node:path';
import { passwordHash } from '../src/core.js';
import { makeRecoveryCode,recoveryHash } from '../src/accounts.js';

const [sourcePath,snapshotPath,outputPath='migration-private/laravel-import.sql']=process.argv.slice(2);
if(!sourcePath||!snapshotPath)throw new Error('Uso: node scripts/plan-laravel-import.mjs origem.json backup-d1.sql [saida.sql]');
const source=JSON.parse(readFileSync(sourcePath,'utf8'));
const db=new DatabaseSync(':memory:');db.exec(readFileSync(snapshotPath,'utf8'));
const sourceName='laravel-desktop';
const tables=['cursos','users','perfis','comunidades','membros_comunidade','postagens','comentarios','reacoes','denuncias','logs_auditoria','mensagens','conteudos_campus','projetos','tecnologias','projeto_tecnologias','projeto_interacoes'];
const fks={perfis:{user_id:'users',curso_id:'cursos'},comunidades:{criada_por:'users',parent_id:'comunidades'},membros_comunidade:{comunidade_id:'comunidades',user_id:'users'},postagens:{user_id:'users',comunidade_id:'comunidades',postagem_compartilhada_id:'postagens'},comentarios:{postagem_id:'postagens',user_id:'users',comentario_pai_id:'comentarios'},reacoes:{postagem_id:'postagens',user_id:'users'},denuncias:{denunciante_id:'users',analisada_por:'users'},logs_auditoria:{user_id:'users'},mensagens:{remetente_id:'users',destinatario_id:'users',reply_to_id:'mensagens'},conteudos_campus:{user_id:'users'},projetos:{user_id:'users'},projeto_tecnologias:{projeto_id:'projetos',tecnologia_id:'tecnologias'},projeto_interacoes:{projeto_id:'projetos',user_id:'users',parent_id:'projeto_interacoes'}};
const targetTypes={Postagem:'postagens',Comunidade:'comunidades',User:'users',Projeto:'projetos',Denuncia:'denuncias',ConteudoCampus:'conteudos_campus'};
const maps={},modes={},counts={},recoveryCodes=[];
const sql=['PRAGMA defer_foreign_keys = ON;'];
const literal=value=>value==null?'NULL':typeof value==='number'?String(value):typeof value==='boolean'?(value?'1':'0'):"'"+String(value).replaceAll("'","''")+"'";
function mapped(table,id){if(id==null)return null;const value=maps[table]?.get(Number(id));if(value==null)throw new Error(`Referência sem destino em ${table}, id ${id}.`);return value;}
for(const table of tables){
  maps[table]=new Map();modes[table]=new Map();counts[table]={source:(source[table]||[]).length,inserted:0,reused:0};
  let next=Math.max(Number(db.prepare(`SELECT COALESCE(MAX(id),0) n FROM "${table}"`).get().n),Number(db.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').get(table)?.seq||0));
  for(const row of source[table]||[]){
    let match=db.prepare('SELECT target_id FROM laravel_import_map WHERE source=? AND table_name=? AND source_id=?').get(sourceName,table,row.id);
    if(match){maps[table].set(row.id,match.target_id);modes[table].set(row.id,'prior');counts[table].reused++;continue;}
    if(table==='cursos')match=db.prepare('SELECT id FROM cursos WHERE sigla=?').get(row.sigla);
    if(table==='users'){
      match=db.prepare('SELECT id FROM users WHERE email=?').get(row.email);
      const profile=(source.perfis||[]).find(p=>p.user_id===row.id);
      const byRa=profile?db.prepare('SELECT user_id FROM perfis WHERE ra=?').get(profile.ra):null;
      if(byRa&&byRa.user_id!==match?.id)throw new Error('Conflito de RA com uma conta já existente. Nenhum dado foi importado.');
    }
    if(table==='perfis')match=db.prepare('SELECT id FROM perfis WHERE user_id=?').get(mapped('users',row.user_id));
    if(table==='comunidades')match=db.prepare('SELECT id,criada_por FROM comunidades WHERE slug=?').get(row.slug);
    if(table==='tecnologias')match=db.prepare('SELECT id FROM tecnologias WHERE slug=? OR nome=? LIMIT 1').get(row.slug,row.nome);
    if(table==='membros_comunidade')match=db.prepare('SELECT id FROM membros_comunidade WHERE comunidade_id=? AND user_id=?').get(mapped('comunidades',row.comunidade_id),mapped('users',row.user_id));
    if(table==='projeto_tecnologias')match=db.prepare('SELECT id FROM projeto_tecnologias WHERE projeto_id=? AND tecnologia_id=?').get(mapped('projetos',row.projeto_id),mapped('tecnologias',row.tecnologia_id));
    const id=match?.id??++next;maps[table].set(row.id,id);
    modes[table].set(row.id,match?(table==='comunidades'&&match.criada_por===null?'catalog':'existing'):'new');
    counts[table][match?'reused':'inserted']++;
  }
}
for(const table of tables){
  const columns=new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map(c=>c.name));
  for(const original of source[table]||[]){
    const mode=modes[table].get(original.id),id=mapped(table,original.id);
    if(mode==='prior')continue;
    if(mode==='new'||mode==='catalog'){
      const row=Object.fromEntries(Object.entries(original).filter(([key])=>columns.has(key)));row.id=id;
      for(const[column,parent]of Object.entries(fks[table]||{}))if(Object.hasOwn(row,column))row[column]=mapped(parent,row[column]);
      if(row.alvo_id!=null&&row.alvo_tipo){const target=targetTypes[row.alvo_tipo.split('\\').pop()];if(target&&maps[target]?.has(Number(row.alvo_id)))row.alvo_id=mapped(target,row.alvo_id);}
      if(table==='users'){
        const code=makeRecoveryCode();row.recovery_code_hash=await recoveryHash(code);
        const preserve=!!original._demo_password_matches&&!!process.env.FATEC_DEMO_PASSWORD;
        row.password=preserve?await passwordHash(process.env.FATEC_DEMO_PASSWORD):'needs-reset';
        recoveryCodes.push({user_id:id,email:row.email,code,password_preserved:preserve});
      }
      const fields=Object.keys(row);
      if(mode==='catalog')sql.push(`UPDATE "${table}" SET ${fields.filter(k=>k!=='id').map(k=>'"'+k+'"='+literal(row[k])).join(',')} WHERE id=${id};`);
      else sql.push(`INSERT INTO "${table}" (${fields.map(k=>'"'+k+'"').join(',')}) VALUES (${fields.map(k=>literal(row[k])).join(',')});`);
    }
    sql.push(`INSERT INTO laravel_import_map(source,table_name,source_id,target_id) VALUES(${literal(sourceName)},${literal(table)},${original.id},${id});`);
  }
}
db.exec('BEGIN;'+sql.join('\n')+'\nCOMMIT;');
const errors=db.prepare('PRAGMA foreign_key_check').all();if(errors.length)throw new Error('Falha de integridade nas referências.');
const totals={};for(const table of tables)totals[table]=Number(db.prepare(`SELECT COUNT(*) n FROM "${table}"`).get().n);
const output=resolve(outputPath);mkdirSync(dirname(output),{recursive:true});writeFileSync(output,sql.join('\n')+'\n');
writeFileSync(output+'.recovery-codes.json',JSON.stringify(recoveryCodes,null,2));
const summary={tables:counts,expected_totals:totals,sql_bytes:Buffer.byteLength(sql.join('\n')),passwords_preserved:recoveryCodes.filter(r=>r.password_preserved).length,users_requiring_reset:recoveryCodes.filter(r=>!r.password_preserved).length};
writeFileSync(output+'.summary.json',JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));db.close();
