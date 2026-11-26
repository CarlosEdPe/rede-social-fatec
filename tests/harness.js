import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from '../src/index.js';

class Statement {
  constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.db,this.sql,args);}
  async first(){this.db.metrics.queries++;return this.db.prepare(this.sql).get(...this.args)??null;}
  async all(){this.db.metrics.queries++;return {success:true,results:this.db.prepare(this.sql).all(...this.args)};}
  async run(){this.db.metrics.queries++;const r=this.db.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};}
}
export function environment(options={}){
  const db=new DatabaseSync(':memory:');
  const metrics={queries:0,batches:0};db.metrics=metrics;
  if(options.snapshotSql)db.exec(options.snapshotSql);
  else{
    for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
    db.exec(readFileSync(new URL('../seeds/catalog.sql',import.meta.url),'utf8'));
  }
  if(options.dataSql)db.exec(options.dataSql);
  const objects=new Map(),logs=[];
  const env={DEV_MODE:'true',LOGGER:record=>logs.push(record),DB:{
    prepare:sql=>new Statement(db,sql),
    async batch(statements){metrics.batches++;db.exec('BEGIN');try{const results=[];for(const s of statements)results.push(/^\s*(SELECT|WITH)\b/i.test(s.sql)?await s.all():await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}},
  },BUCKET:{
    async put(key,data,options){objects.set(key,{data:new Uint8Array(data),httpMetadata:options.httpMetadata});},
    async get(key){const obj=objects.get(key);return obj?{body:obj.data,httpMetadata:obj.httpMetadata}:null;},
    async delete(key){objects.delete(key);},
  },ASSETS:{async fetch(request){try{const path=new URL(request.url).pathname;return new Response(readFileSync(new URL('../public'+path,import.meta.url)),{headers:{'Content-Type':path.endsWith('.css')?'text/css':'text/javascript'}});}catch{return new Response('Not found',{status:404});}}}};
  return {env,db,objects,metrics,logs,client:()=>client(env)};
}
export function client(env){
  let cookie='',csrf='';
  const ctx={waitUntil:promise=>promise};
  const api={
    async request(path,init={}){
      const headers=new Headers(init.headers);if(cookie)headers.set('Cookie',cookie);
      const response=await worker.fetch(new Request('http://localhost'+path,{...init,headers}),env,ctx);
      const newCookie=response.headers.get('Set-Cookie');if(newCookie)cookie=newCookie.split(';')[0];
      const body=await response.text();
      const match=body.match(/name="_csrf" value="([a-f0-9]+)"/);if(match)csrf=match[1];
      return {status:response.status,headers:response.headers,body,location:response.headers.get('Location')};
    },
    get(path){return api.request(path);},
    post(path,values={},method='POST',includeCsrf=true,headers={}){
      const form=new FormData();for(const [key,value]of Object.entries(values))form.set(key,value);
      form.set('_method',method);if(includeCsrf)form.set('_csrf',csrf);
      return api.request(path,{method:'POST',body:form,headers});
    },
    async register(name,ra){
      await api.get('/register');
      const result=await api.post('/register',{name,email:`${ra}@aluno.cps.sp.gov.br`,ra,curso_id:'1',semestre:'4',turno:'noturno',cidade:'Guarulhos',password:'SenhaTeste@123',password_confirmation:'SenhaTeste@123'});
      if(result.status!==200)throw new Error(result.body);
      api.recoveryCode=result.body.match(/id="recovery-code"[^>]*>([^<]+)</)?.[1];
      if(!api.recoveryCode)throw new Error('Código de recuperação ausente.');
      await api.get('/feed');return result;
    },
  };
  return api;
}
