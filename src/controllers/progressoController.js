import pool from '../db/connection.js';
import { CATALOGO_CURSOS } from './cursosController.js';

// Fallback de progresso em memória por usuário caso o MariaDB ainda esteja na Fase 4
// Estrutura: Map<usuarioId, { xp: number, concluidas: Map<cursoId, Set<aulaOrdem>> }>
const fallbackProgresso = new Map();

export function obterAulasConcluidasFallback(usuarioId, cursoId) {
    if (!fallbackProgresso.has(usuarioId)) return new Set();
    const mem = fallbackProgresso.get(usuarioId);
    if (!mem.concluidas || !mem.concluidas.has(cursoId)) return new Set();
    return new Set(mem.concluidas.get(cursoId));
}

function obterProgressoUsuarioMemoria(usuarioId) {
    if (!fallbackProgresso.has(usuarioId)) {
        fallbackProgresso.set(usuarioId, {
            xp: 0,
            concluidas: new Map()
        });
    }
    return fallbackProgresso.get(usuarioId);
}

export async function obterProgresso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        let xpTotal = 0;
        let aulasConcluidasPorCurso = {};

        try {
            // Busca XP do usuário no banco (da tabela aluno no schema novo ou usuarios no legado)
            try {
                const [alunos] = await pool.execute('SELECT xp FROM aluno WHERE id = ?', [usuarioId]);
                if (alunos.length > 0) {
                    xpTotal = alunos[0].xp;
                } else {
                    const [users] = await pool.execute('SELECT xp_total FROM usuarios WHERE id = ?', [usuarioId]);
                    if (users.length > 0) xpTotal = users[0].xp_total;
                }
            } catch (xpErr) {
                const [users] = await pool.execute('SELECT xp_total FROM usuarios WHERE id = ?', [usuarioId]).catch(() => [[]]);
                if (users.length > 0) xpTotal = users[0].xp_total;
            }

            // Busca todas as aulas concluídas pelo usuário
            const [linhas] = await pool.execute(
                'SELECT curso_slug, aula_ordem, concluida_em FROM progresso WHERE usuario_id = ?',
                [usuarioId]
            );

            linhas.forEach(item => {
                if (!aulasConcluidasPorCurso[item.curso_slug]) {
                    aulasConcluidasPorCurso[item.curso_slug] = [];
                }
                aulasConcluidasPorCurso[item.curso_slug].push(item.aula_ordem);
            });
        } catch (dbErr) {
            // Fallback em memória
            const mem = obterProgressoUsuarioMemoria(usuarioId);
            xpTotal = mem.xp;
            for (const [cursoId, setAulas] of mem.concluidas.entries()) {
                aulasConcluidasPorCurso[cursoId] = Array.from(setAulas);
            }
        }

        // Busca matrículas ativas no banco para isolamento de cursos por usuário
        let matriculasUsuario = new Map();
        try {
            const [mRows] = await pool.execute(
                `SELECT c.slug, m.progresso, m.status, m.favorito
                 FROM matricula m
                 JOIN curso c ON c.id = m.fk_curso_id
                 WHERE m.fk_aluno_id = ?`,
                [usuarioId]
            );
            mRows.forEach(r => {
                matriculasUsuario.set(r.slug, r);
            });
        } catch (mErr) {}

        // Calcula estatísticas por curso
        const cursosResumo = CATALOGO_CURSOS.map(c => {
            const concluidas = aulasConcluidasPorCurso[c.id] || [];
            const pct = Math.min(100, Math.round((concluidas.length / c.aulas.length) * 100));
            const matriculado = matriculasUsuario.has(c.id) || concluidas.length > 0;
            return {
                id: c.id,
                nome: c.nome,
                total_aulas: c.aulas.length,
                concluidas_qtd: concluidas.length,
                progresso: pct,
                matriculado,
                concluido: pct >= 100
            };
        });

        // "Meus Cursos" estritamente pertencentes a este usuário autenticado
        const meusCursos = cursosResumo
            .filter(c => c.matriculado || c.concluidas_qtd > 0 || c.progresso > 0)
            .map(c => ({ id: c.id, progresso: c.progresso }));

        // Sistema de Troféus Galea:
        // Bronze: Aulas de texto e vídeo concluídas
        // Prata: Aulas gamificadas concluídas ((ordem + 1) % 3 === 0)
        // Ouro: Ao atingir 50% e 100% de cada curso
        // Platina: Ao finalizar o curso (100%)
        let trofeuBronze = 0;
        let trofeuPrata = 0;
        let trofeuOuro = 0;
        let trofeuPlatina = 0;

        for (const [slug, aulas] of Object.entries(aulasConcluidasPorCurso)) {
            if (Array.isArray(aulas)) {
                aulas.forEach(ordem => {
                    const resto = (Number(ordem) + 1) % 3;
                    if (resto === 0) {
                        trofeuPrata += 1;
                    } else {
                        trofeuBronze += 1;
                    }
                });
            }
        }

        cursosResumo.forEach(c => {
            if (c.progresso >= 50) trofeuOuro += 1;
            if (c.progresso >= 100) {
                trofeuOuro += 1;
                trofeuPlatina += 1;
            }
        });

        return res.status(200).json({
            usuario_id: usuarioId,
            xp_total: xpTotal,
            aulas_concluidas: aulasConcluidasPorCurso,
            cursos: cursosResumo,
            meus_cursos: meusCursos,
            trofeus: {
                bronze: trofeuBronze,
                prata: trofeuPrata,
                ouro: trofeuOuro,
                platina: trofeuPlatina
            }
        });
    } catch (err) {
        next(err);
    }
}

