import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('conversor SQLite mantém IDs, conteúdo e referências sem copiar senha PHP nem sessão',()=>{
  const dir=mkdtempSync(join(tmpdir(),'rede-social-fatec-import-'));
  try{
    const sourcePath=join(dir,'source.sqlite'),output=join(dir,'import.sql');
    const source=new DatabaseSync(sourcePath);
    source.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
    source.exec("INSERT INTO users(id,name,email,password) VALUES(41,'D''Ávila','aluno@aluno.cps.sp.gov.br','hash-php-original'); INSERT INTO perfis(user_id,ra) VALUES(41,'RA41'); INSERT INTO postagens(id,user_id,conteudo) VALUES(99,41,'Texto com acentuação'); INSERT INTO comentarios(postagem_id,user_id,conteudo) VALUES(99,41,'Comentário'); INSERT INTO web_sessions(id,user_id,csrf,expires) VALUES('privada',41,'token',9999999999);");
    source.close();
    const result=spawnSync(process.execPath,['scripts/import-laravel.mjs',sourcePath,output],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const sql=readFileSync(output,'utf8');
    assert.ok(!sql.includes('hash-php-original'));assert.ok(!sql.includes('privada'));
    const target=new DatabaseSync(':memory:');
    for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())target.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
    target.exec(sql);
    const codes=JSON.parse(readFileSync(output+'.recovery-codes.json','utf8'));assert.equal(codes.length,1);assert.ok(!sql.includes(codes[0].code));
    assert.equal(target.prepare('SELECT name FROM users WHERE id=41').get().name,"D'Ávila");
    assert.equal(target.prepare('SELECT password FROM users').get().password,'needs-reset');
    assert.equal(target.prepare('SELECT user_id FROM comentarios WHERE postagem_id=99').get().user_id,41);
    assert.equal(target.prepare('PRAGMA foreign_key_check').all().length,0);target.close();
    const original=new DatabaseSync(sourcePath,{readOnly:true});assert.equal(original.prepare('SELECT password FROM users').get().password,'hash-php-original');original.close();
  }finally{
    assert.equal(dirname(resolve(dir)),resolve(tmpdir()));
    assert.ok(dir.includes('rede-social-fatec-import-'));
    rmSync(dir,{recursive:true,force:true});
  }
});
