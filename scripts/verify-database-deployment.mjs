import assert from 'node:assert/strict';
const base='https://rede-social-fatec.carlosed-pe.workers.dev';
assert.ok(process.argv.includes('--allow-remote'),'Use --allow-remote para verificar a publicação do projeto.');
const checks=[];
assert.ok(process.env.FATEC_STUDENT_EMAIL&&process.env.FATEC_ADMIN_EMAIL&&process.env.FATEC_TEST_PASSWORD,'Defina FATEC_STUDENT_EMAIL, FATEC_ADMIN_EMAIL e FATEC_TEST_PASSWORD no ambiente.');
for(const [email,admin] of [[process.env.FATEC_STUDENT_EMAIL,false],[process.env.FATEC_ADMIN_EMAIL,true]]){
  let cookie='',csrf='';
  async function request(path,values){
    const headers={Cookie:cookie};let body;
    if(values){body=new FormData();for(const[k,v]of Object.entries(values))body.set(k,v);body.set('_csrf',csrf);}
    const response=await fetch(new URL(path,base),{method:values?'POST':'GET',headers,body,redirect:'manual',signal:AbortSignal.timeout(45000)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const text=await response.text();const token=text.match(/name="_csrf" value="([a-f0-9]+)"/);if(token)csrf=token[1];
    return {status:response.status,text,headers:response.headers};
  }
  await request('/login');assert.equal((await request('/login',{email,password:process.env.FATEC_TEST_PASSWORD})).status,303);
  try{
    const html=await request('/relatorios?inicio=2026-10-01&fim=2026-11-26&minimo=0');assert.equal(html.status,admin?200:403);
    const json=await request('/relatorios.json?inicio=2026-10-01&fim=2026-11-26&minimo=0');assert.equal(json.status,admin?200:403);
    if(admin){
      assert.match(json.headers.get('x-request-id'),/^[a-f0-9-]{36}$/);assert.equal(json.headers.get('cache-control'),'no-store');
      const data=JSON.parse(json.text);assert.ok(data.communities.length>=7);assert.ok(data.people.length>=9);
      assert.ok(data.communities.every(row=>Number.isFinite(row.media_comentarios)&&row.comentarios>=0));
      const filtered=JSON.parse((await request('/relatorios.json?inicio=2026-10-01&fim=2026-11-26&minimo=2')).text);
      assert.ok(filtered.months.every(row=>row.publicacoes>=2));assert.ok(filtered.people.every(row=>row.publicacoes>=2));
      assert.equal((await request('/relatorios?inicio=2026-02-30')).status,422);
      checks.push({role:'coordenacao',html:200,json:200,communities:data.communities.length,people:data.people.length,having:true,invalid_date:422,private_cache:true,correlation:true});
    }else checks.push({role:'aluno',html:403,json:403});
  }finally{await request('/logout',{});}
}
console.log(JSON.stringify({url:base,checks},null,2));
