import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const base=process.argv[2]||'https://rede-social-fatec.carlosed-pe.workers.dev';
const output=process.argv[3];
assert.ok(process.env.FATEC_TEST_EMAIL&&process.env.FATEC_TEST_PASSWORD,'Defina FATEC_TEST_EMAIL e FATEC_TEST_PASSWORD no ambiente.');
assert.ok(['rede-social-fatec.carlosed-pe.workers.dev','localhost','127.0.0.1'].includes(new URL(base).hostname));
let cookie='',csrf='';
async function request(path,values){
  const headers={Cookie:cookie};let body;
  if(values){body=new FormData();for(const[k,v]of Object.entries(values))body.set(k,v);body.set('_csrf',csrf);body.set('_method','POST');}
  const start=performance.now();
  const response=await fetch(new URL(path,base),{method:values?'POST':'GET',headers,body,redirect:'manual',signal:AbortSignal.timeout(60000)});
  const ttfb=performance.now()-start,html=await response.text();
  if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  const token=html.match(/name="_csrf" value="([a-f0-9]+)"/);if(token)csrf=token[1];
  return {status:response.status,html,ttfb_ms:Math.round(ttfb),total_ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(html),server_timing:response.headers.get('server-timing')};
}
await request('/login');assert.equal((await request('/login',{email:process.env.FATEC_TEST_EMAIL,password:process.env.FATEC_TEST_PASSWORD})).status,303,'Login de teste indisponível.');
await request('/feed');
const samples=[];
for(let i=0;i<4;i++){const r=await request('/feed');assert.equal(r.status,200);delete r.html;samples.push(r);console.log(`Amostra ${i+1}: ${r.ttfb_ms} ms, ${r.bytes} bytes`);}
await request('/logout',{});
const sorted=samples.map(s=>s.ttfb_ms).sort((a,b)=>a-b);
const report={url:base,date:new Date().toISOString(),route:'/feed',samples,median_ttfb_ms:(sorted[1]+sorted[2])/2};
if(output)writeFileSync(output,JSON.stringify(report,null,2));
console.log(`Mediana do feed: ${report.median_ttfb_ms} ms.`);
