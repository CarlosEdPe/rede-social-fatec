import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from './harness.js';

const profile={name:'Ana Atualizada',email:'1001@aluno.cps.sp.gov.br',curso_id:'1',semestre:'5',turno:'noturno',cidade:'São Paulo',biografia:'Estudante de ADS'};
test('edição de perfil, privacidade, foto, remoção e exclusão de conta',async()=>{
  const app=environment(),a=app.client(),b=app.client();await a.register('Ana','1001');await b.register('Bruno','1002');
  await a.get('/profile');
  assert.equal((await a.post('/profile',profile,'PATCH')).status,303);
  assert.equal(app.db.prepare('SELECT perfil_publico FROM perfis WHERE user_id=1').get().perfil_publico,0);
  assert.equal((await b.get('/pessoas/1')).status,404);
  const png=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0])],{type:'image/png'});
  assert.equal((await a.post('/perfil/imagens',{avatar:png,capa:png},'PATCH')).status,303);
  assert.equal(app.objects.size,2);
  let p=app.db.prepare('SELECT avatar,capa FROM perfis WHERE user_id=1').get();
  assert.equal((await b.get('/media/'+p.capa)).status,404);
  assert.equal((await a.get('/media/'+p.avatar)).status,200);
  await a.post('/perfil/imagens',{remover_avatar:'1'},'PATCH');assert.equal(app.objects.size,1);
  await a.post('/profile',{...profile,perfil_publico:'1'},'PATCH');assert.equal((await b.get('/pessoas/1')).status,200);
  await a.post('/feed',{conteudo:'Minha postagem',imagem:png});
  assert.equal((await a.post('/profile',{password:'errada'},'DELETE')).status,422);
  assert.equal((await a.post('/profile',{password:'SenhaTeste@123'},'DELETE')).status,303);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM users').get().n,1);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM perfis WHERE user_id=1').get().n,0);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM postagens').get().n,0);
  assert.equal(app.objects.size,0);
  app.db.close();
});

test('alteração de senha respeita espaços e encerra outras sessões',async()=>{
  const app=environment(),a=app.client(),other=app.client();await a.register('Ana','1001');
  await other.get('/login');await other.post('/login',{email:'1001',password:'SenhaTeste@123'});await other.get('/feed');
  assert.equal((await a.post('/password',{current_password:'SenhaTeste@123',password:'  NovaSenha@123  ',password_confirmation:'  NovaSenha@123  '},'PUT')).status,303);
  assert.equal((await other.get('/feed')).location,'/login');
  await a.get('/profile');await a.post('/logout');await a.get('/login');
  assert.equal((await a.post('/login',{email:'1001',password:'  NovaSenha@123  '})).location,'/feed');
  app.db.close();
});

test('alterar e-mail exige senha atual e mantém acesso direto',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');await a.get('/profile');
  assert.equal((await a.post('/profile',{...profile,email:'novo@aluno.cps.sp.gov.br'},'PATCH')).status,422);
  const change=await a.post('/profile',{...profile,email:'novo@aluno.cps.sp.gov.br',perfil_publico:'1',current_password:'SenhaTeste@123'},'PATCH');
  assert.equal(change.status,303);assert.equal((await a.get('/feed')).status,200);
  app.db.close();
});

test('login tem limite por identificador e recuperação não aceita identificador antigo',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');await a.get('/profile');
  await a.post('/profile',{...profile,email:'novo@aluno.cps.sp.gov.br',current_password:'SenhaTeste@123'},'PATCH');await a.get('/forgot-password');
  assert.equal((await a.post('/reset-password',{email:profile.email,recovery_code:a.recoveryCode,password:'NovaSenha@123',password_confirmation:'NovaSenha@123'})).status,422);
  await a.post('/logout');await a.get('/login');
  for(let i=0;i<5;i++)assert.equal((await a.post('/login',{email:'1001',password:'incorreta'})).status,422);
  assert.equal((await a.post('/login',{email:'1001',password:'incorreta'})).status,429);
  app.db.close();
});
