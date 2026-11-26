import { session, secure, requireThat, equal, fail, redirect, returnPath, throttle, one, rows, now } from './core.js';
import { authPaths, authAction, profileAction } from './accounts.js';
import { socialAction, postById } from './social.js';
import { reportsPage, reportData } from './reports.js';
import { safeEvent } from './observability.js';
import { layout, commentsList, authPage, feedPage, postPage, profilePage, settingsPage, communitiesPage, communityPage, messagesPage, projectPage, contentsPage, moderationPage } from './views.js';

// Routing stays explicit: a GET never performs a form action.
function allowedMutation(path,method){
  if(authPaths.has(path)) return method===(path==='/password'?'PUT':'POST');
  if(path==='/profile') return ['PATCH','DELETE'].includes(method);
  if(path==='/perfil/imagens') return method==='PATCH';
  if(/^\/portfolio\/\d+$/.test(path)) return ['PATCH','DELETE'].includes(method);
  if(/^\/feed\/\d+$/.test(path)||/^\/projetos\/\d+\/interacoes\/\d+$/.test(path)) return method==='DELETE';
  if(/^\/moderacao\/conteudos\/\d+$/.test(path)) return ['PATCH','DELETE'].includes(method);
  return method==='POST' && (
    ['/feed','/perfil/publicacoes','/comunidades','/mensagens','/portfolio','/moderacao/conteudos'].includes(path)||
    /^\/feed\/\d+\/(comentarios|curtidas|denuncias|compartilhar)$/.test(path)||
    /^\/comunidades\/[a-z0-9-]+\/(participacao|publicacoes)$/.test(path)||
    /^\/projetos\/\d+\/interacoes$/.test(path)||
    /^\/moderacao\/(comunidades|denuncias)\/\d+\/analisar$/.test(path));
}
async function bodyForm(request){
  const limit=7*1024*1024;
  requireThat(Number(request.headers.get('Content-Length')||0)<=limit,413,'Envio muito grande. O limite total é 7 MB.');
  const reader=request.body?.getReader();
  const chunks=[];let total=0;
  if(reader)for(;;){const{done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();fail(413,'Envio muito grande. O limite total é 7 MB.');}chunks.push(value);}
  const data=new Uint8Array(total);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
  try { return await new Response(data,{headers:{'Content-Type':request.headers.get('Content-Type')||''}}).formData(); }
  catch { fail(400,'Formato de formulário inválido.'); }
}
async function media(c){
  requireThat(c.user,403,'Entre na sua conta para ver imagens.');
  const key=c.url.pathname.slice(7);
  requireThat(/^(postagens|perfis)\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/.test(key));
  const owner=await one(c,'SELECT user_id FROM perfis WHERE avatar=? OR capa=?',key,key);
  if(owner && owner.user_id!==c.user.id){
    const p=await one(c,'SELECT perfil_publico FROM perfis WHERE user_id=?',owner.user_id);
    // Avatars are also shown next to public posts and in private conversations.
    const publicUse=await one(c,`SELECT p.id FROM postagens p LEFT JOIN comunidades co ON co.id=p.comunidade_id WHERE p.user_id=? AND p.visibilidade='publica' AND (p.comunidade_id IS NULL OR co.status='ativo') LIMIT 1`,owner.user_id);
    const conversation=await one(c,'SELECT id FROM mensagens WHERE (remetente_id=? AND destinatario_id=?) OR (remetente_id=? AND destinatario_id=?) LIMIT 1',owner.user_id,c.user.id,c.user.id,owner.user_id);
    requireThat(p?.perfil_publico||((publicUse||conversation)&&key!==(await one(c,'SELECT capa FROM perfis WHERE user_id=?',owner.user_id))?.capa),404);
  }else if(!owner){
    requireThat(await one(c,`SELECT p.id FROM postagens p LEFT JOIN comunidades co ON co.id=p.comunidade_id WHERE p.imagem=? AND p.visibilidade='publica' AND (p.comunidade_id IS NULL OR co.status='ativo')`,key));
  }
  const object=await c.env.BUCKET.get(key);requireThat(object);
  const etag=object.httpEtag||`"${key.split('/').pop()}"`;
  const headers=new Headers({'Content-Type':object.httpMetadata?.contentType||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-cache','ETag':etag,'Vary':'Cookie'});
  if(c.request.headers.get('If-None-Match')?.split(',').map(s=>s.trim()).includes(etag)){
    await object.body?.cancel?.();
    return new Response(null,{status:304,headers});
  }
  return new Response(object.body,{headers});
}
async function getPage(c){
  const path=c.url.pathname;let m;
    if(path==='/')return redirect(c,c.user?'/feed':'/login');
    if(['/login','/register'].includes(path)&&c.user)return redirect(c,'/feed');
    if(path==='/verify-email')return redirect(c,c.user?'/feed':'/login');
    if(['/login','/register','/forgot-password','/reset-password'].includes(path))return authPage(c);
    if(!c.user)return redirect(c,'/login');
    if(path==='/profile')return settingsPage(c);
    if(path==='/confirm-password')return authPage(c);
    if(path.startsWith('/media/'))return media(c);
    if(path==='/feed')return feedPage(c);
    if((m=path.match(/^\/feed\/(\d+)$/)))return postPage(c,Number(m[1]));
    if(path==='/perfil')return profilePage(c);
    if((m=path.match(/^\/pessoas\/(\d+)$/)))return profilePage(c,Number(m[1]));
    if(path==='/portfolio')return redirect(c,'/perfil?aba=projetos');
    if((m=path.match(/^\/projetos\/(\d+)$/)))return projectPage(c,Number(m[1]));
    if(path==='/comunidades')return communitiesPage(c);
    if((m=path.match(/^\/comunidades\/([a-z0-9-]+)$/)))return communityPage(c,m[1]);
    if(path==='/mensagens'){
      const id=c.url.searchParams.get('pessoa');
      if(id){requireThat(/^\d+$/.test(id),422,'Selecione uma pessoa.');return redirect(c,`/mensagens/${id}`);}
      return messagesPage(c);
    }
    if((m=path.match(/^\/mensagens\/(\d+)$/)))return messagesPage(c,Number(m[1]));
    if((m=path.match(/^\/(aviso|noticia)\/conteudos(?:\/(\d+))?$/)))return contentsPage(c,m[1],m[2]?Number(m[2]):null);
    if(path==='/moderacao')return moderationPage(c);
    if(path==='/relatorios')return reportsPage(c);
    if(path==='/relatorios.json')return new Response(JSON.stringify(await reportData(c),null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="relatorios-fatec.json"'}});
    fail(404,'Página não encontrada.');
}
async function route(c){
  const path=c.url.pathname;
  if(['GET','HEAD'].includes(c.request.method))return getPage(c);
  requireThat(['POST','PATCH','PUT','DELETE'].includes(c.request.method),405,'Método não permitido.');
  c.form=await bodyForm(c.request);
  c.method=c.request.method==='POST'?(c.form.get('_method')||'POST'):c.request.method;
  requireThat(allowedMutation(path,c.method),405,'Método não permitido.');
  const origin=c.request.headers.get('Origin');
  requireThat((!origin||origin===c.url.origin)&&equal(c.form.get('_csrf'),c.session.csrf),403,'Formulário expirado ou inválido. Atualize a página e tente novamente.');
  c.enhanced=c.wantsJson&&c.method==='POST'&&/^\/feed\/\d+\/(curtidas|comentarios)$/.test(path);
  if(authPaths.has(path))return authAction(c);
  requireThat(c.user,401,'Entre na sua conta para continuar.');
  await throttle(c,'actions',60);
  if(path==='/profile')return profileAction(c);
  if(path==='/perfil/imagens')return profileAction(c);
  const response=await socialAction(c);requireThat(response,404,'Ação não encontrada.');
  if(c.enhanced){
    const postId=Number(path.split('/')[2]),post=await postById(c,postId);
    const data=await response.json();delete data.redirect;
    data.post={id:postId,liked:!!post.usuario_curtiu,likes:post.reacoes_count,comments:post.comentarios_count};
    if(path.endsWith('/comentarios')){
      const full=c.form.get('_view')==='detail';
      post.comentarios=await rows(c,'SELECT cm.*,u.name FROM comentarios cm JOIN users u ON u.id=cm.user_id WHERE cm.postagem_id=? ORDER BY cm.id DESC LIMIT ?',postId,full?20:3);
      data.commentsHtml=commentsList(post,full);
    }
    return Response.json(data);
  }
  return response;
}
export default {
  async fetch(request,env,ctx){
    const c={request,env,ctx,requestId:crypto.randomUUID(),url:new URL(request.url),wantsJson:request.headers.get('Accept')?.includes('application/json'),metrics:{start:performance.now(),dbTrips:0,dbStatements:0,dbMs:0}};
    if(env.MAINTENANCE_MODE==='true'&&!['GET','HEAD'].includes(request.method))return secure(new Response('Estamos atualizando a rede. Tente novamente em alguns minutos.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Retry-After':'120'}}),c);
    if(c.url.pathname.startsWith('/assets/')){
      if(!['GET','HEAD'].includes(request.method))return new Response('Método não permitido.',{status:405});
      return env.ASSETS.fetch(request);
    }
    if(c.url.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain'}});
    if(c.url.pathname==='/favicon.ico')return new Response(null,{status:204});
    try {
      requireThat(env.DB,503,'O banco de dados ainda não foi configurado.');
      await session(c);
      const response=secure(await route(c),c);
      return request.method==='HEAD'?new Response(null,response):response;
    }catch(error){
      const status=error.status||500;
      if(status===500)safeEvent(c,'request_failed',status);
      else if(status===403)safeEvent(c,'access_denied',status);
      else if(status===422&&c.url.pathname==='/login')safeEvent(c,'login_rejected',status);
      const {esc}=await import('./core.js');
      const message=status===500?`Não foi possível concluir a operação. Referência: ${c.requestId}.`:error.message;
      if(c.wantsJson)return secure(Response.json({error:message,field:error.field||null,...(status===401?{login:'/login'}:{})},{status}),c);
      if(status===422&&c.form){
        const action=c.url.pathname;
        const fallback=['/login','/register','/forgot-password','/reset-password','/confirm-password'].includes(action)?action:action.startsWith('/portfolio')?'/perfil?aba=projetos':['/profile','/perfil/imagens','/password','/recovery-code'].includes(action)?'/profile':'/feed';
        c.failedAction=action;c.validationError=error;c.validationStatus=status;
        c.url=new URL(returnPath(c,fallback),c.url.origin);
        try{return secure(await getPage(c),c);}catch{/* Fall back to a safe error response if the original page is unavailable. */}
      }
      const content=`<section class="panel panel-body"><h1 class="page-title">${status===404?'Página não encontrada':'Não foi possível continuar'}</h1><p class="prose" role="alert">${esc(message)}</p><a href="${esc(c.url.pathname)}">Voltar ao formulário</a> · <a href="/">Página inicial</a></section>`;
      let response;
      try { response=await layout(c,String(status),content,status); }
      catch { response=new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8'}}); }
      return secure(response,c);
    }
  },
  async scheduled(_controller,env,ctx){
    ctx.waitUntil(env.DB.batch([
      env.DB.prepare('DELETE FROM web_sessions WHERE expires<?').bind(now()),
      env.DB.prepare('DELETE FROM account_tokens WHERE expires<?').bind(now()),
      env.DB.prepare('DELETE FROM rate_limits WHERE expires<?').bind(now()),
    ]));
  },
};
