import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { CATALOGO_CURSOS } from '../src/controllers/cursosController.js';
import bcrypt from 'bcrypt';

dotenv.config();

async function seed() {
    console.log('[Galea Seed] Iniciando criação e população do banco de dados relacional...');

    try {
        // Garantir que a base de dados existe antes de usar o pool
        const dbName = process.env.DB_NAME || 'galea';
        const connSetup = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            port: Number(process.env.DB_PORT) || 3306,
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || ''
        });
        await connSetup.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
        await connSetup.end();

        const { default: pool } = await import('../src/db/connection.js');

        // 1. Criar tabelas fundamentais conforme o schema do projeto
        await pool.query(`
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
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS professor (
                id INT PRIMARY KEY,
                CONSTRAINT fk_professor_usuario
                    FOREIGN KEY (id)
                    REFERENCES usuario(id)
                    ON DELETE CASCADE
                    ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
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
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS adm (
                id INT PRIMARY KEY,
                CONSTRAINT fk_adm_usuario
                    FOREIGN KEY (id)
                    REFERENCES usuario(id)
                    ON DELETE CASCADE
                    ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        await pool.query(`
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
        `);

        console.log('[Galea Seed] Tabelas relacionais verificadas e criadas com sucesso.');

        // 2. Criar professor padrão se não existir
        const senhaHash = await bcrypt.hash('galea123', 10);
        let professorId = null;

        const [profRows] = await pool.execute('SELECT id FROM usuario WHERE email = ?', ['professor@galea.com']);
        if (profRows.length === 0) {
            const [pRes] = await pool.execute(
                `INSERT INTO usuario (nome, email, senha, usuario, foto_de_perfil)
                 VALUES ('Prof. Galea', 'professor@galea.com', ?, 'profgalea', 'images/others/img-cursos/isaac-newton.jpg')`,
                [senhaHash]
            );
            professorId = pRes.insertId;
            await pool.execute('INSERT INTO professor (id) VALUES (?) ON DUPLICATE KEY UPDATE id = id', [professorId]);
            console.log('[Galea Seed] Professor padrão criado: professor@galea.com / senha: galea123');
        } else {
            professorId = profRows[0].id;
            await pool.execute('INSERT INTO professor (id) VALUES (?) ON DUPLICATE KEY UPDATE id = id', [professorId]);
        }

        // 3. Criar aluno de teste se não existir
        const [alunoRows] = await pool.execute('SELECT id FROM usuario WHERE email = ?', ['aluno@galea.com']);
        if (alunoRows.length === 0) {
            const [aRes] = await pool.execute(
                `INSERT INTO usuario (nome, email, senha, usuario, foto_de_perfil)
                 VALUES ('Aluno Teste', 'aluno@galea.com', ?, 'alunoteste', 'images/avatar-default.webp')`,
                [senhaHash]
            );
            const alunoId = aRes.insertId;
            await pool.execute('INSERT INTO aluno (id, xp, personagem) VALUES (?, 0, "default")', [alunoId]);
            console.log('[Galea Seed] Aluno de teste criado: aluno@galea.com / senha: galea123');
        } else {
            await pool.execute('INSERT INTO aluno (id, xp, personagem) VALUES (?, 0, "default") ON DUPLICATE KEY UPDATE id = id', [alunoRows[0].id]);
        }

        // 4. Criar administrador se não existir
        const [admRows] = await pool.execute('SELECT id FROM usuario WHERE email = ?', ['admin@galea.com']);
        if (admRows.length === 0) {
            const [admRes] = await pool.execute(
                `INSERT INTO usuario (nome, email, senha, usuario, foto_de_perfil)
                 VALUES ('Admin Galea', 'admin@galea.com', ?, 'admingalea', null)`,
                [senhaHash]
            );
            const admId = admRes.insertId;
            await pool.execute('INSERT INTO adm (id) VALUES (?)', [admId]);
            console.log('[Galea Seed] Administrador criado: admin@galea.com / senha: galea123');
        }

        // 5. Inserir ou atualizar cursos oficiais, módulos e aulas
        for (const c of CATALOGO_CURSOS) {
            const totalAulas = c.aulas.length;
            let xpTotal = 0;
            for (let i = 0; i < totalAulas; i++) {
                const resto = (i + 1) % 3;
                xpTotal += resto === 0 ? 30 : (resto === 2 ? 20 : 10);
            }

            await pool.execute(
                `INSERT INTO curso (slug, nome, titulo_trilha, descricao, capa_url, pagina, xp_total, total_aulas, fk_professor_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                    nome = VALUES(nome),
                    titulo_trilha = VALUES(titulo_trilha),
                    descricao = VALUES(descricao),
                    capa_url = VALUES(capa_url),
                    pagina = VALUES(pagina),
                    xp_total = VALUES(xp_total),
                    total_aulas = VALUES(total_aulas),
                    fk_professor_id = VALUES(fk_professor_id)`,
                [c.id, c.nome, c.titulo_trilha, c.descricao, c.imagem, c.pagina, xpTotal, totalAulas, professorId]
            );

            // Obter ID do curso
            const [rowsCurso] = await pool.execute('SELECT id FROM curso WHERE slug = ?', [c.id]);
            const cursoId = rowsCurso[0].id;

            // Criar módulo principal do curso se não existir
            let moduloId = null;
            const [rowsMod] = await pool.execute('SELECT id FROM modulo WHERE fk_curso_id = ? AND posicao = 1', [cursoId]);
            if (rowsMod.length === 0) {
                const [modRes] = await pool.execute(
                    'INSERT INTO modulo (posicao, titulo, fk_curso_id) VALUES (1, ?, ?)',
                    [`Trilha Completa de ${c.nome}`, cursoId]
                );
                moduloId = modRes.insertId;
            } else {
                moduloId = rowsMod[0].id;
            }

            // Inserir aulas do curso
            for (let i = 0; i < c.aulas.length; i++) {
                const posicao = i + 1;
                const titulo = c.aulas[i];
                const resto = posicao % 3;
                const xpAula = resto === 0 ? 30 : (resto === 2 ? 20 : 10);
                const recompensa = resto === 0 ? 'Troféu de Prata' : 'Troféu de Bronze';

                const [rowsAula] = await pool.execute(
                    'SELECT id FROM aula WHERE fk_modulo_id = ? AND posicao = ?',
                    [moduloId, posicao]
                );

                if (rowsAula.length === 0) {
                    await pool.execute(
                        'INSERT INTO aula (titulo, posicao, recompensa, xp, fk_modulo_id) VALUES (?, ?, ?, ?, ?)',
                        [titulo, posicao, recompensa, xpAula, moduloId]
                    );
                } else {
                    await pool.execute(
                        'UPDATE aula SET titulo = ?, recompensa = ?, xp = ? WHERE id = ?',
                        [titulo, recompensa, xpAula, rowsAula[0].id]
                    );
                }
            }
        }

        console.log(`[Galea Seed] ${CATALOGO_CURSOS.length} cursos, módulos e todas as 146 aulas cadastrados.`);
        console.log('[Galea Seed] Processo de seed relacional concluído com sucesso!');
        process.exit(0);
    } catch (err) {
        console.error('[Galea Seed] Erro ao popular banco de dados relacional:', err.message);
        process.exit(1);
    }
}

seed();
