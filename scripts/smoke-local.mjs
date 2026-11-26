// HTTP test with a disposable account; remote execution requires the explicit flag and project URL.
import assert from 'node:assert/strict';
const base=process.argv[2]||'http://127.0.0.1:8787';
const isLocal=['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname);
assert.ok(isLocal||(process.argv.includes('--allow-remote')&&new URL(base).origin==='https://rede-social-fatec.carlosed-pe.workers.dev'),'Use localhost ou a flag explícita --allow-remote no endereço deste projeto.');
let cookie='',csrf='';
async function request(path,values,method='POST',extraHeaders={}){
  const headers={Cookie:cookie,...extraHeaders};let body;
  if(values){body=new FormData();for(const[k,v]of Object.entries(values))body.set(k,v);body.set('_csrf',csrf);body.set('_method',method);}
  const r=await fetch(new URL(path,base),{method:values?'POST':'GET',headers,body,redirect:'manual'});
  if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
  const html=await r.text();const match=html.match(/name="_csrf" value="([a-f0-9]+)"/);if(match)csrf=match[1];
  return {status:r.status,html,location:r.headers.get('location'),headers:r.headers};
}
const code='qa-'+crypto.randomUUID().slice(0,12);let password=crypto.randomUUID()+'@Aa1';
await request('/register');
const registration=await request('/register',{name:'Teste HTTP local',email:`${code}@aluno.cps.sp.gov.br`,ra:code,curso_id:'1',semestre:'1',turno:'noturno',cidade:'Cidade de teste',password,password_confirmation:password});
assert.equal(registration.status,200,'Cadastro direto indisponível.');
const recovery=registration.html.match(/id="recovery-code"[^>]*>([^<]+)</)?.[1];assert.ok(recovery);await request('/feed');
const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1cAAAAASUVORK5CYII=','base64')],{type:'image/png'});
assert.equal((await request('/feed',{conteudo:code,imagem:png})).status,303);
const feed=await request('/feed');assert.equal(feed.status,200);assert.ok(feed.html.includes(code));
const postId=feed.html.match(/data-post-id="(\d+)"/)?.[1];assert.ok(postId);
const json={Accept:'application/json'};
const liked=await request(`/feed/${postId}/curtidas`,{},'POST',json);assert.equal(liked.status,200);assert.equal(JSON.parse(liked.html).post.liked,true);
const commented=await request(`/feed/${postId}/comentarios`,{conteudo:'Comentário assíncrono de teste'},'POST',json);assert.equal(commented.status,200);assert.equal(JSON.parse(commented.html).post.comments,1);assert.match(JSON.parse(commented.html).commentsHtml,/Comentário assíncrono/);
const imagePath=feed.html.match(/src="(\/media\/postagens\/[^"]+)"/)?.[1];assert.ok(imagePath);const image=await request(imagePath);assert.equal(image.status,200);assert.equal(image.headers.get('cache-control'),'private, no-cache');
assert.equal((await request(imagePath,undefined,'GET',{'If-None-Match':image.headers.get('etag')})).status,304);
assert.equal((await request('/portfolio',{titulo:'Projeto de teste HTTP',tecnologias:'JavaScript, D1'})).status,303);
assert.equal((await request('/perfil?aba=projetos')).status,200);
await request('/logout',{});await request('/forgot-password');
const newPassword=crypto.randomUUID()+'@Aa1';
const recovered=await request('/reset-password',{email:code,recovery_code:recovery,password:newPassword,password_confirmation:newPassword});
assert.equal(recovered.status,200,'Recuperação por código falhou.');assert.match(recovered.html,/Senha atualizada/);
assert.ok(recovered.html.match(/id="recovery-code"[^>]*>([^<]+)</)?.[1]);
await request('/forgot-password');assert.equal((await request('/reset-password',{email:code,recovery_code:recovery,password:newPassword,password_confirmation:newPassword})).status,422);
await request('/login');assert.equal((await request('/login',{email:code,password:newPassword})).status,303);password=newPassword;
await request('/profile');assert.equal((await request('/profile',{password},'DELETE')).status,303);
assert.equal((await request('/feed')).location,'/login');
console.log('Workers + D1 + R2: cadastro, recuperação, login, upload e ETag privado, feed, curtida/comentário assíncronos, portfólio e exclusão da conta de teste validados.');
