-- Catálogo inicial, sem usuários ou senhas de demonstração.
INSERT INTO cursos(nome,sigla) VALUES ('Análise e Desenvolvimento de Sistemas','ADS') ON CONFLICT(sigla) DO NOTHING;
INSERT INTO comunidades(nome,slug,descricao,tipo,oficial,status)
 VALUES ('Avisos Gerais FATEC','avisos-gerais-fatec','Comunicados institucionais para estudantes.','alunos',1,'ativo')
 ON CONFLICT(slug) DO NOTHING;
