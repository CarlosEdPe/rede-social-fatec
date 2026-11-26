import { one, rows, run, stmt, batch, field, integer, choice, requireThat, upload, redirect, returnPath, slugify, randomToken, admin, audit, linkField, page } from './core.js';

const visible = "p.visibilidade='publica' AND (p.comunidade_id IS NULL OR co.status='ativo')";
const postSelect = `SELECT p.*,u.name,pr.avatar,co.nome comunidade_nome,co.slug comunidade_slug,
 (SELECT COUNT(*) FROM comentarios cm WHERE cm.postagem_id=p.id) comentarios_count,
 (SELECT COUNT(*) FROM reacoes r WHERE r.postagem_id=p.id AND r.tipo='curtida') reacoes_count,
 EXISTS(SELECT 1 FROM reacoes r WHERE r.postagem_id=p.id AND r.user_id=? AND r.tipo='curtida') usuario_curtiu
 FROM postagens p JOIN users u ON u.id=p.user_id LEFT JOIN perfis pr ON pr.user_id=u.id LEFT JOIN comunidades co ON co.id=p.comunidade_id`;
export async function posts(c, filter = '1=1', params = [], size = 10) {
  const p = page(c, size), order = c.url.searchParams.get('ordem') === 'populares' ? 'reacoes_count DESC,p.id DESC' : 'p.id DESC';
  const list = await rows(c, `${postSelect} WHERE ${visible} AND (${filter}) ORDER BY ${order} LIMIT ? OFFSET ?`, c.user.id, ...params, size + 1, p.offset);
  const more = list.length > size; list.splice(size);
  if(!list.length)return {list,more,page:p.n};
  const ids=list.map(post=>post.id),sharedIds=[...new Set(list.map(post=>post.postagem_compartilhada_id).filter(Boolean))];
  const [comments,originals]=await Promise.all([
    rows(c,`SELECT * FROM (SELECT cm.*,u.name,ROW_NUMBER() OVER(PARTITION BY cm.postagem_id ORDER BY cm.id DESC) AS position FROM comentarios cm JOIN users u ON u.id=cm.user_id WHERE cm.postagem_id IN (${ids.map(()=>'?').join(',')})) WHERE position<=3 ORDER BY postagem_id,id DESC`,...ids),
    sharedIds.length?rows(c,`${postSelect} WHERE ${visible} AND p.id IN (${sharedIds.map(()=>'?').join(',')})`,c.user.id,...sharedIds):Promise.resolve([]),
  ]);
  const commentsByPost=new Map(),originalById=new Map(originals.map(post=>[post.id,post]));
  for(const comment of comments){if(!commentsByPost.has(comment.postagem_id))commentsByPost.set(comment.postagem_id,[]);commentsByPost.get(comment.postagem_id).push(comment);}
  for (const post of list) {
    post.comentarios=commentsByPost.get(post.id)||[];
    post.original=originalById.get(post.postagem_compartilhada_id);
  }
  return { list, more, page: p.n };
}
export async function postById(c, id) {
  const post = await one(c, `${postSelect} WHERE ${visible} AND p.id=?`, c.user.id, id);
  requireThat(post);
  return post;
}
export async function community(c, slug, allowPending = true) {
  const co = await one(c, `SELECT co.*,pa.nome parent_nome,pa.slug parent_slug,
    (SELECT COUNT(*) FROM membros_comunidade m WHERE m.comunidade_id=co.id) membros_count,
    EXISTS(SELECT 1 FROM membros_comunidade m WHERE m.comunidade_id=co.id AND m.user_id=?) participa
    FROM comunidades co LEFT JOIN comunidades pa ON pa.id=co.parent_id WHERE co.slug=?`, c.user.id, slug);
  requireThat(co && (co.status === 'ativo' || (allowPending && co.criada_por === c.user.id)));
  return co;
}
export async function project(c, id) {
  const p = await one(c, `SELECT p.*,u.name,pr.avatar,pr.perfil_publico FROM projetos p JOIN users u ON u.id=p.user_id
    LEFT JOIN perfis pr ON pr.user_id=u.id WHERE p.id=?`, id);
  requireThat(p && (p.user_id === c.user.id || (p.publicado && p.perfil_publico !== 0)));
  p.tecnologias = await rows(c, 'SELECT t.* FROM tecnologias t JOIN projeto_tecnologias pt ON pt.tecnologia_id=t.id WHERE pt.projeto_id=?', p.id);
  return p;
}
async function newPost(c, communityId = null, imageAllowed = false) {
  const text = field(c, 'conteudo', 2000, !imageAllowed);
  const image = imageAllowed ? await upload(c, 'imagem', `postagens/${c.user.id}`) : null;
  requireThat(text || image, 422, 'Escreva uma publicação ou selecione uma imagem.', 'conteudo');
  try { await run(c, 'INSERT INTO postagens(user_id,comunidade_id,conteudo,imagem) VALUES(?,?,?,?)', c.user.id, communityId, text, image); }
  catch (e) { if (image) await c.env.BUCKET.delete(image); throw e; }
}
function techNames(c) {
  const names = [...new Set(field(c, 'tecnologias', 300, false).split(',').map(s => s.trim()).filter(Boolean))].slice(0, 12);
  requireThat(names.every(n => n.length <= 50), 422, 'Cada tecnologia aceita até 50 caracteres.');
  return names;
}
function techStatements(c, id, names) {
  const queries = [stmt(c, 'DELETE FROM projeto_tecnologias WHERE projeto_id=?', id)];
  for (const name of names) {
    const slug = slugify(name);
    queries.push(stmt(c, 'INSERT INTO tecnologias(nome,slug) VALUES(?,?) ON CONFLICT(slug) DO NOTHING', name, slug));
    queries.push(stmt(c, 'INSERT OR IGNORE INTO projeto_tecnologias(projeto_id,tecnologia_id) SELECT ?,id FROM tecnologias WHERE slug=?', id, slug));
  }
  return queries;
}
export async function socialAction(c) {
  const path = c.url.pathname;
  let m;
  if (path === '/feed' || path === '/perfil/publicacoes') {
    const co = path === '/feed' ? integer(c, 'comunidade_id', true) : null;
    if (co) requireThat(await one(c, "SELECT co.id FROM comunidades co JOIN membros_comunidade mc ON mc.comunidade_id=co.id WHERE co.id=? AND mc.user_id=? AND co.status='ativo'", co, c.user.id), 403, 'Entre na comunidade antes de publicar.');
    await newPost(c, co, path === '/feed');
    return redirect(c, path === '/feed' ? '/feed' : '/perfil', 'Publicação criada.');
  }
  if ((m = path.match(/^\/feed\/(\d+)(?:\/(comentarios|curtidas|denuncias|compartilhar))?$/))) {
    const post = await postById(c, Number(m[1]));
    const action = m[2];
    if (!action && c.method === 'DELETE') {
      requireThat(post.user_id === c.user.id, 403, 'Você só pode excluir suas próprias publicações.');
      await run(c, 'DELETE FROM postagens WHERE id=?', post.id);
      if (post.imagem) await c.env.BUCKET.delete(post.imagem);
      return redirect(c, '/feed', 'Publicação removida.');
    }
    requireThat(c.method === 'POST' && action, 405, 'Método não permitido.');
    if (action === 'comentarios') await run(c, 'INSERT INTO comentarios(postagem_id,user_id,conteudo) VALUES(?,?,?)', post.id, c.user.id, field(c, 'conteudo', 1000));
    if (action === 'curtidas') {
      const exists = await one(c, "SELECT id FROM reacoes WHERE postagem_id=? AND user_id=? AND tipo='curtida'", post.id, c.user.id);
      if (exists) await run(c, 'DELETE FROM reacoes WHERE id=?', exists.id);
      else await run(c, "INSERT OR IGNORE INTO reacoes(postagem_id,user_id,tipo) VALUES(?,?,'curtida')", post.id, c.user.id);
    }
    if (action === 'denuncias') await run(c, 'INSERT OR IGNORE INTO denuncias(denunciante_id,alvo_tipo,alvo_id,motivo,descricao) VALUES(?,?,?,?,?)', c.user.id, 'App\\Models\\Postagem', post.id, field(c, 'motivo', 100), field(c, 'descricao', 500, false));
    if (action === 'compartilhar') await run(c, 'INSERT INTO postagens(user_id,postagem_compartilhada_id,conteudo) VALUES(?,?,?)', c.user.id, post.id, field(c, 'comentario', 2000, false));
    return redirect(c, returnPath(c, `/feed/${post.id}`), action === 'denuncias' ? 'Denúncia enviada para análise.' : 'Publicação atualizada.');
  }
  if (path === '/comunidades') {
    const nome = field(c, 'nome', 80), descricao = field(c, 'descricao', 500), tipo = choice(c, 'tipo', ['disciplina','projeto','hobby','alunos']);
    const parent = integer(c, 'parent_id', true);
    if (parent) requireThat(await one(c, "SELECT id FROM comunidades WHERE id=? AND status='ativo'", parent), 422, 'Comunidade principal indisponível.');
    const slug = slugify(nome) + '-' + randomToken().slice(0, 8);
    await batch(c, [stmt(c, 'INSERT INTO comunidades(criada_por,parent_id,nome,slug,descricao,tipo) VALUES(?,?,?,?,?,?)', c.user.id, parent, nome, slug, descricao, tipo),
      stmt(c, "INSERT INTO membros_comunidade(comunidade_id,user_id,papel) SELECT id,?,'administrador' FROM comunidades WHERE slug=?", c.user.id, slug)]);
    return redirect(c, `/comunidades/${slug}`, 'Comunidade enviada para aprovação.');
  }
  if ((m = path.match(/^\/comunidades\/([a-z0-9-]+)\/(participacao|publicacoes)$/))) {
    const co = await community(c, m[1], false);
    if (m[2] === 'publicacoes') {
      requireThat(co.participa, 403, 'Entre na comunidade antes de publicar.');
      await newPost(c, co.id);
    } else if (co.participa) {
      requireThat(!co.oficial && co.criada_por !== c.user.id, 422, 'Não é possível sair de comunidades oficiais ou criadas por você.');
      await run(c, 'DELETE FROM membros_comunidade WHERE comunidade_id=? AND user_id=?', co.id, c.user.id);
    } else await run(c, 'INSERT OR IGNORE INTO membros_comunidade(comunidade_id,user_id) VALUES(?,?)', co.id, c.user.id);
    return redirect(c, `/comunidades/${co.slug}`, 'Comunidade atualizada.');
  }
  if (path === '/mensagens') {
    const recipient = integer(c, 'destinatario_id'), text = field(c, 'conteudo', 2000), replyId = integer(c, 'reply_to_id', true);
    requireThat(recipient !== c.user.id && await one(c, 'SELECT id FROM users WHERE id=?', recipient), 422, 'Selecione outra pessoa.');
    if (replyId) {
      const reply = await one(c, 'SELECT * FROM mensagens WHERE id=?', replyId);
      requireThat(reply && ((reply.remetente_id === c.user.id && reply.destinatario_id === recipient) || (reply.destinatario_id === c.user.id && reply.remetente_id === recipient)), 403, 'Essa mensagem não faz parte da conversa.');
    }
    await run(c, 'INSERT INTO mensagens(remetente_id,destinatario_id,reply_to_id,conteudo) VALUES(?,?,?,?)', c.user.id, recipient, replyId, text);
    return redirect(c, `/mensagens/${recipient}`, 'Mensagem enviada.');
  }
  if (path === '/portfolio' || (m = path.match(/^\/portfolio\/(\d+)$/))) {
    const p = m ? await one(c, 'SELECT * FROM projetos WHERE id=?', Number(m[1])) : null;
    if (m) requireThat(p && p.user_id === c.user.id, 403, 'Você só pode alterar seus próprios projetos.');
    if (c.method === 'DELETE') await run(c, 'DELETE FROM projetos WHERE id=?', p.id);
    else {
      const names = techNames(c);
      const values = [field(c, 'titulo', 120), field(c, 'descricao', 1000, false), linkField(c, 'link_repositorio'), linkField(c, 'link_projeto')];
      if (p) await batch(c, [stmt(c, 'UPDATE projetos SET titulo=?,descricao=?,link_repositorio=?,link_projeto=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', ...values, p.id), ...techStatements(c, p.id, names)]);
      else {
        const created = await one(c, 'INSERT INTO projetos(user_id,titulo,descricao,link_repositorio,link_projeto) VALUES(?,?,?,?,?) RETURNING id', c.user.id, ...values);
        await batch(c, techStatements(c, created.id, names));
      }
    }
    return redirect(c, '/perfil?aba=projetos', 'Portfólio atualizado.');
  }
  if ((m = path.match(/^\/projetos\/(\d+)\/interacoes(?:\/(\d+))?$/))) {
    const p = await project(c, Number(m[1]));
    if (m[2] && c.method === 'DELETE') {
      const inter = await one(c, 'SELECT * FROM projeto_interacoes WHERE id=? AND projeto_id=?', Number(m[2]), p.id);
      requireThat(inter);
      requireThat(inter.user_id === c.user.id || p.user_id === c.user.id || ['moderador','coordenador'].includes(c.user.tipo), 403, 'Você não pode remover essa contribuição.');
      await run(c, 'DELETE FROM projeto_interacoes WHERE id=?', inter.id);
    } else {
      requireThat(!m[2] && c.method === 'POST', 405, 'Método não permitido.');
      const parentId = integer(c, 'parent_id', true);
      const parent = parentId ? await one(c, 'SELECT * FROM projeto_interacoes WHERE id=? AND projeto_id=? AND parent_id IS NULL', parentId, p.id) : null;
      requireThat(!parentId || parent, 422, 'Selecione uma contribuição deste projeto.');
      const tipo = parent ? parent.tipo : choice(c, 'tipo', ['feedback','duvida']);
      await run(c, 'INSERT INTO projeto_interacoes(projeto_id,user_id,parent_id,tipo,conteudo) VALUES(?,?,?,?,?)', p.id, c.user.id, parentId, tipo, field(c, 'conteudo', 2000));
    }
    return redirect(c, `/projetos/${p.id}#discussao`, 'Discussão atualizada.');
  }
  if (path.startsWith('/moderacao')) return moderationAction(c);
  return null;
}
async function moderationAction(c) {
  admin(c);
  let m;
  if ((m = c.url.pathname.match(/^\/moderacao\/comunidades\/(\d+)\/analisar$/))) {
    const co = await one(c, "SELECT * FROM comunidades WHERE id=? AND status='pendente'", Number(m[1]));
    requireThat(co, 422, 'Esta comunidade já foi analisada.');
    const decision = choice(c, 'decisao', ['ativo','recusada']);
    await batch(c, [stmt(c, "UPDATE comunidades SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pendente'", decision, co.id),
      ...(co.oficial && decision === 'ativo' ? [stmt(c, 'INSERT OR IGNORE INTO membros_comunidade(comunidade_id,user_id) SELECT ?,id FROM users', co.id)] : []),
      audit(c, `comunidade_${decision}`, 'App\\Models\\Comunidade', co.id)]);
    return redirect(c, '/moderacao', 'Comunidade analisada.');
  }
  if ((m = c.url.pathname.match(/^\/moderacao\/denuncias\/(\d+)\/analisar$/))) {
    const report = await one(c, "SELECT * FROM denuncias WHERE id=? AND status='pendente'", Number(m[1]));
    requireThat(report, 422, 'Esta denúncia já foi analisada.');
    const decision = choice(c, 'decisao', ['resolvida','arquivada']), note = field(c, 'observacao', 500, false);
    await batch(c, [stmt(c, 'UPDATE denuncias SET status=?,analisada_por=?,analisada_em=CURRENT_TIMESTAMP,decisao=? WHERE id=?', decision, c.user.id, note || decision, report.id),
      audit(c, `denuncia_${decision}`, 'App\\Models\\Denuncia', report.id)]);
    return redirect(c, '/moderacao', 'Denúncia analisada.');
  }
  if ((m = c.url.pathname.match(/^\/moderacao\/conteudos(?:\/(\d+))?$/))) {
    const existing = m[1] ? await one(c, 'SELECT * FROM conteudos_campus WHERE id=?', Number(m[1])) : null;
    if (m[1]) requireThat(existing);
    let type = existing?.tipo;
    if (c.method === 'DELETE') await batch(c, [stmt(c, 'DELETE FROM conteudos_campus WHERE id=?', existing.id), audit(c, 'conteudo_removido', 'App\\Models\\ConteudoCampus', existing.id)]);
    else {
      type = choice(c, 'tipo', ['aviso','noticia']);
      const title = field(c, 'titulo', 180), content = field(c, 'conteudo', 5000);
      if (existing) await batch(c, [stmt(c, 'UPDATE conteudos_campus SET tipo=?,titulo=?,conteudo=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', type, title, content, existing.id), audit(c, 'conteudo_atualizado', 'App\\Models\\ConteudoCampus', existing.id)]);
      else {
        const created = await one(c, 'INSERT INTO conteudos_campus(user_id,tipo,titulo,conteudo) VALUES(?,?,?,?) RETURNING id', c.user.id, type, title, content);
        await batch(c, [audit(c, 'conteudo_criado', 'App\\Models\\ConteudoCampus', created.id)]);
      }
    }
    return redirect(c, `/${type}/conteudos`, 'Comunicação atualizada.');
  }
  return null;
}
