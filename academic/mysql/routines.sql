USE fatec_bd_didatico;
DELIMITER //
DROP PROCEDURE IF EXISTS atividade_comunidades //
CREATE PROCEDURE atividade_comunidades(IN p_inicio DATETIME, IN p_fim DATETIME, IN p_minimo INT)
SQL SECURITY INVOKER
READS SQL DATA
BEGIN
 IF p_inicio IS NULL OR p_fim IS NULL OR p_fim<=p_inicio
    OR DATEDIFF(p_fim,p_inicio)>366 OR p_minimo IS NULL OR p_minimo<0 THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Filtros invalidos';
 END IF;
 SELECT co.id,co.nome,COUNT(p.id) publicacoes,COUNT(DISTINCT p.user_id) autores
 FROM comunidades co LEFT JOIN postagens p ON p.comunidade_id=co.id
   AND p.created_at>=p_inicio AND p.created_at<p_fim AND p.visibilidade='publica'
 WHERE co.status='ativo'
 GROUP BY co.id,co.nome HAVING COUNT(p.id)>=p_minimo
 ORDER BY publicacoes DESC,co.id;
END //
DROP PROCEDURE IF EXISTS atividade_mensal //
CREATE PROCEDURE atividade_mensal(IN p_inicio DATETIME, IN p_fim DATETIME, IN p_minimo INT)
SQL SECURITY INVOKER
READS SQL DATA
BEGIN
 IF p_inicio IS NULL OR p_fim IS NULL OR p_fim<=p_inicio
    OR DATEDIFF(p_fim,p_inicio)>366 OR p_minimo IS NULL OR p_minimo<0 THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Filtros invalidos';
 END IF;
 SELECT co.id,co.nome,DATE_FORMAT(p.created_at,'%Y-%m') mes,COUNT(p.id) publicacoes
 FROM comunidades co JOIN postagens p ON p.comunidade_id=co.id
 WHERE co.status='ativo' AND p.visibilidade='publica' AND p.created_at>=p_inicio AND p.created_at<p_fim
 GROUP BY co.id,co.nome,DATE_FORMAT(p.created_at,'%Y-%m')
 HAVING COUNT(p.id)>=p_minimo ORDER BY mes,co.id;
END //
DROP FUNCTION IF EXISTS percentual_participacao //
CREATE FUNCTION percentual_participacao(p_parte INT,p_total INT)
RETURNS DECIMAL(10,2) DETERMINISTIC NO SQL SQL SECURITY INVOKER
RETURN CASE WHEN p_parte IS NULL OR p_total IS NULL OR p_total<=0 OR p_parte<0 THEN 0
 ELSE ROUND(p_parte*100.0/p_total,2) END //
DELIMITER ;
