import db from '../db/connection.js';
import { CATALOGO_CURSOS, xpDaAula } from './cursosController.js';
import { garantirForumDoCurso } from './forumController.js';

// Garante a linha de aluno (um professor que estuda também vira aluno).
async function garantirAluno(conn, usuarioId) {
    await conn.query('INSERT IGNORE INTO aluno (fk_usuario_id) VALUES ($1)', [usuarioId]);
}

async function idDoCurso(conn, slug) {
    const { rows } = await conn.query('SELECT id FROM curso WHERE slug = $1 LIMIT 1', [slug]);
    return rows[0]?.id ?? null;
}

export async function obterProgresso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;

        const [xpRes, progRes, matRes, cursosRes] = await Promise.all([
            db.query('SELECT xp FROM aluno WHERE fk_usuario_id = $1', [usuarioId]),
            db.query('SELECT curso_slug, aula_ordem FROM progresso WHERE usuario_id = $1 ORDER BY aula_ordem', [usuarioId]),
            db.query(`SELECT c.slug FROM matricula m JOIN curso c ON c.id = m.fk_curso_id WHERE m.fk_aluno_id = $1`, [usuarioId]),
            db.query('SELECT slug FROM curso WHERE slug IS NOT NULL'),
        ]);

        const xpTotal = Number(xpRes.rows[0]?.xp ?? 0);

        const aulasConcluidasPorCurso = {};
        for (const item of progRes.rows) {
            (aulasConcluidasPorCurso[item.curso_slug] ??= []).push(item.aula_ordem);
        }

        const matriculados = new Set(matRes.rows.map(r => r.slug));
        const cursosNoBanco = new Set(cursosRes.rows.map(r => r.slug));

        const cursosResumo = CATALOGO_CURSOS.map(c => {
            const concluidas = aulasConcluidasPorCurso[c.id] || [];
            const pct = Math.min(100, Math.round((concluidas.length / c.aulas.length) * 100));
            // Curso que está no banco: vale a matrícula (assim "remover dos meus cursos" fica removido).
            // Curso fora do banco: não há onde gravar matrícula, então o progresso conta como matrícula.
            const matriculado = cursosNoBanco.has(c.id) ? matriculados.has(c.id) : (matriculados.has(c.id) || concluidas.length > 0);
            return {
                id: c.id,
                nome: c.nome,
                total_aulas: c.aulas.length,
                concluidas_qtd: concluidas.length,
                progresso: pct,
                matriculado,
                concluido: pct >= 100,
            };
        });

        const meusCursos = cursosResumo
            .filter(c => c.matriculado)
            .map(c => ({ id: c.id, progresso: c.progresso }));

        // Troféus: bronze = aula de texto/vídeo, prata = aula gamificada (3ª de cada 3),
        // ouro = 50% e 100% de cada curso, platina = curso concluído.
        let trofeuBronze = 0, trofeuPrata = 0, trofeuOuro = 0, trofeuPlatina = 0;
        for (const aulas of Object.values(aulasConcluidasPorCurso)) {
            for (const ordem of aulas) {
                if ((Number(ordem) + 1) % 3 === 0) trofeuPrata += 1;
                else trofeuBronze += 1;
            }
        }
        for (const c of cursosResumo) {
            if (c.progresso >= 50) trofeuOuro += 1;
            if (c.progresso >= 100) { trofeuOuro += 1; trofeuPlatina += 1; }
        }

        return res.status(200).json({
            usuario_id: usuarioId,
            xp_total: xpTotal,
            aulas_concluidas: aulasConcluidasPorCurso,
            cursos: cursosResumo,
            meus_cursos: meusCursos,
            trofeus: { bronze: trofeuBronze, prata: trofeuPrata, ouro: trofeuOuro, platina: trofeuPlatina },
        });
    } catch (err) {
        next(err);
    }
}

