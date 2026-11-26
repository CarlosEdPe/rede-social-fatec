import { esc, one, rows, run, readBatch, page, safeLink, admin, requireThat } from './core.js';
import { restoreForm } from './forms.js';
import { posts, postById, community, project } from './social.js';

export const text = value => `<p class="prose">${esc(value)}</p>`;
export const empty = message => `<p class="empty">${esc(message)}</p>`;
export const card = (title, body) => `<section class="panel"><h2 class="panel-title">${esc(title)}</h2><div class="panel-body">${body}</div></section>`;
export const hidden = (name, value) => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
export function form(c, action, body, method = 'POST', extra = '') {
  return `<form method="post" action="${esc(action)}" ${extra}>${hidden('_csrf', c.session.csrf)}${hidden('_method', method)}${hidden('_return', c.url.pathname + c.url.search)}${body}</form>`;
}
export const button = (label, className = '') => `<button class="campus-button ${className}">${esc(label)}</button>`;
export const input = (name, label, value = '', type = 'text', required = true, max = 255) => `<label class="field">${esc(label)}<input class="campus-input" name="${esc(name)}" id="${esc(name)}" type="${type}" value="${esc(value)}" maxlength="${max}" ${required ? 'required' : ''} ${type === 'password' ? 'autocomplete="new-password"' : ''}></label>`;
export const textarea = (name, label, value = '', max = 2000, required = true) => `<label class="field">${esc(label)}<textarea class="campus-input" name="${esc(name)}" rows="3" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
export const select = (name, label, options, value = '', required = true) => `<label class="field">${esc(label)}<select class="campus-input" name="${esc(name)}" ${required ? 'required' : ''}>${options.map(([v,l]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
export function avatar(user, large = false) {
  return `<span class="avatar ${large ? 'avatar-large' : ''}">${user.avatar ? `<img src="/media/${esc(user.avatar)}" alt="Foto de ${esc(user.name)}" width="${large?120:38}" height="${large?120:38}" loading="${large?'eager':'lazy'}" decoding="async">` : esc((user.name || '?').slice(0, 1).toUpperCase())}</span>`;
}
export function date(value) { return value ? new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z')).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : ''; }
export function pager(c, result) {
  const url = new URL(c.url); const current = result.page || 1;
  const link = n => { url.searchParams.set('page', n); return esc(url.pathname + url.search); };
  return `<nav class="pager" aria-label="Paginação">${current > 1 ? `<a href="${link(current-1)}">← Anteriores</a>` : '<span></span>'}<span>Página ${current}</span>${result.more ? `<a href="${link(current+1)}">Próximos →</a>` : '<span></span>'}</nav>`;
}
export async function layout(c, title, body, status = 200) {
  const user = c.user;
  const nav = [['/feed','Feed'],['/perfil','Perfil'],['/comunidades','Comunidades'],['/mensagens','Mensagens'],['/aviso/conteudos','Avisos'],['/noticia/conteudos','Notícias']];
  if (user && ['moderador','coordenador'].includes(user.tipo)) nav.push(['/moderacao','Moderação'],['/relatorios','Relatórios']);
  const flash = c.session?.flash;
  if (flash) await run(c, 'UPDATE web_sessions SET flash=NULL WHERE id=?', c.session.id);
  if(c.validationError){body=restoreForm(c,body);status=c.validationStatus||422;}
  return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} • Rede Social FATEC</title><link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script></head><body>
    <header class="topbar"><div class="topbar-inner"><a class="brand" href="/">Rede Social FATEC</a>${user ? `<div class="identity">${avatar(user)}<a href="/perfil">${esc(user.name)}</a>${form(c, '/logout', '<button class="logout">Sair</button>')}</div>` : '<span>Conexão acadêmica do campus</span>'}</div>
    ${user ? `<nav class="navigation" aria-label="Navegação principal">${nav.map(([url,label]) => `<a ${c.url.pathname.startsWith(url) ? 'class="active" aria-current="page"' : ''} href="${url}">${label}</a>`).join('')}</nav>` : ''}</header>
    <main class="container ${user ? '' : 'guest'}"><p id="interaction-status" class="notice" role="status" aria-live="polite"></p>${flash ? `<div class="notice" role="status">${esc(flash)}</div>` : ''}${body}</main><footer>Rede Social acadêmica da FATEC</footer></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
export async function authPage(c) {
  const path = c.url.pathname;
  const courses = path === '/register' ? await rows(c, 'SELECT * FROM cursos WHERE ativo=1 ORDER BY nome') : [];
  let title, content;
  if (path === '/register') {
    title = 'Criar conta';
    content = `<p class="page-subtitle">Cadastre seu e-mail institucional para participar da rede.</p>${!courses.length ? '<p class="notice">O catálogo de cursos precisa ser configurado antes dos cadastros.</p>' : ''}${form(c, '/register',
      input('name','Nome completo') + input('email','E-mail institucional','','email') + input('ra','Registro acadêmico (RA)','','text',true,30) +
      select('curso_id','Curso', courses.map(cu => [cu.id, cu.nome])) + select('semestre','Semestre', Array.from({ length:12 }, (_,i) => [i+1, `${i+1}º semestre`])) +
      select('turno','Turno',[['matutino','Matutino'],['vespertino','Vespertino'],['noturno','Noturno']]) + input('cidade','Cidade','','text',true,100) +
      input('password','Senha (mínimo de 8 caracteres)','','password',true,200) + input('password_confirmation','Confirme a senha','','password',true,200) + button('Criar conta'))}<p class="spaced">Já tem conta? <a href="/login">Entrar</a></p>`;
  } else if (path === '/forgot-password') {
    title = 'Recuperar senha';
    content = recoveryForm(c);
  } else if (path === '/reset-password') {
    title = 'Definir nova senha';
    content = recoveryForm(c);
  } else if (path === '/confirm-password') {
    title = 'Confirmar senha';
    content = form(c, path, input('current_password','Senha atual','','password') + button('Confirmar'));
  } else {
    title = 'Entrar na Rede Social';
    content = `<p class="page-subtitle">Use seu e-mail institucional ou RA.</p>${form(c, '/login', input('email','E-mail institucional ou RA') + input('password','Senha','','password',true,200) + '<label class="check"><input type="checkbox" name="remember"> Manter conectado</label>' + button('Entrar'))}<div class="auth-links"><a href="/forgot-password">Esqueceu a senha?</a><a href="/register">Criar conta</a></div>`;
  }
  return layout(c, title, `<section class="panel auth-panel"><h1 class="page-title">${title}</h1>${content}</section>`);
}
function recoveryForm(c) {
  return `<p class="page-subtitle">Use o código secreto que você guardou ao criar a conta.</p>${form(c,'/reset-password',input('email','E-mail institucional ou RA') + input('recovery_code','Código de recuperação','','text',true,100) + input('password','Nova senha','','password',true,200) + input('password_confirmation','Confirme a nova senha','','password',true,200) + button('Redefinir senha'))}<p class="spaced">Sem o código? Se ainda consegue entrar, gere outro em Editar perfil. Se perdeu a senha e o código, procure a coordenação.</p><a href="/login">Voltar para o login</a>`;
}
export async function recoveryCodePage(c,code,title) {
  return layout(c,title,`<section class="panel auth-panel reading"><h1 class="page-title">${esc(title)}</h1><p class="prose">Guarde seu código de recuperação em um lugar seguro. Você precisará dele se esquecer a senha.</p><code id="recovery-code" class="recovery-code">${esc(code)}</code><button type="button" class="campus-button secondary" id="copy-recovery">Copiar código</button><span id="copy-status" role="status"></span><p class="prose">Este código aparece somente agora. Não compartilhe com outras pessoas. Ao recuperar a senha, você receberá um novo código e o anterior deixará de funcionar.</p><a class="campus-button" href="${c.user?'/feed':'/login'}">Guardei meu código, continuar</a></section>`);
}
export function compose(c, action = '/feed', communities = []) {
  const isFeed = action === '/feed';
  return card('Criar publicação', form(c, action, textarea('conteudo','O que você quer compartilhar?', '', 2000, !isFeed) +
    (isFeed ? `<div class="compose-extras">${select('comunidade_id','Publicar em',[['','Meu feed'],...communities.map(co => [co.id,co.nome])], '', false)}<label class="field">Imagem (até 4 MB)<input type="file" name="imagem" accept="image/jpeg,image/png,image/webp"></label></div>` : '') + button('Publicar'), 'POST', 'enctype="multipart/form-data"'));
}
export function postCard(c, p, full = false) {
  const original = p.original;
  const enhance=!full||page(c,20).n===1;
  return `<article class="panel post" data-post-id="${p.id}"><div class="post-heading">${avatar(p)}<div><a href="/pessoas/${p.user_id}"><strong>${esc(p.name)}</strong></a><p class="muted"><a href="/feed/${p.id}">${date(p.created_at)}</a>${p.comunidade_slug ? ` · <a href="/comunidades/${esc(p.comunidade_slug)}">${esc(p.comunidade_nome)}</a>` : ''}</p></div></div>${text(p.conteudo)}
    ${p.imagem ? `<a href="/media/${esc(p.imagem)}"><img class="post-image" src="/media/${esc(p.imagem)}" alt="Imagem da publicação" loading="lazy"></a>` : ''}
    ${p.postagem_compartilhada_id ? `<div class="shared">${original ? `<a href="/feed/${original.id}"><strong>${esc(original.name)}</strong></a>${text(original.conteudo)}${original.imagem ? `<img class="post-image" src="/media/${esc(original.imagem)}" alt="Imagem compartilhada" loading="lazy">` : ''}` : 'Publicação original indisponível.'}</div>` : ''}
    <p class="muted" data-post-counts>${p.reacoes_count} curtidas · ${p.comentarios_count} comentários</p><div class="post-actions">${form(c, `/feed/${p.id}/curtidas`, `<button class="campus-button secondary" aria-pressed="${!!p.usuario_curtiu}">${p.usuario_curtiu ? 'Descurtir' : 'Curtir'}</button>`,'POST','data-async="like"')}<a href="/feed/${p.id}#comentarios">Comentar</a><details><summary>Compartilhar</summary>${form(c, `/feed/${p.id}/compartilhar`, textarea('comentario','Seu comentário','',2000,false) + button('Compartilhar'))}</details>
    <details><summary>Denunciar</summary>${form(c, `/feed/${p.id}/denuncias`, input('motivo','Motivo','','text',true,100) + textarea('descricao','Descrição','',500,false) + button('Enviar denúncia'))}</details>
    ${p.user_id === c.user.id ? form(c, `/feed/${p.id}`, '<button class="danger-link" data-confirm="Excluir esta publicação?">Excluir</button>', 'DELETE') : ''}</div>
    <div id="${full ? 'comentarios' : `comentarios-${p.id}`}" class="comments"><div data-comments-list>${commentsList(p,full)}</div>${form(c, `/feed/${p.id}/comentarios`, hidden('_view',full?'detail':'list') + textarea('conteudo','Escreva um comentário','',1000) + button('Comentar'),'POST',enhance?'data-async="comment"':'')}</div></article>`;
}
export function commentsList(p,full=false){
  return (p.comentarios||[]).map(cm=>`<div class="comment"><a href="/pessoas/${cm.user_id}"><strong>${esc(cm.name)}</strong></a>${text(cm.conteudo)}<small class="muted">${date(cm.created_at)}</small></div>`).join('')+(!full&&p.comentarios_count>3?`<a href="/feed/${p.id}#comentarios">Ver todos os comentários</a>`:'');
}
export async function feedPage(c) {
  const [result,[communities,trending,notices,[unread],suggestions]]=await Promise.all([posts(c),readBatch(c,[
    ["SELECT co.* FROM comunidades co JOIN membros_comunidade mc ON mc.comunidade_id=co.id WHERE mc.user_id=? AND co.status='ativo' ORDER BY co.oficial DESC,co.nome",c.user.id],
    ["SELECT co.*,COUNT(mc.id) membros_count FROM comunidades co LEFT JOIN membros_comunidade mc ON mc.comunidade_id=co.id WHERE co.status='ativo' GROUP BY co.id ORDER BY membros_count DESC LIMIT 3"],
    ['SELECT * FROM conteudos_campus ORDER BY id DESC LIMIT 4'],
    ['SELECT COUNT(*) total FROM mensagens WHERE destinatario_id=? AND lida_em IS NULL',c.user.id],
    [`SELECT u.id,u.name,p.avatar FROM users u JOIN perfis p ON p.user_id=u.id WHERE u.id!=? AND p.perfil_publico=1 ORDER BY CASE WHEN p.curso_id=? THEN 0 ELSE 1 END,u.name LIMIT 3`,c.user.id,c.user.curso_id],
  ])]);
  return layout(c, 'Feed', `<div class="feed-grid"><aside>${card('Seu espaço', `<div class="post-heading">${avatar(c.user)}<div><strong>${esc(c.user.name)}</strong><p class="muted">${esc(c.user.curso_nome)}</p></div></div><a class="menu-link" href="/perfil">Meu perfil e portfólio</a><a class="menu-link" href="/mensagens">Mensagens (${unread.total} não lidas)</a><a class="menu-link" href="/profile">Editar meus dados</a>`)}${card('Minhas comunidades', communities.map(co => `<a class="menu-link" href="/comunidades/${esc(co.slug)}">${esc(co.nome)}</a>`).join('') || empty('Você ainda não participa de comunidades.'))}</aside>
    <div><h1 class="page-title">Feed do campus</h1><p class="page-subtitle spaced">Publicações e conexões da comunidade acadêmica.</p>${compose(c, '/feed', communities)}<div class="sort"><a href="/feed">Mais recentes</a><a href="/feed?ordem=populares">Mais curtidas</a></div>${result.list.map(p => postCard(c,p)).join('') || empty('O feed está começando. Compartilhe a primeira publicação!')}${pager(c,result)}</div>
    <aside>${card('Comunidades em alta', trending.map(co => `<a class="menu-link" href="/comunidades/${esc(co.slug)}">${esc(co.nome)} <small>${co.membros_count} membros</small></a>`).join('') || empty('Nenhuma comunidade.'))}${card('Pessoas do campus', suggestions.map(u => `<a class="person-link" href="/pessoas/${u.id}">${avatar(u)}${esc(u.name)}</a>`).join('') || empty('Nenhuma sugestão no momento.'))}${card('No campus', notices.map(n => `<a class="menu-link" href="/${n.tipo}/conteudos/${n.id}"><span class="tag">${n.tipo === 'aviso' ? 'Aviso' : 'Notícia'}</span> ${esc(n.titulo)}</a>`).join('') || empty('Sem novidades no momento.'))}</aside></div>`);
}
export async function postPage(c, id) {
  const post = await postById(c, id), pg = page(c,20);
  post.comentarios = await rows(c, 'SELECT cm.*,u.name FROM comentarios cm JOIN users u ON u.id=cm.user_id WHERE postagem_id=? ORDER BY cm.id DESC LIMIT 21 OFFSET ?', id, pg.offset);
  const more = post.comentarios.length > 20; post.comentarios.splice(20);
  if (post.postagem_compartilhada_id) { try { post.original = await postById(c, post.postagem_compartilhada_id); } catch { /* Deleted or hidden original. */ } }
  return layout(c, 'Publicação', `<div class="reading"><a href="/feed">← Voltar ao feed</a><h1 class="page-title spaced">Publicação</h1>${postCard(c,post,true)}${pager(c,{page:pg.n,more})}</div>`);
}

function projectForm(c, p = {}) {
  const action = p.id ? `/portfolio/${p.id}` : '/portfolio';
  return form(c, action, input('titulo','Título',p.titulo,'text',true,120) + textarea('descricao','Descrição',p.descricao,1000,false) +
    input('link_repositorio','Link do repositório',p.link_repositorio,'url',false) + input('link_projeto','Link do projeto',p.link_projeto,'url',false) +
    input('tecnologias','Tecnologias (separadas por vírgula)',p.tecnologias?.map(t => t.nome).join(', '),'text',false,300) + button(p.id ? 'Salvar projeto' : 'Adicionar projeto'), p.id ? 'PATCH' : 'POST');
}
export async function profilePage(c, userId = c.user.id) {
  const own = userId === c.user.id;
  const u = own ? c.user : await one(c, `SELECT u.id,u.name,u.tipo,p.*,cu.nome curso_nome FROM users u JOIN perfis p ON p.user_id=u.id LEFT JOIN cursos cu ON cu.id=p.curso_id WHERE u.id=?`, userId);
  requireThat(u && (own || u.perfil_publico));
  // perfis.id differs from users.id; use the explicit route identity for actions.
  u.id = userId;
  const tab = c.url.searchParams.get('aba') === 'projetos' || c.url.searchParams.get('aba') === 'portfolio' ? 'projetos' : 'perfil';
  const [result,[projects,communities,[count]]]=await Promise.all([
    tab==='projetos'?Promise.resolve({list:[],page:1,more:false}):posts(c,'p.user_id=?',[userId]),
    readBatch(c,[
      [`SELECT * FROM projetos WHERE user_id=? ${own?'':'AND publicado=1'} ORDER BY id DESC`,userId],
      ["SELECT co.* FROM comunidades co JOIN membros_comunidade mc ON mc.comunidade_id=co.id WHERE mc.user_id=? AND co.status='ativo' ORDER BY co.oficial DESC,co.nome",userId],
      ['SELECT COUNT(*) total FROM postagens WHERE user_id=?',userId],
    ]),
  ]);
  const technologies=projects.length?await rows(c,`SELECT pt.projeto_id,t.* FROM tecnologias t JOIN projeto_tecnologias pt ON pt.tecnologia_id=t.id WHERE pt.projeto_id IN (${projects.map(()=>'?').join(',')})`,...projects.map(p=>p.id)):[];
  for(const p of projects)p.tecnologias=technologies.filter(t=>t.projeto_id===p.id);
  const base = own ? '/perfil' : `/pessoas/${userId}`;
  let activity = '';
  if (tab === 'projetos') {
    activity = `${own ? card('Novo projeto',projectForm(c)) : ''}${projects.map(p => card(p.titulo, `<p>${esc(p.descricao)}</p><p class="spaced">${p.tecnologias.map(t => `<span class="tag">${esc(t.nome)}</span>`).join(' ')}</p><a href="/projetos/${p.id}">Ver projeto e discussão →</a>${own ? `<details class="spaced"><summary>Editar projeto</summary>${projectForm(c,p)}${form(c, `/portfolio/${p.id}`, '<button class="danger-link" data-confirm="Excluir este projeto e suas discussões?">Excluir projeto</button>', 'DELETE')}</details>` : ''}`)).join('') || empty('Nenhum projeto cadastrado.')}`;
  } else activity = `${own ? compose(c,'/perfil/publicacoes') : ''}${result.list.map(p => postCard(c,p)).join('') || empty('Nenhuma publicação ainda.')}${pager(c,result)}`;
  const role = { aluno:'Estudante', moderador:'Moderador', coordenador:'Coordenação' }[u.tipo] || u.tipo;
  return layout(c, own ? 'Meu perfil' : u.name, `<section class="profile-banner">${u.capa ? `<img class="cover-image" src="/media/${esc(u.capa)}" alt="Capa do perfil">` : '<div class="cover-placeholder"></div>'}<div class="profile-summary">${avatar(u,true)}<div><h1 class="page-title">${esc(u.name)}</h1><p>${esc(role)} · ${esc(u.curso_nome)}</p></div>${own ? '<a class="campus-button secondary" href="/profile">Editar perfil</a>' : `<a class="campus-button" href="/mensagens/${userId}">Enviar mensagem</a>`}</div><nav class="profile-tabs"><a ${tab==='perfil'?'class="active"':''} href="${base}">Linha do tempo</a><a ${tab==='projetos'?'class="active"':''} href="${base}?aba=projetos">Portfólio (${projects.length})</a></nav></section>
  <div class="profile-grid"><aside>${card('Sobre', text(u.biografia || 'Compartilhe um pouco sobre você.') + `<dl class="about"><dt>Curso</dt><dd>${esc(u.curso_nome)}</dd><dt>Semestre</dt><dd>${esc(u.semestre || '—')}</dd><dt>Turno</dt><dd>${esc(u.turno)}</dd><dt>Cidade</dt><dd>${esc(u.cidade)}</dd></dl>`)}${card('Na rede', `<p>${communities.length} comunidades</p><p>${projects.length} projetos</p><p>${count.total} publicações</p>${own && ['moderador','coordenador'].includes(u.tipo) ? '<a href="/moderacao">Abrir painel de moderação →</a>' : ''}`)}${card('Comunidades', communities.map(co => `<a class="menu-link" href="/comunidades/${esc(co.slug)}">${esc(co.nome)}</a>`).join('') || empty('Nenhuma comunidade.'))}</aside><div>${activity}</div></div>`);
}
export async function settingsPage(c) {
  const u = c.user;
  const courses = await rows(c, 'SELECT * FROM cursos WHERE ativo=1 ORDER BY nome');
  return layout(c, 'Editar perfil', `<div class="reading"><h1 class="page-title spaced">Editar perfil</h1>${card('Meus dados',form(c,'/profile',
    input('name','Nome completo',u.name) + input('email','E-mail institucional',u.email,'email') + input('current_password','Senha atual (somente se alterar o e-mail)','','password',false,200) + select('curso_id','Curso',courses.map(cu=>[cu.id,cu.nome]),u.curso_id) +
    select('semestre','Semestre',Array.from({length:12},(_,i)=>[i+1,`${i+1}º semestre`]),u.semestre || 1) + select('turno','Turno',[['matutino','Matutino'],['vespertino','Vespertino'],['noturno','Noturno']],u.turno) +
    input('cidade','Cidade',u.cidade,'text',true,100) + textarea('biografia','Biografia',u.biografia,1000,false) + `<label class="check"><input type="checkbox" name="perfil_publico" value="1" ${u.perfil_publico?'checked':''}> Permitir que outras pessoas vejam meu perfil e portfólio</label>` + button('Salvar dados'),'PATCH'))}
    ${card('Foto e capa',form(c,'/perfil/imagens', `<label class="field">Foto de perfil (até 2 MB)<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp"></label><label class="check"><input type="checkbox" name="remover_avatar" value="1"> Remover foto atual</label><label class="field">Capa (até 4 MB)<input type="file" name="capa" accept="image/jpeg,image/png,image/webp"></label><label class="check"><input type="checkbox" name="remover_capa" value="1"> Remover capa atual</label>` + button('Salvar imagens'),'PATCH','enctype="multipart/form-data"'))}
    ${card('Alterar senha',form(c,'/password',input('current_password','Senha atual','','password') + input('password','Nova senha','','password',true,200) + input('password_confirmation','Confirme a nova senha','','password',true,200) + button('Alterar senha'),'PUT'))}
    ${card('Código de recuperação',`<p class="spaced">Gere outro código se perdeu o anterior. Ao gerar um novo, o código antigo deixa de funcionar.</p>${form(c,'/recovery-code',input('current_password','Confirme sua senha atual','','password') + button('Gerar novo código'))}`)}
    ${card('Excluir conta',`<p class="spaced">Esta ação exclui sua conta e seus conteúdos permanentemente.</p>${form(c,'/profile',input('password','Confirme sua senha','','password') + '<button class="campus-button danger" data-confirm="Excluir sua conta permanentemente?">Excluir minha conta</button>','DELETE')}`)}</div>`);
}
export async function communitiesPage(c) {
  const search = (c.url.searchParams.get('buscar') || '').slice(0,100), pg = page(c,12);
  const list = await rows(c, `SELECT co.*, (SELECT COUNT(*) FROM membros_comunidade m WHERE m.comunidade_id=co.id) membros_count,
    EXISTS(SELECT 1 FROM membros_comunidade m WHERE m.comunidade_id=co.id AND m.user_id=?) participa
    FROM comunidades co WHERE co.status='ativo' AND (co.nome LIKE ? OR co.descricao LIKE ?) ORDER BY co.oficial DESC,co.nome LIMIT 13 OFFSET ?`,c.user.id,`%${search}%`,`%${search}%`,pg.offset);
  const more=list.length>12; list.splice(12);
  const parents = await rows(c,"SELECT id,nome FROM comunidades WHERE status='ativo' AND parent_id IS NULL ORDER BY nome");
  const pending = await rows(c,"SELECT nome,slug,status FROM comunidades WHERE criada_por=? AND status!='ativo' ORDER BY id DESC",c.user.id);
  return layout(c,'Comunidades',`<h1 class="page-title">Comunidades</h1><p class="page-subtitle spaced">Encontre disciplinas, projetos e interesses em comum.</p><div class="two-columns"><div><form class="search" method="get"><input class="campus-input" name="buscar" value="${esc(search)}" placeholder="Buscar comunidade" aria-label="Buscar comunidade">${button('Buscar')}</form><div class="community-list">${list.map(co=>card(co.nome,`${co.oficial?'<span class="tag official">Oficial</span>':''}${text(co.descricao)}<p class="muted">${co.membros_count} membros · ${co.participa?'Você participa':'Aberta para participar'}</p><a href="/comunidades/${esc(co.slug)}">Abrir comunidade →</a>`)).join('') || empty('Nenhuma comunidade encontrada.')}</div>${pager(c,{page:pg.n,more})}</div><aside>${card('Criar comunidade',form(c,'/comunidades',input('nome','Nome','','text',true,80) + textarea('descricao','Descrição','',500) + select('tipo','Categoria',[['disciplina','Disciplina'],['projeto','Projeto'],['hobby','Hobby'],['alunos','Alunos']]) + select('parent_id','Comunidade principal',[['','Nenhuma'],...parents.map(co=>[co.id,co.nome])],'',false) + button('Enviar para aprovação')))}${pending.length ? card('Suas solicitações',pending.map(co=>`<a class="menu-link" href="/comunidades/${esc(co.slug)}">${esc(co.nome)} <span class="tag">${esc(co.status)}</span></a>`).join('')):''}</aside></div>`);
}
export async function communityPage(c, slug) {
  const co = await community(c,slug), result = await posts(c,'p.comunidade_id=?',[co.id]);
  const children = await rows(c,"SELECT nome,slug FROM comunidades WHERE parent_id=? AND status='ativo' ORDER BY nome",co.id);
  return layout(c,co.nome,`<div class="reading"><a href="/comunidades">← Comunidades</a><h1 class="page-title spaced">${esc(co.nome)}</h1>${card('Sobre a comunidade',text(co.descricao) + `<p class="muted">${co.membros_count} membros · ${esc(co.status)} ${co.oficial?'· Oficial':''}</p>${co.parent_slug?`<p>Parte de <a href="/comunidades/${esc(co.parent_slug)}">${esc(co.parent_nome)}</a></p>`:''}${co.status==='ativo'?form(c,`/comunidades/${esc(co.slug)}/participacao`,button(co.participa?'Sair da comunidade':'Participar','secondary')):''}`)}
    ${children.length?card('Subcomunidades',children.map(ch=>`<a class="menu-link" href="/comunidades/${esc(ch.slug)}">${esc(ch.nome)}</a>`).join('')):''}
    ${co.status==='pendente'?'<p class="notice">Sua comunidade está aguardando aprovação da moderação.</p>':''}${co.status==='ativo'&&co.participa?compose(c,`/comunidades/${esc(co.slug)}/publicacoes`):''}${result.list.map(p=>postCard(c,p)).join('') || empty('Nenhuma publicação nesta comunidade.')}${pager(c,result)}</div>`);
}
export async function messagesPage(c, personId) {
  const pg=page(c,100);
  const people=await rows(c,'SELECT u.id,u.name,p.avatar FROM users u LEFT JOIN perfis p ON p.user_id=u.id WHERE u.id!=? ORDER BY u.name LIMIT 500',c.user.id);
  const conversations=await rows(c,`SELECT u.id,u.name,p.avatar,m.conteudo,m.created_at,
    (SELECT COUNT(*) FROM mensagens un WHERE un.remetente_id=u.id AND un.destinatario_id=? AND un.lida_em IS NULL) nao_lidas
    FROM mensagens m JOIN users u ON u.id=CASE WHEN m.remetente_id=? THEN m.destinatario_id ELSE m.remetente_id END
    LEFT JOIN perfis p ON p.user_id=u.id WHERE m.id IN (SELECT MAX(id) FROM mensagens WHERE remetente_id=? OR destinatario_id=? GROUP BY CASE WHEN remetente_id=? THEN destinatario_id ELSE remetente_id END) ORDER BY m.id DESC`,c.user.id,c.user.id,c.user.id,c.user.id,c.user.id);
  let selected=null, messages=[],more=false;
  if(personId){
    selected=await one(c,'SELECT u.id,u.name,p.avatar FROM users u LEFT JOIN perfis p ON p.user_id=u.id WHERE u.id=? AND u.id!=?',personId,c.user.id);
    requireThat(selected);
    await run(c,'UPDATE mensagens SET lida_em=CURRENT_TIMESTAMP WHERE remetente_id=? AND destinatario_id=? AND lida_em IS NULL',personId,c.user.id);
    messages=await rows(c,`SELECT m.*,r.conteudo reply_conteudo FROM mensagens m LEFT JOIN mensagens r ON r.id=m.reply_to_id WHERE (m.remetente_id=? AND m.destinatario_id=?) OR (m.remetente_id=? AND m.destinatario_id=?) ORDER BY m.id DESC LIMIT 101 OFFSET ?`,c.user.id,personId,personId,c.user.id,pg.offset);
    more=messages.length>100; messages.splice(100); messages.reverse();
  }
  return layout(c,'Mensagens',`<h1 class="page-title spaced">Mensagens</h1><div class="messages-grid"><aside>${card('Conversas',conversations.map(p=>`<a class="conversation ${p.id===personId?'selected':''}" href="/mensagens/${p.id}">${avatar(p)}<div><strong>${esc(p.name)}</strong><p class="muted">${esc(p.conteudo.slice(0,60))}</p>${p.nao_lidas?`<span class="tag">${p.nao_lidas} não lidas</span>`:''}</div></a>`).join('')||empty('Suas conversas aparecerão aqui.'))}${card('Nova conversa',`<form action="/mensagens" method="get">${select('pessoa','Pessoa',[['','Selecione uma pessoa'],...people.map(p=>[p.id,p.name])])}${button('Conversar')}</form>`)}</aside>
    <section class="panel"><h2 class="panel-title">${selected?esc(selected.name):'Sua caixa de mensagens'}</h2><div class="panel-body">${selected?`<div class="chat">${messages.map(m=>`<article class="bubble ${m.remetente_id===c.user.id?'outgoing':''}">${m.reply_conteudo?`<blockquote>${esc(m.reply_conteudo)}</blockquote>`:''}${text(m.conteudo)}<small class="muted">${date(m.created_at)}${m.remetente_id===c.user.id?(m.lida_em?' · Lida':' · Enviada'):''}</small><button type="button" class="reply" data-reply-id="${m.id}">Responder</button></article>`).join('')||empty('Envie a primeira mensagem.')}</div>${pager(c,{page:pg.n,more})}${form(c,'/mensagens',hidden('destinatario_id',personId)+hidden('reply_to_id','')+'<p id="reply-status" class="muted" aria-live="polite"></p><button type="button" id="cancel-reply" hidden>Cancelar resposta</button>'+textarea('conteudo','Sua mensagem','',2000)+button('Enviar'))}`:empty('Escolha uma conversa ou procure uma pessoa para começar.')}</div></section></div>`);
}

export async function projectPage(c,id){
  const p=await project(c,id),pg=page(c,20);
  const list=await rows(c,'SELECT i.*,u.name FROM projeto_interacoes i JOIN users u ON u.id=i.user_id WHERE i.projeto_id=? AND i.parent_id IS NULL ORDER BY i.id DESC LIMIT 21 OFFSET ?',p.id,pg.offset);
  const more=list.length>20;list.splice(20);
  const deleteForm=i=>(i.user_id===c.user.id||p.user_id===c.user.id||['moderador','coordenador'].includes(c.user.tipo))?form(c,`/projetos/${p.id}/interacoes/${i.id}`,'<button class="danger-link" data-confirm="Excluir esta contribuição e suas respostas?">Excluir</button>','DELETE'):'';
  let discussion='';
  for(const i of list){
    const replies=await rows(c,'SELECT i.*,u.name FROM projeto_interacoes i JOIN users u ON u.id=i.user_id WHERE i.parent_id=? ORDER BY i.id LIMIT 100',i.id);
    discussion+=`<article class="discussion"><span class="tag">${i.tipo==='duvida'?'Dúvida':'Feedback'}</span><a href="/pessoas/${i.user_id}"><strong>${esc(i.name)}</strong></a>${text(i.conteudo)}<small class="muted">${date(i.created_at)}</small>${deleteForm(i)}${replies.map(r=>`<div class="comment"><a href="/pessoas/${r.user_id}"><strong>${esc(r.name)}</strong></a>${text(r.conteudo)}${deleteForm(r)}</div>`).join('')}<details><summary>Responder</summary>${form(c,`/projetos/${p.id}/interacoes`,hidden('parent_id',i.id)+textarea('conteudo','Sua resposta','',2000)+button('Responder'))}</details></article>`;
  }
  return layout(c,p.titulo,`<div class="reading"><a href="/pessoas/${p.user_id}?aba=projetos">← Portfólio de ${esc(p.name)}</a><h1 class="page-title spaced">${esc(p.titulo)}</h1>${card('Sobre o projeto',text(p.descricao)+`<p class="spaced">${p.tecnologias.map(t=>`<span class="tag">${esc(t.nome)}</span>`).join(' ')}</p><div class="post-actions">${[['Repositório',p.link_repositorio],['Abrir projeto',p.link_projeto]].filter(([,url])=>safeLink(url)).map(([label,url])=>`<a href="${esc(safeLink(url))}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`).join('')}</div>`)}<section id="discussao">${card('Dúvidas e feedbacks',form(c,`/projetos/${p.id}/interacoes`,select('tipo','Tipo de contribuição',[['feedback','Feedback'],['duvida','Dúvida']])+textarea('conteudo','Sua contribuição','',2000)+button('Publicar contribuição')))}${discussion||empty('Seja a primeira pessoa a contribuir.')}${pager(c,{page:pg.n,more})}</section></div>`);
}
function contentForm(c,item={}){
  return form(c,item.id?`/moderacao/conteudos/${item.id}`:'/moderacao/conteudos',select('tipo','Tipo',[['aviso','Aviso'],['noticia','Notícia']],item.tipo)+input('titulo','Título',item.titulo,'text',true,180)+textarea('conteudo','Conteúdo',item.conteudo,5000)+button(item.id?'Salvar alterações':'Publicar'),item.id?'PATCH':'POST');
}
export async function contentsPage(c,type,id){
  requireThat(['aviso','noticia'].includes(type));
  const title=type==='aviso'?'Avisos':'Notícias',isAdmin=['moderador','coordenador'].includes(c.user.tipo),pg=page(c,15);
  let list;
  if(id){const item=await one(c,'SELECT ct.*,u.name FROM conteudos_campus ct JOIN users u ON u.id=ct.user_id WHERE ct.id=? AND ct.tipo=?',id,type);requireThat(item);list=[item];}
  else list=await rows(c,'SELECT ct.*,u.name FROM conteudos_campus ct JOIN users u ON u.id=ct.user_id WHERE ct.tipo=? ORDER BY ct.id DESC LIMIT 16 OFFSET ?',type,pg.offset);
  const more=list.length>15;list.splice(15);
  return layout(c,title,`<div class="reading"><h1 class="page-title spaced">${title}</h1>${isAdmin&&!id?`<details class="panel panel-body"><summary>Publicar ${type==='aviso'?'aviso':'notícia'}</summary>${contentForm(c,{tipo:type})}</details>`:''}${list.map(n=>card(n.titulo,`<p class="muted">${esc(n.name)} · ${date(n.created_at)}</p>${text(n.conteudo)}${!id?`<a href="/${type}/conteudos/${n.id}">Abrir publicação →</a>`:''}${isAdmin?`<details class="spaced"><summary>Editar publicação</summary>${contentForm(c,n)}${form(c,`/moderacao/conteudos/${n.id}`,'<button class="danger-link" data-confirm="Excluir este conteúdo?">Excluir conteúdo</button>','DELETE')}</details>`:''}`)).join('')||empty('Nenhum conteúdo publicado.')}${!id?pager(c,{page:pg.n,more}):`<a href="/${type}/conteudos">← Voltar para ${title.toLowerCase()}</a>`}</div>`);
}
export async function moderationPage(c){
  admin(c);
  const communities=await rows(c,"SELECT co.*,u.name FROM comunidades co LEFT JOIN users u ON u.id=co.criada_por WHERE co.status='pendente' ORDER BY co.id DESC LIMIT 100");
  const reports=await rows(c,"SELECT d.*,u.name FROM denuncias d JOIN users u ON u.id=d.denunciante_id WHERE d.status='pendente' ORDER BY d.id DESC LIMIT 100");
  const logs=await rows(c,'SELECT l.*,u.name FROM logs_auditoria l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 50');
  return layout(c,'Moderação',`<h1 class="page-title">Painel de moderação</h1><p class="page-subtitle spaced">Analise solicitações e acompanhe decisões registradas.</p><div class="two-columns"><div>${card('Comunidades pendentes',communities.map(co=>`<article class="discussion"><h3>${esc(co.nome)}</h3><p class="muted">Solicitada por ${esc(co.name)}</p>${text(co.descricao)}${form(c,`/moderacao/comunidades/${co.id}/analisar`,select('decisao','Decisão',[['ativo','Aprovar'],['recusada','Recusar']])+button('Registrar decisão'))}</article>`).join('')||empty('Nenhuma comunidade pendente.'))}${card('Denúncias pendentes',reports.map(d=>`<article class="discussion"><strong>${esc(d.motivo)}</strong><p class="muted">Por ${esc(d.name)} · Alvo #${d.alvo_id}</p>${text(d.descricao)}${d.alvo_tipo==='App\\Models\\Postagem'?`<a href="/feed/${d.alvo_id}">Ver publicação denunciada</a>`:''}${form(c,`/moderacao/denuncias/${d.id}/analisar`,select('decisao','Decisão',[['resolvida','Resolvida'],['arquivada','Arquivada']])+textarea('observacao','Observação','',500,false)+button('Registrar decisão'))}</article>`).join('')||empty('Nenhuma denúncia pendente.'))}</div><aside>${card('Comunicação do campus',contentForm(c))}${card('Últimas 50 decisões',logs.map(l=>`<div class="audit"><strong>${esc(l.acao)}</strong><p>${esc(l.name||'Conta excluída')} · #${l.alvo_id}</p><small>${date(l.created_at)}</small></div>`).join('')||empty('Nenhuma decisão registrada.'))}</aside></div>`);
}

