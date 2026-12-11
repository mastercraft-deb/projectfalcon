import db from '../db/connection.js';
import { CATALOGO_CURSOS } from './cursosController.js';

const TITULO_MAX = 150;
const TEXTO_TOPICO_MAX = 5000;
const TEXTO_RESPOSTA_MAX = 3000;

const encontrarCatalogo = (slug) => CATALOGO_CURSOS.find(c => c.id === slug) || null;
const nomeForumCatalogo = (cat) => `Fórum – ${cat.nome}`.slice(0, 150);

// O fórum geral é o registro de `forum` que nenhum curso referencia e não representa curso do catálogo.
export async function garantirForumGeral(conn = db) {
    const { rows } = await conn.query(`
        SELECT f.id, f.nome
          FROM forum f
          LEFT JOIN curso c ON c.fk_forum_id = f.id
         WHERE c.id IS NULL AND lower(f.nome) = 'fórum geral'
         ORDER BY f.id ASC
         LIMIT 1`);
    if (rows[0]) return rows[0];

    const { rows: outros } = await conn.query(`
        SELECT f.id, f.nome
          FROM forum f
          LEFT JOIN curso c ON c.fk_forum_id = f.id
         WHERE c.id IS NULL AND f.nome NOT LIKE 'Fórum – %'
         ORDER BY f.id ASC
         LIMIT 1`);
    if (outros[0]) return outros[0];

    const ins = await conn.query(`INSERT INTO forum (nome) VALUES ('Fórum geral') RETURNING id`);
    return { id: ins.rows[0].id, nome: 'Fórum geral' };
}

// Localiza ou cria o fórum de um curso (usa `curso.fk_forum_id` quando o curso existe no banco).
export async function garantirForumDoCurso(conn, slug) {
    if (!slug) return null;

    const { rows } = await conn.query(`
        SELECT c.id AS curso_id, c.slug, c.nome AS curso_nome, c.fk_professor_id,
               f.id AS forum_id, f.nome AS forum_nome
          FROM curso c
          JOIN forum f ON f.id = c.fk_forum_id
         WHERE c.slug = $1
         LIMIT 1`, [slug]);
    if (rows[0]) return rows[0];

    const cat = encontrarCatalogo(slug);
    if (!cat) return null;

    const nomePadrao = nomeForumCatalogo(cat);
    const nomeTrilha = `Fórum – ${cat.titulo_trilha}`.slice(0, 150);
    const { rows: existentes } = await conn.query(`
        SELECT f.id AS forum_id, f.nome AS forum_nome
          FROM forum f
          LEFT JOIN curso c ON c.fk_forum_id = f.id
         WHERE c.id IS NULL AND (f.nome = $1 OR f.nome = $2)
         ORDER BY f.id ASC
         LIMIT 1`, [nomePadrao, nomeTrilha]);

    let forumId = existentes[0]?.forum_id;
    let forumNome = existentes[0]?.forum_nome;
    if (!forumId) {
        const ins = await conn.query(`INSERT INTO forum (nome) VALUES ($1) RETURNING id`, [nomePadrao]);
        forumId = ins.rows[0].id;
        forumNome = nomePadrao;
    }

    return {
        curso_id: null,
        slug: cat.id,
        curso_nome: cat.nome,
        fk_professor_id: null,
        forum_id: forumId,
        forum_nome: forumNome,
    };
}

async function usuarioFezAtividadeNoCurso(usuarioId, slug, cursoId) {
    if (!usuarioId) return false;
    if (slug) {
        const { rows } = await db.query(
            'SELECT 1 FROM progresso WHERE usuario_id = $1 AND curso_slug = $2 LIMIT 1',
            [usuarioId, slug]
        );
        if (rows.length > 0) return true;
    }
    if (cursoId) {
        const { rows } = await db.query(
            `SELECT 1
               FROM progride pr
               JOIN aula a ON a.id = pr.fk_aula_id
               JOIN modulo m ON m.id = a.fk_modulo_id
              WHERE pr.fk_aluno_id = $1 AND m.fk_curso_id = $2 AND pr.status = 'concluida'
              LIMIT 1`,
            [usuarioId, cursoId]
        );
        if (rows.length > 0) return true;
    }
    return false;
}

