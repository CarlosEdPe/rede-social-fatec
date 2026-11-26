import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from './harness.js';
import { passwordMatches } from '../src/core.js';

test('cadastro direto, sessões, RA, logout e recuperação por código',async()=>{
  const app=environment(),a=app.client();
  assert.equal((await a.get('/feed')).location,'/login');
  await a.get('/register');
  const invalid=await a.post('/register',{name:'Fulano',email:'fulano@gmail.com',ra:'1'});
  assert.equal(invalid.status,422);
  await a.register('Ana Silva','1001');
  assert.equal(app.db.prepare('SELECT tipo FROM users').get().tipo,'aluno');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM membros_comunidade').get().n,1);
  const feed=await a.get('/feed');
  assert.match(feed.body,/Ana Silva/);assert.match(feed.headers.get('Set-Cookie')||'HttpOnly',/HttpOnly/);
  assert.equal((await a.post('/feed',{conteudo:'CSRF inválido'},'POST',false)).status,403);
  assert.equal((await a.post('/logout')).status,303);
  assert.equal((await a.get('/feed')).location,'/login');
  await a.get('/login');
  assert.equal((await a.post('/login',{email:'1001',password:'errada'})).status,422);
  assert.equal((await a.post('/login',{email:'1001',password:'SenhaTeste@123'})).location,'/feed');
  await a.get('/profile');
  const recoveryCode=a.recoveryCode;
  const reset=await a.post('/reset-password',{email:'1001',recovery_code:recoveryCode,password:'NovaSenha@123',password_confirmation:'NovaSenha@123'});
  assert.equal(reset.status,200);assert.match(reset.body,/Senha atualizada/);
  await a.get('/forgot-password');
  assert.equal((await a.post('/reset-password',{email:'1001',recovery_code:recoveryCode,password:'OutraSenha@123',password_confirmation:'OutraSenha@123'})).status,422);
  assert.ok(await passwordMatches('NovaSenha@123',app.db.prepare('SELECT password FROM users').get().password));
  app.db.close();
});

test('publicações, imagem R2, comentários, curtidas, compartilhamento e denúncia',async()=>{
  const app=environment(),a=app.client(),b=app.client();
  await a.register('<script>alert(1)</script>','1001');await b.register('Bruno','1002');
  const image=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0])],{type:'image/png'});
  assert.equal((await a.post('/feed',{conteudo:'Olá <script>x</script>',imagem:image})).status,303);
  const id=app.db.prepare('SELECT id FROM postagens').get().id;
  const key=app.db.prepare('SELECT imagem FROM postagens').get().imagem;
  const feed=await b.get('/feed');assert.ok(feed.body.includes('&lt;script&gt;'));assert.ok(!feed.body.includes('<script>x</script>'));
  assert.equal((await b.get('/media/'+key)).status,200);
  assert.equal((await app.client().get('/media/'+key)).location,'/login');
  assert.equal((await b.post(`/feed/${id}/comentarios`,{conteudo:'Ótimo!'})).status,303);
  await b.post(`/feed/${id}/curtidas`);assert.equal(app.db.prepare('SELECT COUNT(*) n FROM reacoes').get().n,1);
  await b.post(`/feed/${id}/curtidas`);assert.equal(app.db.prepare('SELECT COUNT(*) n FROM reacoes').get().n,0);
  await b.post(`/feed/${id}/compartilhar`,{comentario:'Veja isso'});
  await b.post(`/feed/${id}/denuncias`,{motivo:'Teste',descricao:'Analisar'});
  await b.post(`/feed/${id}/denuncias`,{motivo:'Duplicada'});
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM denuncias').get().n,1);
  assert.equal((await b.post(`/feed/${id}`,{},'DELETE')).status,403);
  const bad=new Blob(['<svg onload="alert(1)"></svg>'],{type:'image/png'});
  assert.equal((await b.post('/feed',{imagem:bad})).status,422);
  const external=new FormData();external.set('_method','POST');external.set('_csrf','invalid');
  assert.equal((await b.request('/feed',{method:'POST',headers:{Origin:'https://evil.example'},body:external})).status,403);
  assert.equal((await a.post(`/feed/${id}`,{},'DELETE')).status,303);
  assert.equal((await b.get('/media/'+key)).status,404);assert.equal(app.objects.size,0);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM comentarios').get().n,0);
  app.db.close();
});

