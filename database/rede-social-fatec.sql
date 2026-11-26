-- Rede Social FATEC - estrutura completa e catálogo inicial

-- Dialeto: SQLite / Cloudflare D1. Importar somente em um banco vazio.

-- Não contém usuários reais, senhas, sessões, mensagens ou códigos de recuperação.

-- Gerado por: node scripts/export-schema.mjs

PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- Migração: 0001_initial.sql
CREATE TABLE users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 email_verified_at TEXT, password TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'aluno' CHECK(tipo IN ('aluno','moderador','coordenador')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE cursos (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, sigla TEXT NOT NULL UNIQUE, ativo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE perfis (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 curso_id INTEGER REFERENCES cursos(id) ON DELETE SET NULL, ra TEXT NOT NULL UNIQUE,
 semestre INTEGER, turno TEXT, cidade TEXT, avatar TEXT, capa TEXT, biografia TEXT,
 perfil_publico INTEGER NOT NULL DEFAULT 1 CHECK(perfil_publico IN (0,1))
);
CREATE TABLE comunidades (
 id INTEGER PRIMARY KEY AUTOINCREMENT, criada_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
 parent_id INTEGER REFERENCES comunidades(id) ON DELETE SET NULL, nome TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 descricao TEXT, tipo TEXT NOT NULL DEFAULT 'alunos', oficial INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','ativo','recusada')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE membros_comunidade (
 id INTEGER PRIMARY KEY AUTOINCREMENT, comunidade_id INTEGER NOT NULL REFERENCES comunidades(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, papel TEXT NOT NULL DEFAULT 'membro',
 aprovado_em TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(comunidade_id,user_id)
);
CREATE TABLE postagens (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 comunidade_id INTEGER REFERENCES comunidades(id) ON DELETE SET NULL,
 postagem_compartilhada_id INTEGER REFERENCES postagens(id) ON DELETE SET NULL,
 conteudo TEXT NOT NULL DEFAULT '', imagem TEXT, visibilidade TEXT NOT NULL DEFAULT 'publica', fixada INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE comentarios (
 id INTEGER PRIMARY KEY AUTOINCREMENT, postagem_id INTEGER NOT NULL REFERENCES postagens(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 comentario_pai_id INTEGER REFERENCES comentarios(id) ON DELETE CASCADE, conteudo TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reacoes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, postagem_id INTEGER NOT NULL REFERENCES postagens(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, tipo TEXT NOT NULL DEFAULT 'curtida',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(postagem_id,user_id,tipo)
);
CREATE TABLE denuncias (
 id INTEGER PRIMARY KEY AUTOINCREMENT, denunciante_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 alvo_tipo TEXT NOT NULL, alvo_id INTEGER NOT NULL, motivo TEXT NOT NULL, descricao TEXT,
 status TEXT NOT NULL DEFAULT 'pendente', analisada_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
 analisada_em TEXT, decisao TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(denunciante_id,alvo_tipo,alvo_id)
);
CREATE TABLE logs_auditoria (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
 acao TEXT NOT NULL, alvo_tipo TEXT, alvo_id INTEGER, detalhes TEXT, ip TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE mensagens (
 id INTEGER PRIMARY KEY AUTOINCREMENT, remetente_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 destinatario_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reply_to_id INTEGER REFERENCES mensagens(id) ON DELETE SET NULL, conteudo TEXT NOT NULL,
 lida_em TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(remetente_id != destinatario_id)
);
CREATE TABLE conteudos_campus (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 tipo TEXT NOT NULL CHECK(tipo IN ('aviso','noticia')), titulo TEXT NOT NULL, conteudo TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE projetos (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 titulo TEXT NOT NULL, descricao TEXT, link_repositorio TEXT, link_projeto TEXT, imagem_capa TEXT,
 publicado INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE tecnologias (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL UNIQUE, slug TEXT NOT NULL UNIQUE);
CREATE TABLE projeto_tecnologias (
 id INTEGER PRIMARY KEY AUTOINCREMENT, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
 tecnologia_id INTEGER NOT NULL REFERENCES tecnologias(id) ON DELETE CASCADE, UNIQUE(projeto_id,tecnologia_id)
);
CREATE TABLE projeto_interacoes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 parent_id INTEGER REFERENCES projeto_interacoes(id) ON DELETE CASCADE, tipo TEXT NOT NULL CHECK(tipo IN ('feedback','duvida')),
 conteudo TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE web_sessions (
 id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
 csrf TEXT NOT NULL, expires INTEGER NOT NULL, flash TEXT
);
CREATE TABLE account_tokens (
 token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')), email TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX posts_date ON postagens(created_at DESC,id DESC);
CREATE INDEX posts_author ON postagens(user_id,created_at DESC);
CREATE INDEX posts_community ON postagens(comunidade_id,created_at DESC);
CREATE INDEX comments_post ON comentarios(postagem_id,id DESC);
CREATE INDEX members_user ON membros_comunidade(user_id,comunidade_id);
CREATE INDEX messages_received ON mensagens(destinatario_id,lida_em,remetente_id);
CREATE INDEX messages_sent ON mensagens(remetente_id,destinatario_id,id DESC);
CREATE INDEX projects_user ON projetos(user_id);
CREATE INDEX interactions_project ON projeto_interacoes(projeto_id,parent_id,id DESC);
CREATE INDEX contents_type ON conteudos_campus(tipo,id DESC);
CREATE INDEX communities_status ON comunidades(status,nome);
CREATE INDEX sessions_expiry ON web_sessions(expires);
CREATE INDEX tokens_user ON account_tokens(user_id,purpose);
CREATE INDEX rate_expiry ON rate_limits(expires);


-- Migração: 0002_recovery_codes.sql
ALTER TABLE users ADD COLUMN recovery_code_hash TEXT;


-- Migração: 0003_laravel_import_map.sql
CREATE TABLE laravel_import_map (
 source TEXT NOT NULL,
 table_name TEXT NOT NULL,
 source_id INTEGER NOT NULL,
 target_id INTEGER NOT NULL,
 PRIMARY KEY(source,table_name,source_id)
);


-- Catálogo inicial
-- Catálogo inicial, sem usuários ou senhas de demonstração.
INSERT INTO cursos(nome,sigla) VALUES ('Análise e Desenvolvimento de Sistemas','ADS') ON CONFLICT(sigla) DO NOTHING;
INSERT INTO comunidades(nome,slug,descricao,tipo,oficial,status)
 VALUES ('Avisos Gerais FATEC','avisos-gerais-fatec','Comunicados institucionais para estudantes.','alunos',1,'ativo')
 ON CONFLICT(slug) DO NOTHING;

COMMIT;

