// API do painel do professor. Tudo aqui exige login de professor, e cada
// operação confere se o curso pertence a quem está logado.
import { Router } from 'express';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import pool from '../db/connection.js';
import { exigirProfessor } from '../middlewares/auth.js';
import { assincrono, idInteiro } from '../lib/http.js';
import { montarModulos } from '../lib/arvore.js';
import {
    slugify, validarCurso, validarConteudo, validarTituloEstrutura, validarRecompensa,
} from '../lib/validacao.js';

const router = Router();
router.use(exigirProfessor);

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PASTA_UPLOADS = path.join(RAIZ, 'uploads');

// ---------------------------------------------------------------------
// Conferência de dono: o :id da rota precisa pertencer a um curso do professor.
// Responde 404 (e não 403) para não revelar que o id existe.
// ---------------------------------------------------------------------
const SQL_DONO = {
    curso: `SELECT c.id AS curso_id FROM curso c
             WHERE c.id = $1 AND c.fk_professor_id = $2`,
    modulo: `SELECT c.id AS curso_id FROM modulo m
               JOIN curso c ON c.id = m.fk_curso_id
              WHERE m.id = $1 AND c.fk_professor_id = $2`,
    aula: `SELECT c.id AS curso_id FROM aula a
             JOIN modulo m ON m.id = a.fk_modulo_id
             JOIN curso c ON c.id = m.fk_curso_id
            WHERE a.id = $1 AND c.fk_professor_id = $2`,
    conteudo: `SELECT c.id AS curso_id, k.tipo FROM conteudo k
                 JOIN aula a ON a.id = k.fk_aula_id
                 JOIN modulo m ON m.id = a.fk_modulo_id
                 JOIN curso c ON c.id = m.fk_curso_id
                WHERE k.id = $1 AND c.fk_professor_id = $2`,
};

const dono = (tipo) => assincrono(async (req, res, next) => {
    const id = idInteiro(req.params.id);
    if (!id) return res.status(404).json({ erro: 'Não encontrado.' });
    const { rows } = await pool.query(SQL_DONO[tipo], [id, req.usuario.id]);
    if (!rows[0]) return res.status(404).json({ erro: 'Não encontrado.' });
    req.alvoId = id;
    req.cursoId = rows[0].curso_id;
    req.conteudoTipo = rows[0].tipo;
    next();
});

// Próxima posição dentro do pai (tabela/coluna fixas no código, nunca vindas do usuário)
async function proximaPosicao(conn, tabela, colunaPai, paiId) {
    const { rows } = await conn.query(`SELECT COALESCE(MAX(posicao), 0) + 1 AS prox FROM ${tabela} WHERE ${colunaPai} = $1`, [paiId]);
    return Number(rows[0].prox);
}

const erro400 = (res, mensagem) => res.status(400).json({ erro: mensagem });