test('comunidade pendente, aprovação, participação e auditoria',async()=>{
  const app=environment(),a=app.client(),b=app.client();await a.register('Ana','1001');await b.register('Coordenação','1002');
  assert.equal((await a.get('/moderacao')).status,403);
  const created=await a.post('/comunidades',{nome:'Robótica',descricao:'Projetos de robôs',tipo:'hobby'});
  const co=app.db.prepare("SELECT * FROM comunidades WHERE nome='Robótica'").get();
  assert.equal((await b.get(created.location)).status,404);
  assert.equal((await a.post(`/comunidades/${co.slug}/publicacoes`,{conteudo:'Antes de aprovar'})).status,404);
  assert.equal((await a.post(`/moderacao/comunidades/${co.id}/analisar`,{decisao:'ativo'})).status,403);
  app.db.prepare("UPDATE users SET tipo='coordenador' WHERE id=2").run();
  await b.get('/moderacao');
  assert.equal((await b.post(`/moderacao/comunidades/${co.id}/analisar`,{decisao:'ativo'})).status,303);
  assert.equal((await a.post(`/comunidades/${co.slug}/publicacoes`,{conteudo:'Agora sim'})).status,303);
  assert.equal((await b.post('/feed',{conteudo:'Sem ser membro',comunidade_id:String(co.id)})).status,403);
  await b.post(`/comunidades/${co.slug}/participacao`);
  assert.equal((await b.post('/feed',{conteudo:'Agora participo',comunidade_id:String(co.id)})).status,303);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM logs_auditoria').get().n,1);
  const official=app.db.prepare('SELECT slug FROM comunidades WHERE oficial=1').get();
  assert.equal((await a.post(`/comunidades/${official.slug}/participacao`)).status,422);
  const post=app.db.prepare('SELECT id FROM postagens LIMIT 1').get();
  await b.post(`/feed/${post.id}/denuncias`,{motivo:'Teste'});
  const report=app.db.prepare('SELECT id FROM denuncias').get();
  assert.equal((await b.post(`/moderacao/denuncias/${report.id}/analisar`,{decisao:'resolvida',observacao:'Analisada'})).status,303);
  assert.equal(app.db.prepare('SELECT status FROM denuncias').get().status,'resolvida');
  app.db.close();
});

test('mensagens isoladas por conversa, resposta e marcação de leitura',async()=>{
  const app=environment(),a=app.client(),b=app.client(),d=app.client();
  await a.register('Ana','1001');await b.register('Bruno','1002');await d.register('Carla','1003');
  assert.equal((await a.post('/mensagens',{destinatario_id:'2',conteudo:'Mensagem privada'})).status,303);
  const id=app.db.prepare('SELECT id FROM mensagens').get().id;
  assert.ok(!(await d.get('/mensagens/1')).body.includes('Mensagem privada'));
  assert.equal((await d.post('/mensagens',{destinatario_id:'2',reply_to_id:String(id),conteudo:'Tentativa'})).status,403);
  assert.equal((await b.post('/mensagens',{destinatario_id:'3',reply_to_id:String(id),conteudo:'Conversa diferente'})).status,403);
  assert.match((await b.get('/mensagens/1')).body,/Mensagem privada/);
  assert.ok(app.db.prepare('SELECT lida_em FROM mensagens WHERE id=?').get(id).lida_em);
  assert.equal((await b.post('/mensagens',{destinatario_id:'1',reply_to_id:String(id),conteudo:'Resposta privada'})).status,303);
  assert.match((await a.get('/mensagens/2')).body,/Resposta privada/);
  assert.equal((await a.get('/mensagens/1')).status,404);
  app.db.close();
});

