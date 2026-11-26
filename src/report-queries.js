// Each child relation is aggregated before joining, preventing COUNT/SUM fan-out.
export const communityReportSql = `WITH selected_posts AS (
  SELECT id,comunidade_id FROM postagens
  WHERE created_at>=? AND created_at<? AND visibilidade='publica'
), comment_totals AS (
  SELECT cm.postagem_id,COUNT(*) total FROM comentarios cm
  JOIN selected_posts p ON p.id=cm.postagem_id GROUP BY cm.postagem_id
), reaction_totals AS (
  SELECT r.postagem_id,COUNT(*) total FROM reacoes r
  JOIN selected_posts p ON p.id=r.postagem_id WHERE r.tipo='curtida' GROUP BY r.postagem_id
), members AS (
  SELECT comunidade_id,COUNT(*) total FROM membros_comunidade GROUP BY comunidade_id
)
SELECT co.id,co.nome,COALESCE(m.total,0) membros,COUNT(p.id) publicacoes,
 COALESCE(SUM(cm.total),0) comentarios,COALESCE(SUM(r.total),0) curtidas,
 COALESCE(ROUND(AVG(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),2),0) media_comentarios,
 COALESCE(MIN(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),0) minimo_comentarios,
 COALESCE(MAX(CASE WHEN p.id IS NOT NULL THEN COALESCE(cm.total,0) END),0) maximo_comentarios
FROM comunidades co LEFT JOIN selected_posts p ON p.comunidade_id=co.id
LEFT JOIN comment_totals cm ON cm.postagem_id=p.id
LEFT JOIN reaction_totals r ON r.postagem_id=p.id
LEFT JOIN members m ON m.comunidade_id=co.id
WHERE co.status='ativo'
GROUP BY co.id,co.nome,m.total ORDER BY publicacoes DESC,co.id LIMIT 101`;

export const monthlyReportSql = `SELECT co.id,co.nome,strftime('%Y-%m',p.created_at) mes,
 COUNT(p.id) publicacoes,COUNT(DISTINCT p.user_id) autores
FROM comunidades co JOIN postagens p ON p.comunidade_id=co.id
WHERE co.status='ativo' AND p.visibilidade='publica' AND p.created_at>=? AND p.created_at<?
GROUP BY co.id,co.nome,strftime('%Y-%m',p.created_at)
HAVING COUNT(p.id)>=?
ORDER BY mes DESC,publicacoes DESC,co.id LIMIT 101`;

export const memberReportSql = `SELECT u.id,u.name,COUNT(p.id) publicacoes,
 MIN(p.created_at) primeira_publicacao,MAX(p.created_at) ultima_publicacao
FROM users u LEFT JOIN postagens p ON p.user_id=u.id
 AND p.created_at>=? AND p.created_at<? AND p.visibilidade='publica'
 AND (p.comunidade_id IS NULL OR EXISTS(SELECT 1 FROM comunidades co WHERE co.id=p.comunidade_id AND co.status='ativo'))
GROUP BY u.id,u.name HAVING COUNT(p.id)>=?
ORDER BY publicacoes DESC,u.id LIMIT 101`;