async function verificarAcessoCurso({ cursoId, slug, professorId }, usuario) {
    if (!usuario) {
        return { ok: false, status: 401, erro: 'Faça login para acessar o fórum deste curso.' };
    }
    if (usuario.papeis?.adm || (professorId && Number(professorId) === Number(usuario.id))) {
        return { ok: true };
    }
    const liberado = await usuarioFezAtividadeNoCurso(usuario.id, slug, cursoId);
    if (!liberado) {
        return {
            ok: false,
            status: 403,
            erro: 'Conclua a primeira atividade deste curso para desbloquear o fórum.',
        };
    }
    return { ok: true };
}

// Resolve :forumId (pode ser "geral", id numérico do fórum ou slug do curso) e valida permissão.
async function resolverForum(identificador, usuario) {
    const raw = String(identificador ?? '').trim();
    if (!raw) return { ok: false, status: 400, erro: 'Fórum inválido.' };

    if (raw === 'geral') {
        const geral = await garantirForumGeral();
        return {
            ok: true,
            forum: {
                id: geral.id,
                slug: 'geral',
                nome: 'Geral',
                titulo_forum: geral.nome,
                geral: true,
            },
        };
    }

    if (/^\d+$/.test(raw)) {
        const forumId = Number(raw);
        const { rows } = await db.query(`
            SELECT f.id AS forum_id, f.nome AS forum_nome,
                   c.id AS curso_id, c.slug, c.nome AS curso_nome, c.fk_professor_id, c.ativo
              FROM forum f
              LEFT JOIN curso c ON c.fk_forum_id = f.id
             WHERE f.id = $1
             LIMIT 1`, [forumId]);
        const row = rows[0];
        if (!row) return { ok: false, status: 404, erro: 'Fórum não encontrado.' };

        if (row.curso_id) {
            if (!row.ativo && !usuario?.papeis?.adm && Number(row.fk_professor_id) !== Number(usuario?.id)) {
                return { ok: false, status: 404, erro: 'Fórum não encontrado.' };
            }
            const perm = await verificarAcessoCurso(
                { cursoId: row.curso_id, slug: row.slug, professorId: row.fk_professor_id },
                usuario
            );
            if (!perm.ok) return perm;
            return {
                ok: true,
                forum: {
                    id: row.forum_id,
                    slug: row.slug || String(row.forum_id),
                    nome: row.curso_nome,
                    titulo_forum: row.forum_nome,
                    geral: false,
                },
            };
        }

        const catMatch = CATALOGO_CURSOS.find(c =>
            nomeForumCatalogo(c).toLowerCase() === row.forum_nome.toLowerCase()
            || `Fórum – ${c.titulo_trilha}`.toLowerCase() === row.forum_nome.toLowerCase()
        );
        if (catMatch) {
            const perm = await verificarAcessoCurso({ cursoId: null, slug: catMatch.id, professorId: null }, usuario);
            if (!perm.ok) return perm;
            return {
                ok: true,
                forum: {
                    id: row.forum_id,
                    slug: catMatch.id,
                    nome: catMatch.nome,
                    titulo_forum: row.forum_nome,
                    geral: false,
                },
            };
        }

        return {
            ok: true,
            forum: {
                id: row.forum_id,
                slug: 'geral',
                nome: 'Geral',
                titulo_forum: row.forum_nome,
                geral: true,
            },
        };
    }

    // Identificador por slug do curso (ex.: "fisica", "python")
    const { rows } = await db.query(`
        SELECT c.id AS curso_id, c.slug, c.nome AS curso_nome, c.fk_professor_id, c.ativo,
               f.id AS forum_id, f.nome AS forum_nome
          FROM curso c
          JOIN forum f ON f.id = c.fk_forum_id
         WHERE c.slug = $1
         LIMIT 1`, [raw]);

    if (rows[0]) {
        const row = rows[0];
        if (!row.ativo && !usuario?.papeis?.adm && Number(row.fk_professor_id) !== Number(usuario?.id)) {
            return { ok: false, status: 404, erro: 'Fórum não encontrado.' };
        }
        const perm = await verificarAcessoCurso(
            { cursoId: row.curso_id, slug: row.slug, professorId: row.fk_professor_id },
            usuario
        );
        if (!perm.ok) return perm;
        return {
            ok: true,
            forum: {
                id: row.forum_id,
                slug: row.slug,
                nome: row.curso_nome,
                titulo_forum: row.forum_nome,
                geral: false,
            },
        };
    }

    const cat = encontrarCatalogo(raw);
    if (!cat) return { ok: false, status: 404, erro: 'Fórum não encontrado.' };

    const perm = await verificarAcessoCurso({ cursoId: null, slug: cat.id, professorId: null }, usuario);
    if (!perm.ok) return perm;

    const info = await garantirForumDoCurso(db, cat.id);
    return {
        ok: true,
        forum: {
            id: info.forum_id,
            slug: cat.id,
            nome: cat.nome,
            titulo_forum: info.forum_nome,
            geral: false,
        },
    };
}

