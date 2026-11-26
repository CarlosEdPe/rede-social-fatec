import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from './harness.js';
import { reportData } from '../src/reports.js';
import { audit } from '../src/core.js';
const dates='?inicio=2026-01-01&fim=2026-02-28&minimo=0';

test('relatórios agregam sem multiplicar JOINs, mantêm zeros e agrupam por comunidade/mês',async()=>{
  const app=environment(),a=app.client();await a.register('Ana <b>','1001');
  app.db.exec(`UPDATE users SET tipo='coordenador';
  INSERT INTO comunidades(nome,slug,status) VALUES('Sem atividade','sem-atividade','ativo'),('Oculta','oculta','pendente');
  INSERT INTO postagens(id,user_id,comunidade_id,created_at,visibilidade) VALUES
  (1,1,1,'2026-01-01 00:00:00','publica'),(2,1,1,'2026-01-31 23:59:59','publica'),
  (3,1,1,'2026-02-28 23:59:59','publica'),(4,1,1,'2026-03-01 00:00:00','publica'),
  (5,1,1,'2026-01-03 12:00:00','privada'),(6,1,3,'2026-01-03 12:00:00','publica');
  INSERT INTO comentarios(postagem_id,user_id,conteudo) VALUES(1,1,'A'),(1,1,'B');
  INSERT INTO reacoes(postagem_id,user_id,tipo) VALUES(1,1,'curtida'),(2,1,'curtida');`);
  const context={env:app.env,user:{id:1,tipo:'coordenador'},url:new URL('http://localhost/relatorios'+dates)};
  const data=await reportData(context),row=data.communities.find(r=>r.id===1);
  assert.equal(row.publicacoes,3);assert.equal(row.comentarios,2);assert.equal(row.curtidas,2);
  assert.equal(row.media_comentarios,0.67);assert.equal(row.minimo_comentarios,0);assert.equal(row.maximo_comentarios,2);
  assert.equal(data.communities.find(r=>r.id===2).publicacoes,0);assert.equal(data.communities.length,2);
  assert.deepEqual(data.months.map(r=>[r.mes,r.publicacoes]),[['2026-02',1],['2026-01',2]]);
  assert.equal(data.people[0].publicacoes,3);
  context.url.searchParams.set('minimo','2');assert.equal((await reportData(context)).months.length,1);
  const page=await a.get('/relatorios'+dates);assert.equal(page.status,200);assert.ok(page.body.includes('Ana &lt;b&gt;'));
  app.db.close();
});
test('relatórios e exportação exigem papel autorizado e validam filtros sem aceitar SQL',async()=>{
  const app=environment(),a=app.client(),guest=app.client();await a.register('Ana','1001');
  for(const path of ['/relatorios','/relatorios.json']){assert.equal((await guest.get(path)).location,'/login');assert.equal((await a.get(path)).status,403);}
  app.db.exec("UPDATE users SET tipo='moderador'");
  for(const query of ['inicio=2026-02-30','inicio=2026-03-01&fim=2026-01-01','inicio=2020-01-01&fim=2026-01-01','minimo=0%20OR%201=1','minimo=-1'])assert.equal((await a.get('/relatorios?'+query)).status,422);
  const exported=await a.get('/relatorios.json'+dates);assert.equal(exported.status,200);assert.match(exported.headers.get('content-disposition'),/attachment/);
  assert.equal(JSON.parse(exported.body).communities[0].publicacoes,0);assert.equal(exported.headers.get('cache-control'),'no-store');
  app.db.close();
});
test('falha interna correlaciona resposta/log sem expor SQL, senha ou formulário',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');
  app.env.DB.prepare=()=>{throw new Error('SELECT segredo FROM users; password=segredo cookie=token');};
  const result=await a.get('/feed');assert.equal(result.status,500);
  const id=result.headers.get('x-request-id');assert.match(id,/^[a-f0-9-]{36}$/);assert.ok(result.body.includes(id));
  assert.equal(app.logs.at(-1).request_id,id);assert.equal(app.logs.at(-1).event,'request_failed');
  assert.ok(!JSON.stringify(app.logs).includes('segredo'));assert.ok(!result.body.includes('SELECT'));
  app.db.close();
});
test('auditoria aceita somente metadados permitidos e referência, sem IP ou segredos',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');
  await audit({env:app.env,user:{id:1},requestId:'referencia-local',request:new Request('http://localhost')},'teste','projeto',1,{password:'segredo',token:'sensivel',decision:'ativo'}).run();
  const log=app.db.prepare('SELECT * FROM logs_auditoria').get();assert.equal(log.ip,null);
  assert.deepEqual(JSON.parse(log.detalhes),{decision:'ativo',request_id:'referencia-local'});app.db.close();
});
