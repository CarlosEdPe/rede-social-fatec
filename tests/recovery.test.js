import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from './harness.js';

const reset=(code,email='1001')=>({email,recovery_code:code,password:'NovaSenha@123',password_confirmation:'NovaSenha@123'});
test('código só aparece na criação e não fica armazenado em texto puro',async()=>{
  const app=environment(),a=app.client();await a.register('Ana','1001');
  assert.match(a.recoveryCode,/^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
  const row=app.db.prepare('SELECT recovery_code_hash,email_verified_at FROM users').get();
  assert.match(row.recovery_code_hash,/^[a-f0-9]{64}$/);assert.notEqual(row.recovery_code_hash,a.recoveryCode.replaceAll('-','').toLowerCase());
  assert.equal(row.email_verified_at,null);
  for(const path of ['/feed','/profile','/perfil'])assert.ok(!(await a.get(path)).body.includes(a.recoveryCode));
  app.db.close();
});
test('recuperação exige o código correto e vinculado à conta e revoga todas as sessões',async()=>{
  const app=environment(),a=app.client(),b=app.client(),other=app.client();await a.register('Ana','1001');await b.register('Bruno','1002');
  await other.get('/forgot-password');
  assert.equal((await other.post('/reset-password',reset('A'.repeat(32)))).status,422);
  assert.equal((await other.post('/reset-password',reset(a.recoveryCode,'1002'))).status,422);
  assert.equal((await other.post('/reset-password',reset(a.recoveryCode))).status,200);
  assert.equal((await a.get('/feed')).location,'/login');
  assert.equal((await b.get('/feed')).status,200);
  await other.get('/forgot-password');assert.equal((await other.post('/reset-password',reset(a.recoveryCode))).status,422);
  app.db.close();
});
test('gerar outro código exige a senha e invalida o anterior',async()=>{
  const app=environment(),a=app.client(),other=app.client();await a.register('Ana','1001');
  assert.equal((await a.post('/recovery-code',{current_password:'errada'})).status,422);
  const generation=await a.post('/recovery-code',{current_password:'SenhaTeste@123'});
  assert.equal(generation.status,200);
  const code=generation.body.match(/id="recovery-code"[^>]*>([^<]+)</)[1];assert.notEqual(code,a.recoveryCode);
  await other.get('/forgot-password');assert.equal((await other.post('/reset-password',reset(a.recoveryCode))).status,422);
  assert.equal((await other.post('/reset-password',reset(code))).status,200);
  app.db.close();
});
test('recuperação respeita limite de tentativas e não usa token legado de e-mail',async()=>{
  const app=environment(),a=app.client();await a.get('/forgot-password');
  for(let i=0;i<5;i++)assert.equal((await a.post('/reset-password',reset('B'.repeat(32)))).status,422);
  assert.equal((await a.post('/reset-password',reset('B'.repeat(32)))).status,429);
  app.db.close();
});