async function emTransacao(fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const resultado = await fn(client);
        await client.query('COMMIT');
        return resultado;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

// Sobe ou desce um item trocando a posição com o vizinho (nomes de tabela/coluna fixos, nunca do usuário)
const ORDENAVEL = {
    modulo:   { tabela: 'modulo',   pai: 'fk_curso_id' },
    aula:     { tabela: 'aula',     pai: 'fk_modulo_id' },
    conteudo: { tabela: 'conteudo', pai: 'fk_aula_id' },
};

async function mover(tipo, id, direcao) {
    const { tabela, pai } = ORDENAVEL[tipo];
    await emTransacao(async (c) => {
        const atual = (await c.query(`SELECT ${pai} AS pai, posicao FROM ${tabela} WHERE id = $1`, [id])).rows[0];
        if (!atual) return;
        const sobe = direcao === 'cima';
        const viz = (await c.query(
            `SELECT id, posicao FROM ${tabela}
              WHERE ${pai} = $1 AND posicao ${sobe ? '<' : '>'} $2
              ORDER BY posicao ${sobe ? 'DESC' : 'ASC'} LIMIT 1`, [atual.pai, atual.posicao])).rows[0];
        if (!viz) return;
        await c.query(`UPDATE ${tabela} SET posicao = $1 WHERE id = $2`, [viz.posicao, id]);
        await c.query(`UPDATE ${tabela} SET posicao = $1 WHERE id = $2`, [atual.posicao, viz.id]);
    });
}

const rotaMover = (tipo) => [dono(tipo), assincrono(async (req, res) => {
    const direcao = req.body?.direcao;
    if (direcao !== 'cima' && direcao !== 'baixo') return erro400(res, 'Direção inválida.');
    await mover(tipo, req.alvoId, direcao);
    res.json({ ok: true });
})];

// ---------------------------------------------------------------------
// CURSOS
// ---------------------------------------------------------------------
router.get('/cursos', assincrono(async (req, res) => {
    const { rows } = await pool.query(`
        SELECT c.id, c.slug, c.nome, c.ativo,
               COUNT(DISTINCT m.id) AS modulos, COUNT(DISTINCT a.id) AS aulas
          FROM curso c
          LEFT JOIN modulo m ON m.fk_curso_id = c.id
          LEFT JOIN aula a   ON a.fk_modulo_id = m.id
         WHERE c.fk_professor_id = $1
         GROUP BY c.id, c.slug, c.nome, c.ativo
         ORDER BY c.id DESC`, [req.usuario.id]);
    res.json(rows);
}));

router.post('/cursos', assincrono(async (req, res) => {
    const v = validarCurso(req.body, false);
    if (v.erro) return erro400(res, v.erro);
    const d = v.valor;

    const criado = await emTransacao(async (c) => {
        const base = slugify(d.nome);
        let slug = base, n = 1;
        while ((await c.query('SELECT 1 FROM curso WHERE slug = $1', [slug])).rowCount) {
            n++;
            slug = `${base}-${n}`;
        }
        const forum = await c.query('INSERT INTO forum (nome) VALUES ($1) RETURNING id', [`Fórum – ${d.nome}`.slice(0, 150)]);
        const minutos = d.tempo_estimado_min ?? 0;
        // começa como rascunho: só aparece para os alunos quando o professor publicar
        const r = await c.query(
            `INSERT INTO curso (nome, descricao, carga_horaria, capa_url, slug, nivel, tempo_estimado_min, ativo, fk_professor_id, fk_forum_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
            [d.nome, d.descricao ?? null, Math.ceil(minutos / 60), d.capa_url ?? null, slug, d.nivel ?? null,
             d.tempo_estimado_min ?? null, d.ativo === true, req.usuario.id, forum.rows[0].id]);
        return { id: r.rows[0].id, slug };
    });
    res.status(201).json(criado);
}));

router.get('/cursos/:id', dono('curso'), assincrono(async (req, res) => {
    const { rows } = await pool.query(
        `SELECT id, slug, nome, descricao, nivel, tempo_estimado_min, capa_url, ativo
           FROM curso WHERE id = $1`, [req.alvoId]);
    res.json({ ...rows[0], modulos: await montarModulos(req.alvoId) });
}));

router.put('/cursos/:id', dono('curso'), assincrono(async (req, res) => {
    const v = validarCurso(req.body, true);
    if (v.erro) return erro400(res, v.erro);
    const d = v.valor;

    const colunas = ['nome', 'descricao', 'nivel', 'tempo_estimado_min', 'capa_url', 'ativo'];
    const sets = [], vals = [];
    for (const col of colunas) {
        if (col in d) { vals.push(d[col]); sets.push(`${col} = $${vals.length}`); }
    }
    if ('tempo_estimado_min' in d) {
        vals.push(Math.ceil((d.tempo_estimado_min ?? 0) / 60));
        sets.push(`carga_horaria = $${vals.length}`);
    }
    if (!sets.length) return erro400(res, 'Nada para atualizar.');
    vals.push(req.alvoId);
    await pool.query(`UPDATE curso SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
    res.json({ ok: true });
}));

router.delete('/cursos/:id', dono('curso'), assincrono(async (req, res) => {
    try {
        await emTransacao(async (c) => {
            const f = (await c.query('SELECT fk_forum_id FROM curso WHERE id = $1', [req.alvoId])).rows[0];
            await c.query('DELETE FROM curso WHERE id = $1', [req.alvoId]);
            await c.query('DELETE FROM forum WHERE id = $1', [f.fk_forum_id]);
        });
        res.json({ ok: true });
    } catch (err) {
        if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
            return res.status(409).json({ erro: 'Este curso tem alunos matriculados ou certificados e não pode ser excluído. Despublique-o.' });
        }
        throw err;
    }
}));

// ---------------------------------------------------------------------
// MÓDULOS
// ---------------------------------------------------------------------
router.post('/cursos/:id/modulos', dono('curso'), assincrono(async (req, res) => {
    const t = validarTituloEstrutura(req.body);
    if (t.erro) return erro400(res, t.erro);
    const pos = await proximaPosicao(pool, 'modulo', 'fk_curso_id', req.alvoId);
    const r = await pool.query(
        `INSERT INTO modulo (posicao, titulo, fk_curso_id) VALUES ($1, $2, $3) RETURNING id`,
        [pos, t.valor, req.alvoId]);
    res.status(201).json(r.rows[0]);
}));

router.put('/modulos/:id', dono('modulo'), assincrono(async (req, res) => {
    const t = validarTituloEstrutura(req.body);
    if (t.erro) return erro400(res, t.erro);
    await pool.query('UPDATE modulo SET titulo = $1 WHERE id = $2', [t.valor, req.alvoId]);
    res.json({ ok: true });
}));

router.delete('/modulos/:id', dono('modulo'), assincrono(async (req, res) => {
    await pool.query('DELETE FROM modulo WHERE id = $1', [req.alvoId]);
    res.json({ ok: true });
}));

router.post('/modulos/:id/mover', ...rotaMover('modulo'));

// ---------------------------------------------------------------------
// AULAS
// ---------------------------------------------------------------------
router.post('/modulos/:id/aulas', dono('modulo'), assincrono(async (req, res) => {
    const t = validarTituloEstrutura(req.body);
    if (t.erro) return erro400(res, t.erro);
    const x = validarRecompensa(req.body?.recompensa);
    if (x.erro) return erro400(res, x.erro);
    const pos = await proximaPosicao(pool, 'aula', 'fk_modulo_id', req.alvoId);
    const r = await pool.query(
        `INSERT INTO aula (titulo, posicao, recompensa, fk_modulo_id) VALUES ($1, $2, $3, $4) RETURNING id`,
        [t.valor, pos, x.valor, req.alvoId]);
    res.status(201).json(r.rows[0]);
}));

router.put('/aulas/:id', dono('aula'), assincrono(async (req, res) => {
    const t = validarTituloEstrutura(req.body);
    if (t.erro) return erro400(res, t.erro);
    const x = validarRecompensa(req.body?.recompensa);
    if (x.erro) return erro400(res, x.erro);
    await pool.query('UPDATE aula SET titulo = $1, recompensa = $2 WHERE id = $3', [t.valor, x.valor, req.alvoId]);
    res.json({ ok: true });
}));

router.delete('/aulas/:id', dono('aula'), assincrono(async (req, res) => {
    await pool.query('DELETE FROM aula WHERE id = $1', [req.alvoId]);
    res.json({ ok: true });
}));

router.post('/aulas/:id/mover', ...rotaMover('aula'));

// ---------------------------------------------------------------------
// CONTEÚDOS (texto, vídeo, imagem, quiz)
// ---------------------------------------------------------------------
async function gravarConteudo(c, tipo, conteudoId, d, atualizando) {
    if (tipo === 'texto') {
        if (atualizando) await c.query('UPDATE texto SET texto = $1 WHERE fk_conteudo_id = $2', [d.texto, conteudoId]);
        else await c.query('INSERT INTO texto (texto, fk_conteudo_id) VALUES ($1, $2)', [d.texto, conteudoId]);
    } else if (tipo === 'video') {
        if (atualizando) await c.query('UPDATE video SET url = $1 WHERE fk_conteudo_id = $2', [d.url, conteudoId]);
        else await c.query('INSERT INTO video (url, fk_conteudo_id) VALUES ($1, $2)', [d.url, conteudoId]);
    } else if (tipo === 'imagem') {
        if (atualizando) await c.query('UPDATE imagem SET url = $1 WHERE fk_conteudo_id = $2', [d.url, conteudoId]);
        else await c.query('INSERT INTO imagem (url, fk_conteudo_id) VALUES ($1, $2)', [d.url, conteudoId]);
    } else if (tipo === 'quiz') {
        let quizId;
        if (atualizando) {
            await c.query(
                `UPDATE quiz SET tipo = $1, pergunta = $2, template = $3, dica = $4, explicacao = $5, imagem = $6
                  WHERE fk_conteudo_id = $7`,
                [d.tipo_quiz, d.pergunta, d.template, d.dica, d.explicacao, d.imagem, conteudoId]);
            quizId = (await c.query('SELECT id FROM quiz WHERE fk_conteudo_id = $1', [conteudoId])).rows[0].id;
            await c.query('DELETE FROM alternativa WHERE fk_quiz_id = $1', [quizId]);
        } else {
            const r = await c.query(
                `INSERT INTO quiz (tipo, pergunta, template, dica, explicacao, imagem, fk_conteudo_id)
                 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
                [d.tipo_quiz, d.pergunta, d.template, d.dica, d.explicacao, d.imagem, conteudoId]);
            quizId = r.rows[0].id;
        }
        for (const [i, a] of d.alternativas.entries()) {
            await c.query(
                `INSERT INTO alternativa (texto, correto, posicao, ordem_correta, fk_quiz_id)
                 VALUES ($1,$2,$3,$4,$5)`, [a.texto, a.correto, i + 1, a.ordem_correta, quizId]);
        }
    }
}

router.post('/aulas/:id/conteudos', dono('aula'), assincrono(async (req, res) => {
    const tipo = req.body?.tipo;
    const v = validarConteudo(tipo, req.body);
    if (v.erro) return erro400(res, v.erro);

    const id = await emTransacao(async (c) => {
        const pos = await proximaPosicao(c, 'conteudo', 'fk_aula_id', req.alvoId);
        const k = await c.query(
            `INSERT INTO conteudo (tipo, posicao, titulo, fk_aula_id) VALUES ($1, $2, $3, $4) RETURNING id`,
            [tipo, pos, v.valor.titulo, req.alvoId]);
        await gravarConteudo(c, tipo, k.rows[0].id, v.valor, false);
        return k.rows[0].id;
    });
    res.status(201).json({ id });
}));

router.put('/conteudos/:id', dono('conteudo'), assincrono(async (req, res) => {
    const v = validarConteudo(req.conteudoTipo, req.body); // o tipo não muda depois de criado
    if (v.erro) return erro400(res, v.erro);

    await emTransacao(async (c) => {
        await c.query('UPDATE conteudo SET titulo = $1 WHERE id = $2', [v.valor.titulo, req.alvoId]);
        await gravarConteudo(c, req.conteudoTipo, req.alvoId, v.valor, true);
    });
    res.json({ ok: true });
}));

router.delete('/conteudos/:id', dono('conteudo'), assincrono(async (req, res) => {
    await pool.query('DELETE FROM conteudo WHERE id = $1', [req.alvoId]);
    res.json({ ok: true });
}));

router.post('/conteudos/:id/mover', ...rotaMover('conteudo'));

// ---------------------------------------------------------------------
// UPLOAD DE IMAGEM  (POST /api/professor/upload/imagem?curso=ID, corpo = bytes do arquivo)
// O tipo do arquivo é decidido pelos primeiros bytes, nunca pelo nome ou pelo Content-Type.
// Os arquivos ficam em uploads/cursos/<id>/<uuid>.<ext>; o banco guarda só o caminho.
// ---------------------------------------------------------------------
function detectarImagem(b) {
    if (b.length > 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'png';
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b.length > 6 && b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
    if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
}

router.post('/upload/imagem',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'], limit: '5mb' }),
    assincrono(async (req, res) => {
        const cursoId = idInteiro(req.query.curso);
        if (!cursoId) return erro400(res, 'Informe o curso.');
        const { rows } = await pool.query('SELECT 1 FROM curso WHERE id = $1 AND fk_professor_id = $2', [cursoId, req.usuario.id]);
        if (!rows[0]) return res.status(404).json({ erro: 'Não encontrado.' });

        if (!Buffer.isBuffer(req.body) || !req.body.length) return erro400(res, 'Envie um arquivo PNG, JPG, GIF ou WEBP de até 5 MB.');
        const ext = detectarImagem(req.body);
        if (!ext) return erro400(res, 'Arquivo não é uma imagem PNG, JPG, GIF ou WEBP válida.');

        const pasta = path.join(PASTA_UPLOADS, 'cursos', String(cursoId));
        await fs.mkdir(pasta, { recursive: true });
        const nome = `${crypto.randomUUID()}.${ext}`;
        await fs.writeFile(path.join(pasta, nome), req.body);
        res.status(201).json({ url: `/uploads/cursos/${cursoId}/${nome}` });
    }));

export default router;