export async function concluirAula(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const { curso_id, aula_ordem, xp_ganha } = req.body;

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }

        if (aula_ordem === undefined || aula_ordem === null || isNaN(Number(aula_ordem))) {
            return res.status(400).json({ erro: 'O campo aula_ordem deve ser um número válido.' });
        }

        const ordemNum = Number(aula_ordem);
        const curso = CATALOGO_CURSOS.find(c => c.id === curso_id);
        if (!curso) {
            return res.status(404).json({ erro: 'Curso não encontrado.' });
        }

        if (ordemNum < 0 || ordemNum >= curso.aulas.length) {
            return res.status(400).json({ erro: 'Índice de aula fora dos limites do curso.' });
        }

        // Sistema de XP Galea:
        // Resto 1 (aula 1, 4, 7...): Texto = 10 XP
        // Resto 2 (aula 2, 5, 8...): Vídeo = 20 XP
        // Resto 0 (aula 3, 6, 9...): Gamificada = 30 XP
        const resto = (ordemNum + 1) % 3;
        const xpPadrao = resto === 0 ? 30 : (resto === 2 ? 20 : 10);
        const XP_RECOMPENSA = xp_ganha && [10, 20, 30].includes(Number(xp_ganha))
            ? Number(xp_ganha)
            : xpPadrao;

        const trofeuAula = resto === 0 ? 'prata' : 'bronze';

        let primeiraVez = false;
        let novoXp = 0;

        try {
            // Tenta verificar se já existe no MariaDB
            const [existe] = await pool.execute(
                'SELECT id FROM progresso WHERE usuario_id = ? AND curso_slug = ? AND aula_ordem = ?',
                [usuarioId, curso_id, ordemNum]
            );

            if (existe.length > 0) {
                // Já concluída: idempotência (não soma XP)
                const [a] = await pool.execute('SELECT xp FROM aluno WHERE id = ?', [usuarioId]).catch(() => [[]]);
                if (a.length > 0) {
                    novoXp = a[0].xp;
                } else {
                    const [u] = await pool.execute('SELECT xp_total FROM usuarios WHERE id = ?', [usuarioId]).catch(() => [[]]);
                    novoXp = u.length > 0 ? u[0].xp_total : 0;
                }
                primeiraVez = false;
            } else {
                // Registra conclusão da aula na trilha
                await pool.execute(
                    'INSERT INTO progresso (usuario_id, curso_slug, aula_ordem, concluida_em) VALUES (?, ?, ?, NOW())',
                    [usuarioId, curso_id, ordemNum]
                );

                // Incrementa XP na tabela aluno (schema novo)
                await pool.execute(
                    'UPDATE aluno SET xp = xp + ? WHERE id = ?',
                    [XP_RECOMPENSA, usuarioId]
                ).catch(() => {});

                // Incrementa XP na tabela usuarios (legado)
                await pool.execute(
                    'UPDATE usuarios SET xp_total = xp_total + ? WHERE id = ?',
                    [XP_RECOMPENSA, usuarioId]
                ).catch(() => {});

                // Atualiza ou insere na tabela matricula do aluno
                try {
                    const [cRows] = await pool.execute('SELECT id FROM curso WHERE slug = ? LIMIT 1', [curso_id]);
                    if (cRows.length > 0) {
                        const cursoDbId = cRows[0].id;
                        const [concluidasCurso] = await pool.execute(
                            'SELECT COUNT(*) as qtd FROM progresso WHERE usuario_id = ? AND curso_slug = ?',
                            [usuarioId, curso_id]
                        );
                        const totalAulasCurso = curso.aulas.length;
                        const pct = Math.min(100, Math.round((concluidasCurso[0].qtd / totalAulasCurso) * 100));
                        const statusMatricula = pct >= 100 ? 'concluído' : 'cursando';

                        await pool.execute(
                            `INSERT INTO matricula (fk_aluno_id, fk_curso_id, status, data_inicio, progresso)
                             VALUES (?, ?, ?, CURRENT_DATE(), ?)
                             ON DUPLICATE KEY UPDATE progresso = VALUES(progresso), status = VALUES(status)`,
                            [usuarioId, cursoDbId, statusMatricula, pct]
                        );
                    }
                } catch (matErr) {}

                // Busca o XP atualizado
                const [a] = await pool.execute('SELECT xp FROM aluno WHERE id = ?', [usuarioId]).catch(() => [[]]);
                if (a.length > 0) {
                    novoXp = a[0].xp;
                } else {
                    const [u] = await pool.execute('SELECT xp_total FROM usuarios WHERE id = ?', [usuarioId]).catch(() => [[]]);
                    novoXp = u.length > 0 ? u[0].xp_total : XP_RECOMPENSA;
                }
                primeiraVez = true;
            }
        } catch (dbErr) {
            // Fallback em memória
            const mem = obterProgressoUsuarioMemoria(usuarioId);
            if (!mem.concluidas.has(curso_id)) {
                mem.concluidas.set(curso_id, new Set());
            }
            const setAulas = mem.concluidas.get(curso_id);

            if (!setAulas.has(ordemNum)) {
                setAulas.add(ordemNum);
                mem.xp += XP_RECOMPENSA;
                primeiraVez = true;
            } else {
                primeiraVez = false;
            }
            novoXp = mem.xp;
        }

        return res.status(200).json({
            sucesso: true,
            primeiraVez,
            xp_ganha: primeiraVez ? XP_RECOMPENSA : 0,
            trofeu_desbloqueado: primeiraVez ? trofeuAula : null,
            novo_xp: novoXp,
            curso_id,
            aula_ordem: ordemNum,
            mensagem: primeiraVez ? `Aula concluída com sucesso! +${XP_RECOMPENSA} XP` : 'Aula revisada com sucesso.'
        });
    } catch (err) {
        next(err);
    }
}

