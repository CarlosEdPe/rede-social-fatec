-- Demonstracao independente: somente dados ficticios, sem importar contas reais.
CREATE DATABASE IF NOT EXISTS fatec_bd_didatico CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fatec_bd_didatico;
CREATE TABLE IF NOT EXISTS usuarios (
 id INT PRIMARY KEY, nome VARCHAR(100) NOT NULL
);
CREATE TABLE IF NOT EXISTS comunidades (
 id INT PRIMARY KEY, nome VARCHAR(100) NOT NULL, status VARCHAR(12) NOT NULL
);
CREATE TABLE IF NOT EXISTS postagens (
 id INT PRIMARY KEY, user_id INT NOT NULL, comunidade_id INT NOT NULL,
 created_at DATETIME NOT NULL, visibilidade VARCHAR(12) NOT NULL DEFAULT 'publica',
 FOREIGN KEY (user_id) REFERENCES usuarios(id),
 FOREIGN KEY (comunidade_id) REFERENCES comunidades(id),
 INDEX posts_community_date (comunidade_id,created_at)
);
INSERT IGNORE INTO usuarios VALUES (1,'Pessoa ficticia A'),(2,'Pessoa ficticia B');
INSERT IGNORE INTO comunidades VALUES (1,'Banco de Dados','ativo'),(2,'Sem atividade','ativo'),(3,'Pendente','pendente');
INSERT IGNORE INTO postagens VALUES
 (1,1,1,'2026-01-10 10:00:00','publica'),
 (2,2,1,'2026-01-20 10:00:00','publica'),
 (3,1,1,'2026-02-10 10:00:00','publica'),
 (4,1,1,'2026-01-10 10:00:00','privada');
