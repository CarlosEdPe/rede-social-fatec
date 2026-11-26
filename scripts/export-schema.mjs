import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

// Consolidates versioned sources only. Never connects to a deployed database.
const migrations=readdirSync('migrations').filter(name=>name.endsWith('.sql')).sort();
const sections=migrations.map(name=>`-- Migração: ${name}\n${readFileSync('migrations/'+name,'utf8').replace(/^PRAGMA foreign_keys\s*=\s*ON;\s*/i,'').trim()}\n`);
const sql=[
 '-- Rede Social FATEC - estrutura completa e catálogo inicial',
 '-- Dialeto: SQLite / Cloudflare D1. Importar somente em um banco vazio.',
 '-- Não contém usuários reais, senhas, sessões, mensagens ou códigos de recuperação.',
 '-- Gerado por: node scripts/export-schema.mjs',
 'PRAGMA foreign_keys = ON;',
 'BEGIN TRANSACTION;',
 ...sections,
 '-- Catálogo inicial\n'+readFileSync('seeds/catalog.sql','utf8').trim(),
 'COMMIT;',
 ''
].join('\n\n');
const db=new DatabaseSync(':memory:');
db.exec(sql);
const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
assert.equal(tables.length,20,'O esquema deve conter todas as 20 tabelas versionadas.');
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM web_sessions').get().n,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM cursos').get().n,1);
assert.equal(db.prepare('SELECT COUNT(*) n FROM comunidades').get().n,1);
assert.ok(db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='recovery_code_hash'));
db.close();
mkdirSync('database',{recursive:true});
writeFileSync('database/rede-social-fatec.sql',sql);
console.log(`database/rede-social-fatec.sql: ${tables.length} tabelas, catálogo inicial e integridade validados; ${Buffer.byteLength(sql)} bytes.`);