export async function matricularCurso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const { curso_id } = req.body;

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }

        const curso = CATALOGO_CURSOS.find(c => c.id === curso_id);
        if (!curso) {
            return res.status(404).json({ erro: 'Curso não encontrado.' });
        }

        try {
            const [cRows] = await pool.execute('SELECT id FROM curso WHERE slug = ? LIMIT 1', [curso_id]);
            if (cRows.length > 0) {
                const cursoDbId = cRows[0].id;
                await pool.execute(
                    `INSERT INTO matricula (fk_aluno_id, fk_curso_id, status, data_inicio, progresso)
                     VALUES (?, ?, 'cursando', CURRENT_DATE(), 0)
                     ON DUPLICATE KEY UPDATE status = 'cursando'`,
                    [usuarioId, cursoDbId]
                );
            }
        } catch (dbErr) {
            // Em caso de fallback ou aluno ainda não cadastrado na tabela aluno
            try {
                await pool.execute('INSERT IGNORE INTO aluno (id, xp) VALUES (?, 0)', [usuarioId]);
                const [cRows] = await pool.execute('SELECT id FROM curso WHERE slug = ? LIMIT 1', [curso_id]);
                if (cRows.length > 0) {
                    await pool.execute(
                        `INSERT INTO matricula (fk_aluno_id, fk_curso_id, status, data_inicio, progresso)
                         VALUES (?, ?, 'cursando', CURRENT_DATE(), 0)
                         ON DUPLICATE KEY UPDATE status = 'cursando'`,
                        [usuarioId, cRows[0].id]
                    );
                }
            } catch (ignoreErr) {}
        }

        return res.status(200).json({ sucesso: true, mensagem: `Matrícula realizada no curso ${curso.nome}.`, curso_id });
    } catch (err) {
        next(err);
    }
}

export async function desmatricularCurso(req, res, next) {
    try {
        const usuarioId = req.usuario.id;
        const curso_id = req.params.curso_id || req.body.curso_id;

        if (!curso_id || typeof curso_id !== 'string') {
            return res.status(400).json({ erro: 'O campo curso_id é obrigatório.' });
        }

        try {
            const [cRows] = await pool.execute('SELECT id FROM curso WHERE slug = ? LIMIT 1', [curso_id]);
            if (cRows.length > 0) {
                const cursoDbId = cRows[0].id;
                await pool.execute('DELETE FROM matricula WHERE fk_aluno_id = ? AND fk_curso_id = ?', [usuarioId, cursoDbId]);
            }
        } catch (dbErr) {}

        return res.status(200).json({ sucesso: true, mensagem: 'Curso removido dos seus cursos.', curso_id });
    } catch (err) {
        next(err);
    }
}
