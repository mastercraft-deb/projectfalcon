import { Router } from 'express';
import pool from '../db/connection.js';
import { montarModulos, totais } from '../lib/arvore.js';
import { assincrono } from '../lib/http.js';

const router = Router();

// GET /api/cursos  -> lista dos cursos publicados
router.get('/', assincrono(async (req, res) => {
    const { rows } = await pool.query(`
        SELECT c.id, c.slug, c.nome, c.descricao, c.capa_url, c.nivel, c.tempo_estimado_min,
               u.nome || ' ' || u.sobrenome AS professor,
               COUNT(a.id)::int AS licoes,
               COALESCE(SUM(a.recompensa), 0)::int AS xp_total
          FROM curso c
          JOIN usuario u ON u.id = c.fk_professor_id
          LEFT JOIN modulo m ON m.fk_curso_id = c.id
          LEFT JOIN aula a ON a.fk_modulo_id = m.id
         WHERE c.ativo
         GROUP BY c.id, u.nome, u.sobrenome
         ORDER BY c.nome`);
    res.json(rows);
}));

// GET /api/cursos/:slug/quiz  -> o "quiz gigante": todas as perguntas do curso
// com suas alternativas certas e erradas. Filtros opcionais:
//   ?tipo=lacunas   (unica | multipla | lacunas | caca-bug | ordene)
//   ?modulo=3       (posição do módulo)
router.get('/:slug/quiz', assincrono(async (req, res) => {
    const params = [req.params.slug];
    let filtro = '';
    if (req.query.tipo)   { params.push(String(req.query.tipo));   filtro += ` AND q.tipo = $${params.length}`; }
    if (req.query.modulo) { params.push(Number(req.query.modulo) || 0); filtro += ` AND m.posicao = $${params.length}`; }

    const { rows } = await pool.query(`
        SELECT q.id, q.tipo, q.pergunta, q.template, q.dica, q.explicacao, q.imagem,
               m.posicao AS modulo, a.id AS aula_id, a.titulo AS aula,
               COALESCE(json_agg(json_build_object(
                   'id', al.id, 'texto', al.texto, 'correto', al.correto,
                   'posicao', al.posicao, 'ordem_correta', al.ordem_correta
               ) ORDER BY al.posicao) FILTER (WHERE al.id IS NOT NULL), '[]') AS alternativas
          FROM curso c
          JOIN modulo m    ON m.fk_curso_id = c.id
          JOIN aula a      ON a.fk_modulo_id = m.id
          JOIN conteudo k  ON k.fk_aula_id = a.id AND k.tipo = 'quiz'
          JOIN quiz q      ON q.fk_conteudo_id = k.id
          LEFT JOIN alternativa al ON al.fk_quiz_id = q.id
         WHERE c.slug = $1 AND c.ativo ${filtro}
         GROUP BY q.id, m.posicao, a.id, a.posicao, k.posicao
         ORDER BY m.posicao, a.posicao, k.posicao`, params);

    if (!rows.length) {
        const existe = await pool.query('SELECT 1 FROM curso WHERE slug = $1 AND ativo', [req.params.slug]);
        if (!existe.rowCount) return res.status(404).json({ erro: 'Curso não encontrado.' });
    }
    const alternativas = rows.reduce((n, r) => n + r.alternativas.length, 0);
    res.json({ curso: req.params.slug, perguntas: rows.length, alternativas, questoes: rows });
}));

// GET /api/cursos/:slug  -> curso completo: módulos > aulas > conteúdos
router.get('/:slug', assincrono(async (req, res) => {
    const { rows } = await pool.query(
        `SELECT c.id, c.slug, c.nome, c.descricao, c.capa_url, c.nivel, c.tempo_estimado_min, c.carga_horaria,
                u.nome || ' ' || u.sobrenome AS professor
           FROM curso c JOIN usuario u ON u.id = c.fk_professor_id
          WHERE c.slug = $1 AND c.ativo`, [req.params.slug]);
    const curso = rows[0];
    if (!curso) return res.status(404).json({ erro: 'Curso não encontrado.' });

    const modulos = await montarModulos(curso.id);
    res.json({ ...curso, ...totais(modulos), modulos });
}));

export default router;
