-- =====================================================================
-- Galea: plataforma de cursos gamificada
-- Banco: MariaDB 10.4+ (também roda em MySQL 8.0.16+)
-- Estado FINAL do modelo (já inclui nome/nickname, slug, nível, tempo,
-- quiz com alternativas certas/erradas, ordem de alternativas etc.).
--
-- COMO USAR
--   Hostinger/phpMyAdmin: crie o banco no hPanel (Bancos de dados), abra o
--   phpMyAdmin DESSE banco > aba "Importar" > escolha este arquivo.
--   Linha de comando:  mariadb -u USUARIO -p NOME_DO_BANCO < schema_mariadb.sql
--
-- Este arquivo NÃO cria o banco nem usa "USE": o banco já deve existir e
-- estar selecionado (na Hostinger o nome vem com prefixo, ex.: u123_galea).
-- Rodar duas vezes dá erro "table already exists": é proposital, para não
-- apagar nada sem querer.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- USUÁRIOS E ESPECIALIZAÇÕES (chave compartilhada)
-- Uma pessoa pode estar em mais de uma (ex.: professor e aluno).
-- E-mail, nickname e usuário: a collation "ci" já ignora maiúsculas/minúsculas.
-- ---------------------------------------------------------------------

CREATE TABLE usuario (
  id              INT          NOT NULL AUTO_INCREMENT,
  nome            VARCHAR(80)  NOT NULL,
  nickname        VARCHAR(80)  NOT NULL,
  e_mail          VARCHAR(255) NOT NULL,
  usuario         VARCHAR(50)  NULL,                 -- nome de usuário (opcional)
  senha           VARCHAR(255) NOT NULL,             -- HASH bcrypt, nunca a senha
  foto_de_perfil  MEDIUMTEXT   NULL,                 -- imagem em base64 (data:image/...) ou caminho
  ativo           BOOLEAN      NOT NULL DEFAULT TRUE,
  criado_em       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuario_e_mail (e_mail),
  UNIQUE KEY uq_usuario_nickname (nickname),
  UNIQUE KEY uq_usuario_usuario (usuario)            -- NULL se repete à vontade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE adm (
  fk_usuario_id INT NOT NULL,
  PRIMARY KEY (fk_usuario_id),
  CONSTRAINT fk_adm_usuario
    FOREIGN KEY (fk_usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE professor (
  fk_usuario_id INT NOT NULL,
  PRIMARY KEY (fk_usuario_id),
  CONSTRAINT fk_professor_usuario
    FOREIGN KEY (fk_usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE aluno (
  fk_usuario_id INT          NOT NULL,
  xp            INT          NOT NULL DEFAULT 0,     -- nível = xp DIV 1000 (calculado)
  personagem    VARCHAR(255) NULL,
  PRIMARY KEY (fk_usuario_id),
  CONSTRAINT fk_aluno_usuario
    FOREIGN KEY (fk_usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- FÓRUM (criado antes do curso, pois o curso aponta para ele)
-- O fórum geral é o que nenhum curso referencia.
-- ---------------------------------------------------------------------

CREATE TABLE forum (
  id   INT          NOT NULL AUTO_INCREMENT,
  nome VARCHAR(150) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- CURSO > MÓDULO > AULA > CONTEÚDO
-- ---------------------------------------------------------------------

CREATE TABLE curso (
  id                 INT          NOT NULL AUTO_INCREMENT,
  nome               VARCHAR(150) NOT NULL,
  slug               VARCHAR(80)  NULL,              -- 'fisica' (curso-db.html?curso=fisica)
  descricao          MEDIUMTEXT   NULL,
  nivel              VARCHAR(30)  NULL,              -- iniciante | intermediario | avancado
  tempo_estimado_min INT          NULL,              -- 2h00 = 120
  carga_horaria      INT          NOT NULL DEFAULT 0,-- em horas (certificado)
  capa_url           VARCHAR(255) NULL,
  data_criacao       DATE         NOT NULL DEFAULT (CURRENT_DATE),
  trofeu             ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  ativo              BOOLEAN      NOT NULL DEFAULT TRUE,   -- publicado para os alunos
  fk_professor_id    INT          NOT NULL,
  fk_forum_id        INT          NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_curso_slug (slug),
  UNIQUE KEY uq_curso_forum (fk_forum_id),           -- cada curso tem um fórum só dele
  KEY idx_curso_professor (fk_professor_id),
  CONSTRAINT fk_curso_professor
    FOREIGN KEY (fk_professor_id) REFERENCES professor (fk_usuario_id) ON DELETE RESTRICT,
  CONSTRAINT fk_curso_forum
    FOREIGN KEY (fk_forum_id) REFERENCES forum (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE modulo (
  id          INT          NOT NULL AUTO_INCREMENT,
  posicao     INT          NOT NULL,
  titulo      VARCHAR(150) NOT NULL,
  trofeu      ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  fk_curso_id INT          NOT NULL,
  PRIMARY KEY (id),
  KEY idx_modulo_curso_posicao (fk_curso_id, posicao),
  CONSTRAINT fk_modulo_curso
    FOREIGN KEY (fk_curso_id) REFERENCES curso (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE aula (
  id           INT          NOT NULL AUTO_INCREMENT,
  titulo       VARCHAR(150) NOT NULL,
  posicao      INT          NOT NULL,
  recompensa   INT          NOT NULL DEFAULT 0,      -- XP ao concluir a aula
  trofeu       ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  fk_modulo_id INT          NOT NULL,
  PRIMARY KEY (id),
  KEY idx_aula_modulo_posicao (fk_modulo_id, posicao),
  CONSTRAINT fk_aula_modulo
    FOREIGN KEY (fk_modulo_id) REFERENCES modulo (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conteudo (
  id         INT          NOT NULL AUTO_INCREMENT,
  tipo       ENUM('texto','video','imagem','quiz') NOT NULL,
  posicao    INT          NOT NULL,
  titulo     VARCHAR(150) NULL,
  fk_aula_id INT          NOT NULL,
  PRIMARY KEY (id),
  KEY idx_conteudo_aula_posicao (fk_aula_id, posicao),
  CONSTRAINT fk_conteudo_aula
    FOREIGN KEY (fk_aula_id) REFERENCES aula (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Um registro por tipo de conteúdo; fk_conteudo_id único = no máximo um por conteúdo.

CREATE TABLE texto (
  id             INT         NOT NULL AUTO_INCREMENT,
  texto          LONGTEXT    NOT NULL,
  formato        VARCHAR(20) NOT NULL DEFAULT 'markdown',
  fk_conteudo_id INT         NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_texto_conteudo (fk_conteudo_id),
  CONSTRAINT fk_texto_conteudo
    FOREIGN KEY (fk_conteudo_id) REFERENCES conteudo (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE video (
  id             INT          NOT NULL AUTO_INCREMENT,
  url            VARCHAR(255) NOT NULL,                -- link do YouTube
  fk_conteudo_id INT          NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_video_conteudo (fk_conteudo_id),
  CONSTRAINT fk_video_conteudo
    FOREIGN KEY (fk_conteudo_id) REFERENCES conteudo (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE imagem (
  id             INT          NOT NULL AUTO_INCREMENT,
  url            VARCHAR(255) NOT NULL,                -- /uploads/... ou link https
  fk_conteudo_id INT          NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_imagem_conteudo (fk_conteudo_id),
  CONSTRAINT fk_imagem_conteudo
    FOREIGN KEY (fk_conteudo_id) REFERENCES conteudo (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- QUIZ: uma pergunta com alternativas certas e erradas.
-- "tipo" diz como a tela joga, sem mudar a estrutura:
--   unica     -> escolher uma
--   multipla  -> marcar todas as corretas
--   lacunas   -> completar "template" ({lacuna}) com uma alternativa
--   caca-bug  -> as alternativas são linhas; a certa é a que tem o erro
--   ordene    -> as alternativas são itens; "ordem_correta" dá a sequência
-- Tipo novo (ex.: arrastar e soltar) = só um novo valor aqui.

CREATE TABLE quiz (
  id             INT          NOT NULL AUTO_INCREMENT,
  tipo           VARCHAR(30)  NOT NULL DEFAULT 'multipla',
  pergunta       TEXT         NOT NULL,
  template       TEXT         NULL,
  dica           TEXT         NULL,
  explicacao     TEXT         NULL,
  imagem         VARCHAR(255) NULL,                    -- imagem opcional da pergunta
  fk_conteudo_id INT          NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_quiz_conteudo (fk_conteudo_id),
  CONSTRAINT fk_quiz_conteudo
    FOREIGN KEY (fk_conteudo_id) REFERENCES conteudo (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE alternativa (
  id            INT     NOT NULL AUTO_INCREMENT,
  texto         TEXT    NOT NULL,
  correto       BOOLEAN NOT NULL DEFAULT FALSE,
  posicao       INT     NOT NULL DEFAULT 0,            -- ordem em que aparece na tela
  ordem_correta INT     NULL,                          -- só no tipo "ordene"
  fk_quiz_id    INT     NOT NULL,
  PRIMARY KEY (id),
  KEY idx_alternativa_quiz (fk_quiz_id, posicao),
  CONSTRAINT fk_alternativa_quiz
    FOREIGN KEY (fk_quiz_id) REFERENCES quiz (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- FORMAÇÃO DO PROFESSOR (verificada por um administrador)
-- fk_adm_id e data_verificacao ficam vazios até a verificação.
-- ---------------------------------------------------------------------

CREATE TABLE formacao (
  id               INT          NOT NULL AUTO_INCREMENT,
  titulo           VARCHAR(150) NOT NULL,
  instituicao      VARCHAR(150) NOT NULL,
  ano_conclusao    YEAR         NOT NULL,
  arquivo          VARCHAR(255) NOT NULL,              -- caminho PRIVADO do documento
  status           ENUM('pendente','aprovada','recusada') NOT NULL DEFAULT 'pendente',
  data_envio       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_verificacao DATE         NULL,
  observacao       MEDIUMTEXT   NULL,
  fk_professor_id  INT          NOT NULL,
  fk_adm_id        INT          NULL,
  PRIMARY KEY (id),
  KEY idx_formacao_professor (fk_professor_id),
  KEY idx_formacao_adm (fk_adm_id),
  CONSTRAINT fk_formacao_professor
    FOREIGN KEY (fk_professor_id) REFERENCES professor (fk_usuario_id) ON DELETE CASCADE,
  CONSTRAINT fk_formacao_adm
    FOREIGN KEY (fk_adm_id) REFERENCES adm (fk_usuario_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- ALUNO x CURSO / MÓDULO / AULA
-- Progresso (%) e média do curso NÃO são colunas: são calculados.
-- ---------------------------------------------------------------------

CREATE TABLE matricula (
  fk_aluno_id    INT      NOT NULL,
  fk_curso_id    INT      NOT NULL,
  status         ENUM('adquirido','cursando','concluido') NOT NULL DEFAULT 'adquirido',
  data_inicio    DATE     NULL,
  data_conclusao DATE     NULL,
  favorito       BOOLEAN  NOT NULL DEFAULT FALSE,
  trofeu         ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  nota_curso     TINYINT UNSIGNED NULL,                -- nota que o aluno deu ao curso
  PRIMARY KEY (fk_aluno_id, fk_curso_id),
  KEY idx_matricula_curso (fk_curso_id),
  CONSTRAINT chk_matricula_nota
    CHECK (nota_curso IS NULL OR nota_curso BETWEEN 1 AND 5),
  CONSTRAINT fk_matricula_aluno
    FOREIGN KEY (fk_aluno_id) REFERENCES aluno (fk_usuario_id) ON DELETE CASCADE,
  CONSTRAINT fk_matricula_curso
    FOREIGN KEY (fk_curso_id) REFERENCES curso (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conclui (                                 -- aluno concluiu um módulo
  fk_modulo_id   INT  NOT NULL,
  fk_aluno_id    INT  NOT NULL,
  data_conclusao DATE NOT NULL,
  trofeu         ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  PRIMARY KEY (fk_modulo_id, fk_aluno_id),
  KEY idx_conclui_aluno (fk_aluno_id),
  CONSTRAINT fk_conclui_modulo
    FOREIGN KEY (fk_modulo_id) REFERENCES modulo (id) ON DELETE CASCADE,
  CONSTRAINT fk_conclui_aluno
    FOREIGN KEY (fk_aluno_id) REFERENCES aluno (fk_usuario_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE progride (                                -- progresso do aluno em cada aula
  fk_aluno_id    INT NOT NULL,
  fk_aula_id     INT NOT NULL,
  status         ENUM('nao_iniciada','em_andamento','concluida') NOT NULL DEFAULT 'nao_iniciada',
  nota           DECIMAL(5,2) NULL,
  data_conclusao DATE NULL,
  trofeu         ENUM('bronze','prata','ouro','platina') NULL DEFAULT NULL,
  PRIMARY KEY (fk_aluno_id, fk_aula_id),
  KEY idx_progride_aula (fk_aula_id),
  CONSTRAINT fk_progride_aluno
    FOREIGN KEY (fk_aluno_id) REFERENCES aluno (fk_usuario_id) ON DELETE CASCADE,
  CONSTRAINT fk_progride_aula
    FOREIGN KEY (fk_aula_id) REFERENCES aula (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- PROGRESSO DA TRILHA (usado pelo site: trilha.html / meus cursos)
-- Guarda cada aula concluída por curso (slug) e posição na trilha (0, 1, 2...).
-- O índice único impede contar a mesma aula duas vezes (nem XP em dobro).
-- ---------------------------------------------------------------------

CREATE TABLE progresso (
  id           INT         NOT NULL AUTO_INCREMENT,
  usuario_id   INT         NOT NULL,
  curso_slug   VARCHAR(80) NOT NULL,
  aula_ordem   INT         NOT NULL,
  concluida_em TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_progresso_aula (usuario_id, curso_slug, aula_ordem),
  CONSTRAINT fk_progresso_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- CERTIFICADO (os nomes são cópias do momento da emissão)
-- ---------------------------------------------------------------------

CREATE TABLE certificado (
  id             INT          NOT NULL AUTO_INCREMENT,
  hash           VARCHAR(64)  NOT NULL,                -- código público de verificação
  nome_curso     VARCHAR(150) NOT NULL,
  nome_aluno     VARCHAR(160) NOT NULL,
  nome_professor VARCHAR(160) NOT NULL,
  carga_horaria  INT          NOT NULL,
  data_emissao   DATE         NOT NULL,
  fk_aluno_id    INT          NOT NULL,
  fk_curso_id    INT          NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_certificado_hash (hash),
  UNIQUE KEY uq_certificado_aluno_curso (fk_aluno_id, fk_curso_id),
  KEY idx_certificado_curso (fk_curso_id),
  CONSTRAINT fk_certificado_aluno
    FOREIGN KEY (fk_aluno_id) REFERENCES aluno (fk_usuario_id) ON DELETE RESTRICT,
  CONSTRAINT fk_certificado_curso
    FOREIGN KEY (fk_curso_id) REFERENCES curso (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- FÓRUM: tópicos, respostas e anexos
-- ---------------------------------------------------------------------

CREATE TABLE topico (
  id            INT          NOT NULL AUTO_INCREMENT,
  titulo        VARCHAR(150) NOT NULL,
  texto         LONGTEXT     NOT NULL,
  data_envio    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ativo         BOOLEAN      NOT NULL DEFAULT TRUE,    -- moderação: esconder sem apagar
  fk_forum_id   INT          NOT NULL,
  fk_usuario_id INT          NOT NULL,
  PRIMARY KEY (id),
  KEY idx_topico_forum_data (fk_forum_id, data_envio),
  KEY idx_topico_usuario (fk_usuario_id),
  CONSTRAINT fk_topico_forum
    FOREIGN KEY (fk_forum_id) REFERENCES forum (id) ON DELETE CASCADE,
  CONSTRAINT fk_topico_usuario
    FOREIGN KEY (fk_usuario_id) REFERENCES usuario (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE resposta (
  id            INT       NOT NULL AUTO_INCREMENT,
  texto         LONGTEXT  NOT NULL,
  data_envio    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ativo         BOOLEAN   NOT NULL DEFAULT TRUE,
  fk_topico_id  INT       NOT NULL,
  fk_usuario_id INT       NOT NULL,
  PRIMARY KEY (id),
  KEY idx_resposta_topico_data (fk_topico_id, data_envio),
  KEY idx_resposta_usuario (fk_usuario_id),
  CONSTRAINT fk_resposta_topico
    FOREIGN KEY (fk_topico_id) REFERENCES topico (id) ON DELETE CASCADE,
  CONSTRAINT fk_resposta_usuario
    FOREIGN KEY (fk_usuario_id) REFERENCES usuario (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE anexo (
  id             INT          NOT NULL AUTO_INCREMENT,
  url_arquivo    VARCHAR(255) NOT NULL,
  nome_arquivo   VARCHAR(255) NOT NULL,                -- nome original enviado
  formato        ENUM('png','jpg','gif','webp') NOT NULL,
  data_envio     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fk_topico_id   INT          NULL,
  fk_resposta_id INT          NULL,
  PRIMARY KEY (id),
  KEY idx_anexo_topico (fk_topico_id),
  KEY idx_anexo_resposta (fk_resposta_id),
  -- exatamente um dos dois preenchido
  CONSTRAINT chk_anexo_dono
    CHECK ((fk_topico_id IS NULL) + (fk_resposta_id IS NULL) = 1),
  CONSTRAINT fk_anexo_topico
    FOREIGN KEY (fk_topico_id) REFERENCES topico (id) ON DELETE CASCADE,
  CONSTRAINT fk_anexo_resposta
    FOREIGN KEY (fk_resposta_id) REFERENCES resposta (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- DADO INICIAL: o fórum geral (nenhum curso aponta para ele)
-- ---------------------------------------------------------------------
INSERT INTO forum (nome) VALUES ('Fórum geral');
