// Monta a árvore de um curso: módulos > aulas > conteúdos (com quizzes e alternativas).
// Usada pela API pública (alunos) e pelo painel do professor.
import pool from '../db/connection.js';

// "https://www.youtube.com/watch?v=ID" ou "https://youtu.be/ID" -> ID
export function youtubeId(url) {
    try {
        const u = new URL(url);
        if (u.hostname === 'youtu.be') return u.pathname.slice(1) || null;
        return u.searchParams.get('v');
    } catch {
        return null;
    }
}

export async function montarModulos(cursoId) {
    const { rows } = await pool.query(`
        SELECT m.id AS modulo_id, m.posicao AS modulo_pos, m.titulo AS modulo_titulo,
               a.id AS aula_id, a.posicao AS aula_pos, a.titulo AS aula_titulo, a.recompensa,
               k.id AS conteudo_id, k.posicao AS conteudo_pos, k.tipo, k.titulo AS conteudo_titulo,
               t.texto, t.formato, v.url AS video_url, i.url AS imagem_url,
               q.id AS quiz_id, q.tipo AS tipo_quiz, q.pergunta, q.template, q.dica, q.explicacao,
               q.imagem AS quiz_imagem
          FROM modulo m
          LEFT JOIN aula a     ON a.fk_modulo_id = m.id
          LEFT JOIN conteudo k ON k.fk_aula_id = a.id
          LEFT JOIN texto t    ON t.fk_conteudo_id = k.id
          LEFT JOIN video v    ON v.fk_conteudo_id = k.id
          LEFT JOIN imagem i   ON i.fk_conteudo_id = k.id
          LEFT JOIN quiz q     ON q.fk_conteudo_id = k.id
         WHERE m.fk_curso_id = $1
         ORDER BY m.posicao, m.id, a.posicao, a.id, k.posicao, k.id`, [cursoId]);

    // alternativas (certas e erradas) de todos os quizzes do curso
    const { rows: alts } = await pool.query(`
        SELECT al.id, al.fk_quiz_id, al.texto, al.correto, al.posicao, al.ordem_correta
          FROM alternativa al
          JOIN quiz q     ON q.id = al.fk_quiz_id
          JOIN conteudo k ON k.id = q.fk_conteudo_id
          JOIN aula a     ON a.id = k.fk_aula_id
          JOIN modulo m   ON m.id = a.fk_modulo_id
         WHERE m.fk_curso_id = $1
         ORDER BY al.fk_quiz_id, al.posicao, al.id`, [cursoId]);

    const altsPorQuiz = new Map();
    for (const a of alts) {
        if (!altsPorQuiz.has(a.fk_quiz_id)) altsPorQuiz.set(a.fk_quiz_id, []);
        altsPorQuiz.get(a.fk_quiz_id).push({
            id: a.id, texto: a.texto, correto: Boolean(a.correto), posicao: a.posicao, ordem_correta: a.ordem_correta,
        });
    }

    const modulos = [];
    const mods = new Map();
    const aulas = new Map();

    for (const r of rows) {
        if (!mods.has(r.modulo_id)) {
            const m = { id: r.modulo_id, posicao: r.modulo_pos, titulo: r.modulo_titulo, aulas: [] };
            mods.set(r.modulo_id, m);
            modulos.push(m);
        }
        if (!r.aula_id) continue; // módulo ainda sem aulas

        if (!aulas.has(r.aula_id)) {
            const a = { id: r.aula_id, posicao: r.aula_pos, titulo: r.aula_titulo, recompensa: r.recompensa, conteudos: [] };
            aulas.set(r.aula_id, a);
            mods.get(r.modulo_id).aulas.push(a);
        }
        if (!r.conteudo_id) continue; // aula ainda sem conteúdo

        const c = { id: r.conteudo_id, posicao: r.conteudo_pos, tipo: r.tipo, titulo: r.conteudo_titulo };
        if (r.tipo === 'texto') { c.texto = r.texto; c.formato = r.formato; }
        if (r.tipo === 'imagem') { c.url = r.imagem_url; }
        if (r.tipo === 'video') {
            c.url = r.video_url;
            const id = youtubeId(r.video_url);
            c.embed_url = id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
        }
        if (r.tipo === 'quiz') {
            Object.assign(c, {
                tipo_quiz: r.tipo_quiz, pergunta: r.pergunta, template: r.template, imagem: r.quiz_imagem,
                dica: r.dica, explicacao: r.explicacao, alternativas: altsPorQuiz.get(r.quiz_id) ?? [],
            });
        }
        aulas.get(r.aula_id).conteudos.push(c);
    }
    return modulos;
}

export function totais(modulos) {
    const todas = modulos.flatMap(m => m.aulas);
    return { licoes: todas.length, xp_total: todas.reduce((s, a) => s + a.recompensa, 0) };
}
