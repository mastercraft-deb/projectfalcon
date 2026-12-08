-- =====================================================
-- Schema do Banco de Dados Galea (MariaDB / MySQL)
-- =====================================================

CREATE DATABASE IF NOT EXISTS galea
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE galea;

-- 1. Tabela Principal de Usuários
CREATE TABLE IF NOT EXISTS usuario (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(100) NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    senha VARCHAR(255) NOT NULL,
    usuario VARCHAR(50) UNIQUE NOT NULL,
    foto_de_perfil MEDIUMTEXT NULL,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Especializações de Usuário (Professor, Aluno, Adm)
CREATE TABLE IF NOT EXISTS professor (
    id INT PRIMARY KEY,
    CONSTRAINT fk_professor_usuario
        FOREIGN KEY (id)
        REFERENCES usuario(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aluno (
    id INT PRIMARY KEY,
    xp INT NOT NULL DEFAULT 0,
    personagem VARCHAR(100) DEFAULT 'default',
    CONSTRAINT fk_aluno_usuario
        FOREIGN KEY (id)
        REFERENCES usuario(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS adm (
    id INT PRIMARY KEY,
    CONSTRAINT fk_adm_usuario
        FOREIGN KEY (id)
        REFERENCES usuario(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Formação Acadêmica do Professor
CREATE TABLE IF NOT EXISTS formacao (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ano_conclusao DATE NOT NULL,
    instituicao VARCHAR(80) NOT NULL,
    data_verificacao DATE NULL,
    status BOOL NULL,
    titulo VARCHAR(80) NOT NULL,
    data_upload DATE NULL,
    observacao MEDIUMTEXT NULL,
    arquivo VARCHAR(255) NULL,
    fk_professor_id INT,
    fk_adm_id INT,
    CONSTRAINT fk_professor_formacao
        FOREIGN KEY (fk_professor_id)
        REFERENCES professor(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_adm_formacao
        FOREIGN KEY (fk_adm_id)
        REFERENCES adm(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabela de Cursos
CREATE TABLE IF NOT EXISTS curso (
    id INT PRIMARY KEY AUTO_INCREMENT,
    slug VARCHAR(60) UNIQUE NOT NULL,
    nome VARCHAR(80) NOT NULL,
    titulo_trilha VARCHAR(150) NULL,
    descricao MEDIUMTEXT NOT NULL,
    carga_horaria INT(3) DEFAULT 40,
    avaliacao TINYINT DEFAULT 5,
    capa_url VARCHAR(255) NULL,
    pagina VARCHAR(255) NULL,
    xp_total INT DEFAULT 0,
    total_aulas INT DEFAULT 0,
    data_criacao DATE DEFAULT (CURRENT_DATE),
    fk_professor_id INT NULL,
    CONSTRAINT fk_curso_professor
        FOREIGN KEY (fk_professor_id)
        REFERENCES professor(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Módulos do Curso
CREATE TABLE IF NOT EXISTS modulo (
    id INT PRIMARY KEY AUTO_INCREMENT,
    posicao INT NOT NULL,
    titulo VARCHAR(60) NOT NULL,
    fk_curso_id INT NOT NULL,
    CONSTRAINT fk_curso_modulo
        FOREIGN KEY (fk_curso_id)
        REFERENCES curso(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Aulas do Módulo
CREATE TABLE IF NOT EXISTS aula (
    id INT PRIMARY KEY AUTO_INCREMENT,
    titulo VARCHAR(150) NOT NULL,
    posicao INT NOT NULL,
    recompensa VARCHAR(60) NULL,
    xp INT DEFAULT 10,
    fk_modulo_id INT NOT NULL,
    CONSTRAINT fk_aula_modulo
        FOREIGN KEY (fk_modulo_id)
        REFERENCES modulo(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Conteúdos Pedagógicos da Aula
CREATE TABLE IF NOT EXISTS conteudo (
    id INT PRIMARY KEY AUTO_INCREMENT,
    tipo ENUM('video', 'imagem', 'texto', 'quiz') DEFAULT 'texto',
    posicao SMALLINT NOT NULL,
    titulo VARCHAR(150) NULL,
    fk_aula_id INT NOT NULL,
    CONSTRAINT fk_conteudo_aula
        FOREIGN KEY (fk_aula_id)
        REFERENCES aula(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Tipos Específicos de Conteúdo
CREATE TABLE IF NOT EXISTS texto (
    id INT PRIMARY KEY AUTO_INCREMENT,
    texto LONGTEXT NULL,
    fk_conteudo_id INT NOT NULL,
    CONSTRAINT fk_texto_conteudo
        FOREIGN KEY (fk_conteudo_id)
        REFERENCES conteudo(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS video (
    id INT PRIMARY KEY AUTO_INCREMENT,
    url VARCHAR(255) NULL,
    fk_conteudo_id INT NOT NULL,
    CONSTRAINT fk_video_conteudo
        FOREIGN KEY (fk_conteudo_id)
        REFERENCES conteudo(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS imagem (
    id INT PRIMARY KEY AUTO_INCREMENT,
    url VARCHAR(255) NULL,
    fk_conteudo_id INT NOT NULL,
    CONSTRAINT fk_imagem_conteudo
        FOREIGN KEY (fk_conteudo_id)
        REFERENCES conteudo(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz (
    id INT PRIMARY KEY AUTO_INCREMENT,
    pergunta MEDIUMTEXT NULL,
    fk_conteudo_id INT NOT NULL,
    CONSTRAINT fk_quiz_conteudo
        FOREIGN KEY (fk_conteudo_id)
        REFERENCES conteudo(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alternativa (
    id INT PRIMARY KEY AUTO_INCREMENT,
    correto BOOLEAN NOT NULL DEFAULT 0,
    texto VARCHAR(255) NOT NULL,
    fk_quiz_id INT NOT NULL,
    CONSTRAINT fk_alternativa_quiz
        FOREIGN KEY (fk_quiz_id)
        REFERENCES quiz(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Matrícula do Aluno no Curso
CREATE TABLE IF NOT EXISTS matricula (
    fk_aluno_id INT NOT NULL,
    fk_curso_id INT NOT NULL,
    status ENUM('cursando', 'concluído', 'não iniciado') DEFAULT 'não iniciado',
    data_inicio DATE DEFAULT (CURRENT_DATE),
    progresso INT DEFAULT 0,
    favorito BOOL DEFAULT 0,
    nota_curso SMALLINT NULL,
    CONSTRAINT pk_matricula
        PRIMARY KEY (fk_aluno_id, fk_curso_id),
    CONSTRAINT fk_matricula_aluno
        FOREIGN KEY (fk_aluno_id)
        REFERENCES aluno(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_matricula_curso
        FOREIGN KEY (fk_curso_id)
        REFERENCES curso(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Progresso Detalhado por Aula (sincronização da trilha do aluno)
CREATE TABLE IF NOT EXISTS progresso (
    id INT PRIMARY KEY AUTO_INCREMENT,
    usuario_id INT NOT NULL,
    curso_slug VARCHAR(60) NOT NULL,
    aula_ordem INT NOT NULL,
    concluida_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_progresso_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuario(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    UNIQUE KEY uq_usuario_aula (usuario_id, curso_slug, aula_ordem)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