export async function concluirAula(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const { curso_id, aula_ordem } = req.body ?? {};

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }
        if (aula_ordem === undefined || aula_ordem === null || aula_ordem === '' || !Number.isInteger(Number(aula_ordem))) {
            return res.status(400).json({ erro: 'O campo aula_ordem deve ser um número inteiro válido.' });
        }

        const ordem = Number(aula_ordem);
        const curso = CATALOGO_CURSOS.find(c => c.id === curso_id);
        if (!curso) return res.status(404).json({ erro: 'Curso não encontrado.' });
        if (ordem < 0 || ordem >= curso.aulas.length) {
            return res.status(400).json({ erro: 'Índice de aula fora dos limites do curso.' });
        }

        // O XP vem da regra do servidor (10 / 20 / 30 conforme o tipo da aula), nunca do navegador.
        const xp = xpDaAula(ordem);
        const trofeuAula = (ordem + 1) % 3 === 0 ? 'prata' : 'bronze';

        const conn = await db.connect();
        let primeiraVez = false;
        let novoXp = 0;
        try {
            await conn.query('START TRANSACTION');
            await garantirAluno(conn, usuarioId);

            // A chave única (usuário, curso, aula) faz a gravação ser feita uma vez só:
            // se a aula já estava concluída, nada é inserido e o XP não soma de novo.
            const ins = await conn.query(
                'INSERT IGNORE INTO progresso (usuario_id, curso_slug, aula_ordem) VALUES ($1, $2, $3)',
                [usuarioId, curso_id, ordem]);
            primeiraVez = ins.rowCount === 1;

            if (primeiraVez) {
                await conn.query('UPDATE aluno SET xp = xp + $1 WHERE fk_usuario_id = $2', [xp, usuarioId]);
                await garantirForumDoCurso(conn, curso_id);

                const cursoDbId = await idDoCurso(conn, curso_id);
                if (cursoDbId) {
                    const { rows } = await conn.query(
                        'SELECT COUNT(*) AS qtd FROM progresso WHERE usuario_id = $1 AND curso_slug = $2',
                        [usuarioId, curso_id]);
                    const concluido = Number(rows[0].qtd) >= curso.aulas.length;
                    await conn.query(
                        `INSERT INTO matricula (fk_aluno_id, fk_curso_id, status, data_inicio, data_conclusao)
                         VALUES ($1, $2, $3, CURRENT_DATE, ${concluido ? 'CURRENT_DATE' : 'NULL'})
                         ON DUPLICATE KEY UPDATE status = VALUES(status), data_conclusao = VALUES(data_conclusao)`,
                        [usuarioId, cursoDbId, concluido ? 'concluido' : 'cursando']);
                }
            }

            const { rows } = await conn.query('SELECT xp FROM aluno WHERE fk_usuario_id = $1', [usuarioId]);
            novoXp = Number(rows[0].xp);
            await conn.query('COMMIT');
        } catch (err) {
            await conn.query('ROLLBACK');
            throw err;
        } finally {
            conn.release();
        }

        return res.status(200).json({
            sucesso: true,
            primeiraVez,
            xp_ganha: primeiraVez ? xp : 0,
            trofeu_desbloqueado: primeiraVez ? trofeuAula : null,
            novo_xp: novoXp,
            curso_id,
            aula_ordem: ordem,
            mensagem: primeiraVez ? `Aula concluída com sucesso! +${xp} XP` : 'Aula revisada com sucesso.',
        });
    } catch (err) {
        next(err);
    }
}

export async function matricularCurso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const { curso_id } = req.body ?? {};

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }
        const curso = CATALOGO_CURSOS.find(c => c.id === curso_id);
        if (!curso) return res.status(404).json({ erro: 'Curso não encontrado.' });

        await garantirAluno(db, usuarioId);
        const cursoDbId = await idDoCurso(db, curso_id);
        if (cursoDbId) {
            // já matriculado (cursando ou concluído): não muda nada
            await db.query(
                `INSERT INTO matricula (fk_aluno_id, fk_curso_id, status, data_inicio)
                 VALUES ($1, $2, 'cursando', CURRENT_DATE)
                 ON DUPLICATE KEY UPDATE fk_aluno_id = fk_aluno_id`,
                [usuarioId, cursoDbId]);
        }

        return res.status(200).json({
            sucesso: true,
            mensagem: `Matrícula realizada no curso ${curso.nome}.`,
            curso_id,
            salvo_no_servidor: Boolean(cursoDbId), // false = curso ainda não cadastrado no banco (rode o seed)
        });
    } catch (err) {
        next(err);
    }
}

export async function desmatricularCurso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const curso_id = req.params.curso_id || req.body?.curso_id;

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }

        const cursoDbId = await idDoCurso(db, curso_id);
        if (cursoDbId) {
            await db.query('DELETE FROM matricula WHERE fk_aluno_id = $1 AND fk_curso_id = $2', [usuarioId, cursoDbId]);
        }
        return res.status(200).json({ sucesso: true, mensagem: 'Curso removido dos seus cursos.', curso_id });
    } catch (err) {
        next(err);
    }
}
