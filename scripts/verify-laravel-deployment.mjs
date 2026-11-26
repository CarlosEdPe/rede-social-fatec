import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { esc } from '../src/core.js';

const source=JSON.parse(readFileSync(process.argv[2]||'migration-private/source-laravel.json','utf8'));
assert.ok(process.env.FATEC_TEST_PASSWORD,'Defina FATEC_TEST_PASSWORD no ambiente.');
const base='https://rede-social-fatec.carlosed-pe.workers.dev';
let checked=0;
for(const user of source.users){
  if(!user._demo_password_matches)continue;
  let cookie='',csrf='';
  async function request(path,values){
    const headers={Cookie:cookie};let body;
    if(values){body=new FormData();for(const[k,v]of Object.entries(values))body.set(k,v);body.set('_csrf',csrf);body.set('_method','POST');}
    const response=await fetch(new URL(path,base),{method:values?'POST':'GET',headers,body,redirect:'manual'});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const html=await response.text();const token=html.match(/name="_csrf" value="([a-f0-9]+)"/);if(token)csrf=token[1];
    return {status:response.status,html,location:response.headers.get('location')};
  }
  await request('/login');
  const login=await request('/login',{email:user.email,password:process.env.FATEC_TEST_PASSWORD});
  assert.equal(login.status,303,'Falha ao entrar em uma conta de demonstração importada.');assert.equal(login.location,'/feed');
  for(const path of ['/feed','/perfil','/perfil?aba=projetos','/comunidades','/mensagens','/aviso/conteudos','/noticia/conteudos']){
    const result=await request(path);assert.equal(result.status,200,`Falha na tela ${path}.`);
    if(path==='/perfil')assert.ok(result.html.includes(esc(user.name)),'O perfil não corresponde à conta importada.');
  }
  const moderation=await request('/moderacao');assert.equal(moderation.status,['moderador','coordenador'].includes(user.tipo)?200:403,'Papel da conta importada incorreto.');
  assert.equal((await request('/logout',{})).status,303);checked++;
}
console.log(`${checked} contas importadas: login, perfis, feed, portfólio, comunidades, mensagens, comunicação e permissões validados.`);