function formatarTopico(row, usuario) {
    return {
        id: row.id,
        titulo: row.titulo,
        texto: row.texto,
        forum_id: row.forum_id,
        quando: Number(row.quando) || Date.now(),
        data_envio: row.data_envio,
        total_respostas: Number(row.total_respostas ?? 0),
        autor_id: row.autor_id,
        autor_nome: row.autor_nome,
        autor_nickname: row.autor_nickname || null,
        autor_foto: row.autor_foto ?? null,
        pode_apagar: Boolean(usuario && (Number(usuario.id) === Number(row.autor_id) || usuario.papeis?.adm)),
    };
}

function formatarResposta(row, usuario) {
    return {
        id: row.id,
        texto: row.texto,
        topico_id: row.topico_id,
        quando: Number(row.quando) || Date.now(),
        data_envio: row.data_envio,
        autor_id: row.autor_id,
        autor_nome: row.autor_nome,
        autor_nickname: row.autor_nickname || null,
        autor_foto: row.autor_foto ?? null,
        pode_apagar: Boolean(usuario && (Number(usuario.id) === Number(row.autor_id) || usuario.papeis?.adm)),
    };
}

// GET /api/forum -> lista Fórum Geral + fóruns dos cursos onde o usuário já fez a primeira atividade
export async function listarForuns(req, res) {
    const geral = await garantirForumGeral();
    const lista = [{
        id: geral.id,
        slug: 'geral',
        nome: 'Geral',
        titulo_forum: geral.nome,
        geral: true,
    }];

    const slugsVistos = new Set(['geral']);
    const forumIdsVistos = new Set([geral.id]);

    if (req.usuario) {
        const ehAdm = Boolean(req.usuario.papeis?.adm);
        const { rows: cursosBanco } = await db.query(
            ehAdm
                ? `SELECT c.id AS curso_id, c.slug, c.nome AS curso_nome, f.id AS forum_id, f.nome AS forum_nome
                     FROM curso c
                     JOIN forum f ON f.id = c.fk_forum_id
                    WHERE c.ativo = TRUE
                    ORDER BY c.nome ASC`
                : `SELECT c.id AS curso_id, c.slug, c.nome AS curso_nome, f.id AS forum_id, f.nome AS forum_nome
                     FROM curso c
                     JOIN forum f ON f.id = c.fk_forum_id
                    WHERE c.ativo = TRUE
                      AND (
                          c.fk_professor_id = $1
                          OR EXISTS (
                              SELECT 1 FROM progresso p
                               WHERE p.usuario_id = $1 AND p.curso_slug = c.slug
                          )
                          OR EXISTS (
                              SELECT 1 FROM progride pr
                              JOIN aula a ON a.id = pr.fk_aula_id
                              JOIN modulo m ON m.id = a.fk_modulo_id
                             WHERE pr.fk_aluno_id = $1 AND m.fk_curso_id = c.id AND pr.status = 'concluida'
                          )
                      )
                    ORDER BY c.nome ASC`,
            ehAdm ? [] : [req.usuario.id]
        );

        for (const c of cursosBanco) {
            if (forumIdsVistos.has(c.forum_id)) continue;
            forumIdsVistos.add(c.forum_id);
            const slug = c.slug || String(c.forum_id);
            slugsVistos.add(slug);
            lista.push({
                id: c.forum_id,
                slug,
                nome: c.curso_nome,
                titulo_forum: c.forum_nome,
                geral: false,
            });
        }

        // Cursos do catálogo que já têm progresso salvo mesmo que ainda não estejam na tabela `curso`
        const { rows: progSlugs } = await db.query(
            'SELECT DISTINCT curso_slug FROM progresso WHERE usuario_id = $1 ORDER BY curso_slug ASC',
            [req.usuario.id]
        );
        for (const row of progSlugs) {
            if (slugsVistos.has(row.curso_slug)) continue;
            const info = await garantirForumDoCurso(db, row.curso_slug);
            if (!info || forumIdsVistos.has(info.forum_id)) continue;
            forumIdsVistos.add(info.forum_id);
            slugsVistos.add(info.slug);
            lista.push({
                id: info.forum_id,
                slug: info.slug,
                nome: info.curso_nome,
                titulo_forum: info.forum_nome,
                geral: false,
            });
        }
    }

    const ids = lista.map(f => f.id);
    const contagens = new Map();
    if (ids.length) {
        const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
        const { rows: counts } = await db.query(
            `SELECT fk_forum_id, COUNT(*) AS total
               FROM topico
              WHERE ativo = TRUE AND fk_forum_id IN (${placeholders})
              GROUP BY fk_forum_id`,
            ids
        );
        for (const c of counts) contagens.set(Number(c.fk_forum_id), Number(c.total));
    }

    res.json({
        autenticado: Boolean(req.usuario),
        foruns: lista.map(f => ({ ...f, total_topicos: contagens.get(Number(f.id)) ?? 0 })),
    });
}