test('portfólio, tecnologias, links seguros, discussões, autoria e perfil privado',async()=>{
  const app=environment(),a=app.client(),b=app.client();await a.register('Ana','1001');await b.register('Bruno','1002');
  assert.equal((await a.post('/portfolio',{titulo:'Projeto',tecnologias:'JavaScript, SQLite',link_projeto:'javascript:alert(1)'})).status,422);
  await a.post('/portfolio',{titulo:'Projeto',descricao:'Um sistema',tecnologias:'JavaScript, SQLite',link_projeto:'https://example.org'});
  const id=app.db.prepare('SELECT id FROM projetos').get().id;
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM projeto_tecnologias').get().n,2);
  assert.equal((await b.post(`/portfolio/${id}`,{titulo:'Roubar'},'PATCH')).status,403);
  assert.equal((await b.post(`/projetos/${id}/interacoes`,{tipo:'duvida',conteudo:'Como funciona?'})).status,303);
  const parent=app.db.prepare('SELECT id FROM projeto_interacoes').get().id;
  await a.post(`/projetos/${id}/interacoes`,{parent_id:String(parent),conteudo:'Desta maneira'});
  assert.match((await b.get(`/projetos/${id}`)).body,/Desta maneira/);
  app.db.prepare('UPDATE perfis SET perfil_publico=0 WHERE user_id=1').run();
  assert.equal((await b.get('/pessoas/1')).status,404);assert.equal((await b.get(`/projetos/${id}`)).status,404);
  assert.equal((await a.get(`/projetos/${id}`)).status,200);
  assert.equal((await a.post(`/projetos/${id}/interacoes/${parent}`,{},'DELETE')).status,303);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM projeto_interacoes').get().n,0);
  await a.post(`/portfolio/${id}`,{},'DELETE');assert.equal(app.db.prepare('SELECT COUNT(*) n FROM projeto_tecnologias').get().n,0);
  app.db.close();
});

test('avisos e notícias exigem papel autorizado e todas as telas principais renderizam',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');
  assert.equal((await a.post('/moderacao/conteudos',{tipo:'aviso',titulo:'Teste',conteudo:'Conteúdo'})).status,403);
  app.db.prepare("UPDATE users SET tipo='moderador' WHERE id=1").run();
  await a.get('/moderacao');
  await a.post('/moderacao/conteudos',{tipo:'aviso',titulo:'Prazo',conteudo:'Rematrícula aberta'});
  const id=app.db.prepare('SELECT id FROM conteudos_campus').get().id;
  await a.post(`/moderacao/conteudos/${id}`,{tipo:'noticia',titulo:'Notícia',conteudo:'Atualizada'},'PATCH');
  assert.equal((await a.get(`/aviso/conteudos/${id}`)).status,404);
  assert.match((await a.get(`/noticia/conteudos/${id}`)).body,/Atualizada/);
  for(const path of ['/feed','/perfil','/perfil?aba=projetos','/profile','/comunidades','/mensagens','/aviso/conteudos','/noticia/conteudos','/moderacao','/assets/app.css','/assets/app.js','/assets/legacy.css']){
    const r=await a.get(path);assert.equal(r.status,200,`${path}: ${r.body.slice(0,200)}`);
  }
  assert.equal((await a.get('/moderacao/conteudos')).status,404);
  assert.equal((await a.post('/feed',{},'DELETE')).status,405);
  await a.post(`/moderacao/conteudos/${id}`,{},'DELETE');assert.equal(app.db.prepare('SELECT COUNT(*) n FROM conteudos_campus').get().n,0);
  app.db.close();
});

test('produção oferece cadastro e recuperação sem serviço de e-mail',async()=>{
  const app=environment();app.env.DEV_MODE='false';const a=app.client();await a.get('/login');
  const registration=await a.get('/register');
  assert.ok(registration.body.includes('action="/register"'));
  assert.match((await a.get('/forgot-password')).body,/Código de recuperação/);
  await a.register('Ana','1001');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM users').get().n,1);
  assert.equal(app.db.prepare('SELECT email_verified_at FROM users').get().email_verified_at,null);
  assert.equal((await a.get('/feed')).status,200);
  app.db.close();
});
