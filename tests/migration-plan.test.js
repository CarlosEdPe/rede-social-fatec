import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync,mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve,dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

test('importação remapeia IDs, preserva contas e conteúdos existentes e pode ser repetida sem duplicar',()=>{
  const dir=mkdtempSync(join(tmpdir(),'fatec-migration-'));
  try{
    let snapshot=readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort().map(f=>readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8')).join('\n');
    snapshot+=readFileSync(new URL('../seeds/catalog.sql',import.meta.url),'utf8');
    snapshot+="INSERT INTO users(id,name,email,password,tipo) VALUES(1,'Conta atual','atual@aluno.cps.sp.gov.br','preservar-senha','aluno'); INSERT INTO perfis(id,user_id,curso_id,ra) VALUES(1,1,1,'ATUAL'); INSERT INTO postagens(id,user_id,conteudo) VALUES(1,1,'Publicação atual');";
    const source={cursos:[{id:10,nome:'ADS',sigla:'ADS',ativo:1}],users:[{id:1,name:'Legado',email:'legado@aluno.cps.sp.gov.br',password:'php-hash',tipo:'aluno',_demo_password_matches:true},{id:99,name:'Conta da origem',email:'atual@aluno.cps.sp.gov.br',password:'php-hash',tipo:'coordenador',_demo_password_matches:true}],perfis:[{id:7,user_id:1,curso_id:10,ra:'LEGADO'},{id:99,user_id:99,curso_id:10,ra:'ATUAL'}],comunidades:[{id:50,criada_por:1,parent_id:null,nome:'Oficial',slug:'avisos-gerais-fatec',status:'ativo',oficial:1}],postagens:[{id:3,user_id:1,comunidade_id:50,conteudo:'Publicação importada'}],comentarios:[{id:5,postagem_id:3,user_id:99,conteudo:'Comentário importado'}],mensagens:[{id:4,remetente_id:1,destinatario_id:99,conteudo:'Conversa importada'}]};
    const input=join(dir,'source.json'),backup=join(dir,'target.sql'),output=join(dir,'import.sql');writeFileSync(input,JSON.stringify(source));writeFileSync(backup,snapshot);
    const result=spawnSync(process.execPath,['scripts/plan-laravel-import.mjs',input,backup,output],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
    const sql=readFileSync(output,'utf8'),db=new DatabaseSync(':memory:');db.exec(snapshot);db.exec('BEGIN;'+sql+'COMMIT;');
    const legacy=db.prepare("SELECT id FROM users WHERE email='legado@aluno.cps.sp.gov.br'").get().id;
    assert.notEqual(legacy,1);assert.equal(db.prepare('SELECT password,tipo FROM users WHERE id=1').get().password,'preservar-senha');assert.equal(db.prepare('SELECT tipo FROM users WHERE id=1').get().tipo,'aluno');
    assert.equal(db.prepare('SELECT conteudo FROM postagens WHERE id=1').get().conteudo,'Publicação atual');
    const post=db.prepare("SELECT id,user_id,comunidade_id FROM postagens WHERE conteudo='Publicação importada'").get();assert.equal(post.user_id,legacy);assert.equal(post.comunidade_id,1);
    assert.equal(db.prepare('SELECT user_id FROM comentarios').get().user_id,1);assert.equal(db.prepare('SELECT postagem_id FROM comentarios').get().postagem_id,post.id);
    assert.equal(db.prepare('SELECT remetente_id FROM mensagens').get().remetente_id,legacy);assert.equal(db.prepare('SELECT destinatario_id FROM mensagens').get().destinatario_id,1);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);db.close();
    writeFileSync(backup,snapshot+'\n'+sql);
    const again=spawnSync(process.execPath,['scripts/plan-laravel-import.mjs',input,backup,join(dir,'repeat.sql')],{encoding:'utf8'});assert.equal(again.status,0,again.stderr);
    assert.ok(Object.values(JSON.parse(again.stdout).tables).every(t=>t.inserted===0));
  }finally{assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(dir.includes('fatec-migration-'));rmSync(dir,{recursive:true,force:true});}
});