// GET /api/forum/:forumId/topicos -> lista os tópicos do fórum (mais recentes primeiro)
export async function listarTopicos(req, res) {
    const resolvido = await resolverForum(req.params.forumId, req.usuario);
    if (!resolvido.ok) return res.status(resolvido.status).json({ erro: resolvido.erro });

    const { forum } = resolvido;
    const { rows } = await db.query(`
        SELECT t.id, t.titulo, t.texto, t.data_envio,
               UNIX_TIMESTAMP(t.data_envio) * 1000 AS quando,
               t.fk_forum_id AS forum_id,
               t.fk_usuario_id AS autor_id,
               u.nome AS autor_nome,
               u.nickname AS autor_nickname,
               u.foto_de_perfil AS autor_foto,
               (SELECT COUNT(*) FROM resposta r WHERE r.fk_topico_id = t.id AND r.ativo = TRUE) AS total_respostas
          FROM topico t
          JOIN usuario u ON u.id = t.fk_usuario_id
         WHERE t.fk_forum_id = $1 AND t.ativo = TRUE
         ORDER BY t.data_envio DESC, t.id DESC`, [forum.id]);

    res.json({
        forum,
        topicos: rows.map(r => formatarTopico(r, req.usuario)),
    });
}

// POST /api/forum/:forumId/topicos -> cria um novo tópico no fórum
export async function criarTopico(req, res) {
    const resolvido = await resolverForum(req.params.forumId, req.usuario);
    if (!resolvido.ok) return res.status(resolvido.status).json({ erro: resolvido.erro });

    const titulo = String(req.body?.titulo ?? '').trim();
    const texto = String(req.body?.texto ?? '').trim();

    if (!titulo) return res.status(400).json({ erro: 'Informe um título para o tópico.' });
    if (titulo.length > TITULO_MAX) return res.status(400).json({ erro: `O título deve ter no máximo ${TITULO_MAX} caracteres.` });
    if (!texto) return res.status(400).json({ erro: 'Escreva o conteúdo do tópico.' });
    if (texto.length > TEXTO_TOPICO_MAX) return res.status(400).json({ erro: `O texto deve ter no máximo ${TEXTO_TOPICO_MAX} caracteres.` });

    const { forum } = resolvido;
    const ins = await db.query(
        `INSERT INTO topico (titulo, texto, fk_forum_id, fk_usuario_id)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [titulo, texto, forum.id, req.usuario.id]
    );

    const { rows } = await db.query(`
        SELECT t.id, t.titulo, t.texto, t.data_envio,
               UNIX_TIMESTAMP(t.data_envio) * 1000 AS quando,
               t.fk_forum_id AS forum_id,
               t.fk_usuario_id AS autor_id,
               u.nome AS autor_nome,
               u.nickname AS autor_nickname,
               u.foto_de_perfil AS autor_foto,
               0 AS total_respostas
          FROM topico t
          JOIN usuario u ON u.id = t.fk_usuario_id
         WHERE t.id = $1`, [ins.rows[0].id]);

    res.status(201).json({ topico: formatarTopico(rows[0], req.usuario) });
}

// GET /api/forum/topicos/:topicoId -> detalhe do tópico + lista de respostas
export async function obterTopico(req, res) {
    const topicoId = Number(req.params.topicoId);
    if (!Number.isInteger(topicoId) || topicoId <= 0) {
        return res.status(400).json({ erro: 'Tópico inválido.' });
    }

    const { rows } = await db.query(`
        SELECT t.id, t.titulo, t.texto, t.data_envio,
               UNIX_TIMESTAMP(t.data_envio) * 1000 AS quando,
               t.fk_forum_id AS forum_id,
               t.fk_usuario_id AS autor_id,
               u.nome AS autor_nome,
               u.nickname AS autor_nickname,
               u.foto_de_perfil AS autor_foto
          FROM topico t
          JOIN usuario u ON u.id = t.fk_usuario_id
         WHERE t.id = $1 AND t.ativo = TRUE
         LIMIT 1`, [topicoId]);

    const t = rows[0];
    if (!t) return res.status(404).json({ erro: 'Tópico não encontrado.' });

    const resolvido = await resolverForum(String(t.forum_id), req.usuario);
    if (!resolvido.ok) return res.status(resolvido.status).json({ erro: resolvido.erro });

    const { rows: respRows } = await db.query(`
        SELECT r.id, r.texto, r.data_envio,
               UNIX_TIMESTAMP(r.data_envio) * 1000 AS quando,
               r.fk_topico_id AS topico_id,
               r.fk_usuario_id AS autor_id,
               u.nome AS autor_nome,
               u.nickname AS autor_nickname,
               u.foto_de_perfil AS autor_foto
          FROM resposta r
          JOIN usuario u ON u.id = r.fk_usuario_id
         WHERE r.fk_topico_id = $1 AND r.ativo = TRUE
         ORDER BY r.data_envio ASC, r.id ASC`, [topicoId]);

    res.json({
        forum: resolvido.forum,
        topico: formatarTopico({ ...t, total_respostas: respRows.length }, req.usuario),
        respostas: respRows.map(r => formatarResposta(r, req.usuario)),
    });
}

// POST /api/forum/topicos/:topicoId/respostas -> publica uma resposta no tópico
export async function criarResposta(req, res) {
    const topicoId = Number(req.params.topicoId);
    if (!Number.isInteger(topicoId) || topicoId <= 0) {
        return res.status(400).json({ erro: 'Tópico inválido.' });
    }

    const texto = String(req.body?.texto ?? '').trim();
    if (!texto) return res.status(400).json({ erro: 'Escreva sua resposta.' });
    if (texto.length > TEXTO_RESPOSTA_MAX) {
        return res.status(400).json({ erro: `A resposta deve ter no máximo ${TEXTO_RESPOSTA_MAX} caracteres.` });
    }

    const { rows: topicoRows } = await db.query(
        'SELECT id, fk_forum_id FROM topico WHERE id = $1 AND ativo = TRUE LIMIT 1',
        [topicoId]
    );
    const t = topicoRows[0];
    if (!t) return res.status(404).json({ erro: 'Tópico não encontrado.' });

    const resolvido = await resolverForum(String(t.fk_forum_id), req.usuario);
    if (!resolvido.ok) return res.status(resolvido.status).json({ erro: resolvido.erro });

    const ins = await db.query(
        `INSERT INTO resposta (texto, fk_topico_id, fk_usuario_id)
         VALUES ($1, $2, $3) RETURNING id`,
        [texto, topicoId, req.usuario.id]
    );

    const { rows: respRows } = await db.query(`
        SELECT r.id, r.texto, r.data_envio,
               UNIX_TIMESTAMP(r.data_envio) * 1000 AS quando,
               r.fk_topico_id AS topico_id,
               r.fk_usuario_id AS autor_id,
               u.nome AS autor_nome,
               u.nickname AS autor_nickname,
               u.foto_de_perfil AS autor_foto
          FROM resposta r
          JOIN usuario u ON u.id = r.fk_usuario_id
         WHERE r.id = $1`, [ins.rows[0].id]);

    res.status(201).json({ resposta: formatarResposta(respRows[0], req.usuario) });
}

// DELETE /api/forum/topicos/:topicoId -> oculta tópico (soft delete: ativo = FALSE)
export async function apagarTopico(req, res) {
    const topicoId = Number(req.params.topicoId);
    if (!Number.isInteger(topicoId) || topicoId <= 0) {
        return res.status(400).json({ erro: 'Tópico inválido.' });
    }

    const { rows } = await db.query(
        'SELECT id, fk_usuario_id FROM topico WHERE id = $1 AND ativo = TRUE LIMIT 1',
        [topicoId]
    );
    const t = rows[0];
    if (!t) return res.status(404).json({ erro: 'Tópico não encontrado.' });

    const dono = Number(t.fk_usuario_id) === Number(req.usuario.id);
    if (!dono && !req.usuario.papeis?.adm) {
        return res.status(403).json({ erro: 'Você só pode apagar os seus próprios tópicos.' });
    }

    await db.query('UPDATE topico SET ativo = FALSE WHERE id = $1', [topicoId]);
    res.json({ sucesso: true });
}

// DELETE /api/forum/respostas/:respostaId -> oculta resposta (soft delete: ativo = FALSE)
export async function apagarResposta(req, res) {
    const respostaId = Number(req.params.respostaId);
    if (!Number.isInteger(respostaId) || respostaId <= 0) {
        return res.status(400).json({ erro: 'Resposta inválida.' });
    }

    const { rows } = await db.query(
        'SELECT id, fk_usuario_id FROM resposta WHERE id = $1 AND ativo = TRUE LIMIT 1',
        [respostaId]
    );
    const r = rows[0];
    if (!r) return res.status(404).json({ erro: 'Resposta não encontrada.' });

    const dono = Number(r.fk_usuario_id) === Number(req.usuario.id);
    if (!dono && !req.usuario.papeis?.adm) {
        return res.status(403).json({ erro: 'Você só pode apagar as suas próprias respostas.' });
    }

    await db.query('UPDATE resposta SET ativo = FALSE WHERE id = $1', [respostaId]);
    res.json({ sucesso: true });
}
