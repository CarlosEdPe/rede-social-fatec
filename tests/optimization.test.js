import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from './harness.js';
import { posts } from '../src/social.js';

test('feed consulta comentários em lote mantendo os três mais recentes de cada publicação',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');
  for(let i=0;i<12;i++){
    const p=app.db.prepare('INSERT INTO postagens(user_id,conteudo) VALUES(1,?)').run(`Publicação ${i}`);
    for(let j=0;j<5;j++)app.db.prepare('INSERT INTO comentarios(postagem_id,user_id,conteudo) VALUES(?,1,?)').run(Number(p.lastInsertRowid),`Comentário ${j}`);
  }
  app.metrics.queries=0;
  const context={env:app.env,user:{id:1},url:new URL('http://localhost/feed')};
  const result=await posts(context);
  assert.equal(result.list.length,10);assert.equal(result.more,true);assert.ok(app.metrics.queries<=3);
  for(const p of result.list){assert.deepEqual(p.comentarios.map(cm=>cm.conteudo),['Comentário 4','Comentário 3','Comentário 2']);assert.ok(p.comentarios.every(cm=>cm.postagem_id===p.id));}
  app.metrics.queries=0;const feed=await a.get('/feed');assert.equal(feed.status,200);assert.ok(app.metrics.queries<=10);assert.ok(app.metrics.batches>0);
  assert.match(feed.headers.get('server-timing'),/trips/);app.db.close();
});

test('curtida e comentário retornam estado e fragmento sem redirecionar nem vazar HTML de formulário',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');await a.post('/feed',{conteudo:'Uma publicação'});await a.get('/feed');
  const id=app.db.prepare('SELECT id FROM postagens').get().id;
  const json={Accept:'application/json'};
  const like=await a.post(`/feed/${id}/curtidas`,{},'POST',true,json);
  assert.equal(like.status,200);assert.equal(like.location,null);assert.equal(JSON.parse(like.body).post.liked,true);assert.equal(JSON.parse(like.body).post.likes,1);
  const comment=await a.post(`/feed/${id}/comentarios`,{conteudo:'<script>conteúdo</script>'},'POST',true,json);
  const payload=JSON.parse(comment.body);assert.equal(comment.status,200);assert.equal(payload.post.comments,1);assert.ok(payload.commentsHtml.includes('&lt;script&gt;'));assert.ok(!payload.commentsHtml.includes('<script>'));
  const invalid=await a.post(`/feed/${id}/comentarios`,{conteudo:''},'POST',true,json);assert.equal(invalid.status,422);assert.equal(JSON.parse(invalid.body).field,'conteudo');
  assert.equal((await a.post(`/feed/${id}/curtidas`,{},'POST',false,json)).status,403);
  assert.equal((await a.post(`/feed/${id}/curtidas`)).status,303);
  app.db.close();
});

test('erro de cadastro preserva campos e seleção, escapa conteúdo e nunca devolve senhas',async()=>{
  const app=environment(),a=app.client();await a.get('/register');
  const response=await a.post('/register',{name:'<script>Nome</script>',email:'email@gmail.com',ra:'NOVO',curso_id:'1',semestre:'3',turno:'noturno',cidade:'Minha cidade',password:'NaoDevolver@123',password_confirmation:'NaoDevolver@123'});
  assert.equal(response.status,422);assert.match(response.body,/Criar conta/);assert.ok(response.body.includes('value="&lt;script&gt;Nome&lt;/script&gt;"'));assert.ok(response.body.includes('value="Minha cidade"'));assert.ok(!response.body.includes('NaoDevolver@123'));assert.ok(!response.body.includes('<script>Nome</script>'));
  assert.match(response.body,/aria-invalid="true"[^>]*name="email"/);assert.match(response.body,/<option value="noturno"\s+selected>/);assert.match(response.body,/class="field-error"/);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM users').get().n,0);app.db.close();
});

test('imagens têm ETag privado e cache condicionado à sessão e à autorização',async()=>{
  const app=environment(),a=app.client(),b=app.client();await a.register('Ana','1001');await b.register('Bruno','1002');
  const png=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0])],{type:'image/png'});
  await a.post('/perfil/imagens',{capa:png},'PATCH');const key=app.db.prepare('SELECT capa FROM perfis WHERE user_id=1').get().capa;
  const image=await a.get('/media/'+key);assert.equal(image.status,200);assert.equal(image.headers.get('cache-control'),'private, no-cache');assert.equal(image.headers.get('vary'),'Cookie');assert.ok(image.headers.get('etag'));
  assert.equal((await a.request('/media/'+key,{headers:{'If-None-Match':image.headers.get('etag')}})).status,304);
  app.db.prepare('UPDATE perfis SET perfil_publico=0 WHERE user_id=1').run();assert.equal((await b.request('/media/'+key,{headers:{'If-None-Match':image.headers.get('etag')}})).status,404);
  await a.get('/profile');await a.post('/logout');assert.equal((await a.request('/media/'+key,{headers:{'If-None-Match':image.headers.get('etag')}})).location,'/login');app.db.close();
});

test('erro no perfil identifica somente o formulário com a mesma ação e método',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');await a.get('/profile');
  const response=await a.post('/profile',{name:'Ana preservada',email:'invalid@example.com',curso_id:'1',semestre:'2',turno:'noturno',cidade:'Cidade preservada'},'PATCH');
  assert.equal(response.status,422);assert.equal((response.body.match(/class="form-error"/g)||[]).length,1);
  assert.ok(response.body.includes('value="Cidade preservada"'));app.db.close();
});
