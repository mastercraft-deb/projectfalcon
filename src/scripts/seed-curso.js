// =====================================================================
// Cadastra um curso inteiro no banco a partir dos arquivos do site:
//   - a página do curso  (ex.: courses/fisica.html)  -> título, descrição, XP, tempo, nível, capa
//   - o banco de conteúdo (ex.: conteudo/fisica.js)  -> aulas, vídeos, textos e fases gamificadas
//
// Uso (na raiz do projeto):
//   node src/scripts/seed-curso.js fisica  caminho/fisica.html  caminho/fisica.js
//   node src/scripts/seed-curso.js fisica  caminho/fisica.html  caminho/fisica.js --dry-run   (só mostra, não grava)
//   node src/scripts/seed-curso.js fisica  caminho/fisica.html  caminho/fisica.js --recriar   (apaga o curso e cadastra de novo)
//
// As fases gamificadas viram quiz + alternativas (certas e erradas).
// Os vídeos recebem o link de teste abaixo até você ter os reais no YouTube.
// =====================================================================
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pathToFileURL } from 'url';

const VIDEO_TESTE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const PROFESSOR_EMAIL = 'professor.galea@galea.local';

const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const [slug, htmlPath, jsPath] = args.filter(a => !a.startsWith('--'));
const DRY = flags.has('--dry-run');
const RECRIAR = flags.has('--recriar');

if (!slug || !htmlPath || !jsPath) {
    console.error('Uso: node src/scripts/seed-curso.js <slug> <pagina.html> <conteudo.js> [--dry-run] [--recriar]');
    process.exit(1);
}

// ---------- 1) metadados da página HTML ----------
function lerMetadados(html) {
    const pega = (re) => (html.match(re)?.[1] ?? '').replace(/\s+/g, ' ').trim();
    const h = pega(/id="curso-titulo"[^>]*>(.*?)<\/h1>/s);
    const tempo = html.match(/id="curso-tempo"[^>]*>\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/);
    return {
        nome: h || slug,
        descricao: pega(/id="curso-descricao"[^>]*>(.*?)<\/p>/s),
        xpTotal: Number(pega(/id="curso-xp"[^>]*>\s*(\d+)/)) || 0,
        tempoMin: (Number(tempo?.[1] ?? 0) * 60) + Number(tempo?.[2] ?? 0),
        nivel: pega(/id="curso-nivel"[^>]*>([^<]+)/).toLowerCase() || null,
        capa: pega(/class="capa-img"[^>]*src="([^"]+)"/).replace(/^(\.\.\/)+/, '') || null,
    };
}

// ---------- 2) estrutura das aulas ----------
const cortar = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function primeiroTitulo(texto, fallback) {
    const m = String(texto ?? '').match(/^###\s*(?:\d+\.\s*)?(.+)$/m);
    return m ? m[1].trim() : fallback;
}

// Cada módulo começa numa aula do tipo "texto" (ciclo: texto -> vídeo -> gamificada)
function agruparEmModulos(banco) {
    const ids = Object.keys(banco).map(Number).sort((a, b) => a - b);
    const modulos = [];
    for (const id of ids) {
        const aula = { id, ...banco[id] };
        if (aula.tipo === 'texto' || modulos.length === 0) modulos.push([]);
        modulos[modulos.length - 1].push(aula);
    }
    return modulos;
}

function montarPlano(banco, meta) {
    const grupos = agruparEmModulos(banco);
    const totalAulas = grupos.flat().length;
    const recompensa = totalAulas ? Math.round(meta.xpTotal / totalAulas) : 0;

    return grupos.map((aulas, i) => {
        const video = aulas.find(a => a.video)?.video?.titulo;
        return {
            posicao: i + 1,
            titulo: cortar(video || `Bloco ${i + 1}`, 150),
            aulas: aulas.map((a, j) => {
                const base = { posicao: j + 1, recompensa, conteudos: [] };
                if (a.tipo === 'texto') {
                    base.titulo = cortar(`Leitura: ${primeiroTitulo(a.conteudo, `Aula ${a.id}`)}`, 150);
                    base.conteudos.push({ tipo: 'texto', titulo: 'Leitura', texto: a.conteudo });
                } else if (a.tipo === 'video-resumo') {
                    base.titulo = cortar(a.video?.titulo || `Aula ${a.id}`, 150);
                    base.conteudos.push({ tipo: 'video', titulo: cortar(a.video?.titulo || 'Videoaula', 150), url: VIDEO_TESTE });
                    base.conteudos.push({ tipo: 'texto', titulo: 'Resumo', texto: a.conteudo });
                } else if (a.tipo === 'gamificada') {
                    base.titulo = cortar(`Desafio: ${video || `Bloco ${i + 1}`}`, 150);
                    (a.gamificacao?.etapas ?? []).forEach((e, k) => base.conteudos.push(converterEtapa(e, k)));
                } else {
                    throw new Error(`Aula ${a.id}: tipo desconhecido "${a.tipo}"`);
                }
                base.idOriginal = a.id;
                return base;
            }),
        };
    });
}

// Uma fase gamificada vira uma pergunta de quiz com alternativas certas/erradas
function converterEtapa(e, k) {
    let alts;
    if (e.tipo === 'grid-chips') {
        alts = e.opcoes.map(o => ({ texto: o.texto, correto: !!o.correta, ordem_correta: null }));
    } else if (e.tipo === 'lacunas') {
        alts = e.opcoes.map(o => ({ texto: String(o), correto: String(o) === String(e.respostaCorreta), ordem_correta: null }));
    } else if (e.tipo === 'caca-bug') {
        alts = e.linhasCodigo.map((l, i) => ({ texto: l, correto: i === e.linhaBug, ordem_correta: null }));
    } else if (e.tipo === 'ordene') {
        alts = e.itens.map(t => {
            const p = e.ordemCorreta.indexOf(t);
            if (p < 0) throw new Error(`Fase ${k + 1} (ordene): item fora de "ordemCorreta": ${t}`);
            return { texto: t, correto: true, ordem_correta: p + 1 };
        });
    } else {
        throw new Error(`Fase ${k + 1}: tipo desconhecido "${e.tipo}"`);
    }
    const certas = alts.filter(a => a.correto).length;
    if (alts.length < 2) throw new Error(`Fase ${k + 1} (${e.tipo}): menos de 2 alternativas`);
    if (e.tipo === 'lacunas' && certas !== 1) throw new Error(`Fase ${k + 1} (lacunas): esperava 1 resposta certa, achei ${certas}`);
    if (e.tipo === 'caca-bug' && certas !== 1) throw new Error(`Fase ${k + 1} (caca-bug): linhaBug=${e.linhaBug} não bate com as linhas`);
    if (e.tipo === 'grid-chips' && certas < 1) throw new Error(`Fase ${k + 1} (grid-chips): nenhuma alternativa correta`);
    return {
        tipo: 'quiz', titulo: `Fase ${k + 1}`, tipo_quiz: e.tipo === 'grid-chips' ? 'multipla' : e.tipo,
        pergunta: e.enunciado, template: e.template ?? null, dica: e.dica ?? null, explicacao: e.explicacao ?? null,
        alternativas: alts,
    };
}

function resumo(plano) {
    const cont = {};
    let aulas = 0, conteudos = 0;
    for (const m of plano) for (const a of m.aulas) {
        aulas++;
        for (const c of a.conteudos) {
            conteudos++;
            const k = c.tipo === 'quiz' ? `quiz:${c.tipo_quiz}` : c.tipo;
            cont[k] = (cont[k] || 0) + 1;
            if (c.tipo === 'quiz') cont.alternativas = (cont.alternativas || 0) + c.alternativas.length;
        }
    }
    return { modulos: plano.length, aulas, conteudos, porTipo: cont };
}

// ---------- 3) carregar arquivos ----------
const html = fs.readFileSync(htmlPath, 'utf8');
const meta = lerMetadados(html);

globalThis.window = globalThis.window || {};
await import(pathToFileURL(path.resolve(jsPath)).href);
const banco = globalThis.window.GaleaBancosConteudo?.[slug];
if (!banco) {
    console.error(`O arquivo ${jsPath} não define window.GaleaBancosConteudo.${slug}`);
    process.exit(1);
}

const plano = montarPlano(banco, meta);
console.log('Curso:', meta);
console.log('Plano:', JSON.stringify(resumo(plano)));

if (DRY) {
    console.log('\n--dry-run: nada foi gravado. Primeiro módulo:');
    console.log(JSON.stringify(plano[0].aulas.map(a => ({ titulo: a.titulo, conteudos: a.conteudos.map(c => c.tipo_quiz || c.tipo) })), null, 2));
    process.exit(0);
}

// ---------- 4) gravar no banco (tudo ou nada) ----------
const { default: pool } = await import('../db/connection.js');
const { default: bcrypt } = await import('bcrypt');

const client = await pool.connect();
try {
    await client.query('BEGIN');

    // professor dono dos cursos de teste (conta sem login real: senha aleatória)
    let prof = await client.query('SELECT id FROM usuario WHERE lower(e_mail) = $1', [PROFESSOR_EMAIL]);
    let profId = prof.rows[0]?.id;
    if (!profId) {
        const hash = await bcrypt.hash(crypto.randomUUID(), 12);
        const r = await client.query(
            `INSERT INTO usuario (nome, nickname, e_mail, senha) VALUES ('Equipe Galea', 'Galea', $1, $2) RETURNING id`,
            [PROFESSOR_EMAIL, hash]);
        profId = r.rows[0].id;
    }
    await client.query('INSERT INTO professor (fk_usuario_id) VALUES ($1) ON DUPLICATE KEY UPDATE fk_usuario_id = fk_usuario_id', [profId]);

    // curso já existe?
    const ja = await client.query('SELECT id, fk_forum_id FROM curso WHERE slug = $1', [slug]);
    if (ja.rows[0]) {
        if (!RECRIAR) {
            throw new Error(`O curso "${slug}" já está cadastrado. Use --recriar para apagar e cadastrar de novo.`);
        }
        await client.query('DELETE FROM curso WHERE id = $1', [ja.rows[0].id]);
        await client.query('DELETE FROM forum WHERE id = $1', [ja.rows[0].fk_forum_id]);
    }

    const nomeForum = `Fórum – ${meta.nome}`;
    const nomeForumBase = `Fórum – ${meta.nome.split('–')[0].trim()}`;
    const forumExistente = await client.query(
        `SELECT f.id FROM forum f LEFT JOIN curso c ON c.fk_forum_id = f.id
          WHERE c.id IS NULL AND (f.nome = $1 OR f.nome = $2)
          ORDER BY f.id ASC LIMIT 1`,
        [nomeForum, nomeForumBase]);
    const forumId = forumExistente.rows[0]?.id
        ?? (await client.query('INSERT INTO forum (nome) VALUES ($1) RETURNING id', [nomeForum])).rows[0].id;
    const curso = await client.query(
        `INSERT INTO curso (nome, descricao, carga_horaria, capa_url, slug, nivel, tempo_estimado_min, fk_professor_id, fk_forum_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [meta.nome, meta.descricao, Math.ceil(meta.tempoMin / 60), meta.capa, slug, meta.nivel, meta.tempoMin, profId, forumId]);
    const cursoId = curso.rows[0].id;

    for (const m of plano) {
        const mod = await client.query(
            'INSERT INTO modulo (posicao, titulo, fk_curso_id) VALUES ($1,$2,$3) RETURNING id',
            [m.posicao, m.titulo, cursoId]);
        for (const a of m.aulas) {
            const aula = await client.query(
                'INSERT INTO aula (titulo, posicao, recompensa, fk_modulo_id) VALUES ($1,$2,$3,$4) RETURNING id',
                [a.titulo, a.posicao, a.recompensa, mod.rows[0].id]);
            let pos = 0;
            for (const c of a.conteudos) {
                pos++;
                const cont = await client.query(
                    'INSERT INTO conteudo (tipo, posicao, titulo, fk_aula_id) VALUES ($1,$2,$3,$4) RETURNING id',
                    [c.tipo, pos, c.titulo, aula.rows[0].id]);
                const cid = cont.rows[0].id;
                if (c.tipo === 'texto') {
                    await client.query('INSERT INTO texto (texto, fk_conteudo_id) VALUES ($1,$2)', [c.texto, cid]);
                } else if (c.tipo === 'video') {
                    await client.query('INSERT INTO video (url, fk_conteudo_id) VALUES ($1,$2)', [c.url, cid]);
                } else {
                    const q = await client.query(
                        `INSERT INTO quiz (tipo, pergunta, template, dica, explicacao, fk_conteudo_id)
                         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
                        [c.tipo_quiz, c.pergunta, c.template, c.dica, c.explicacao, cid]);
                    for (const [i, alt] of c.alternativas.entries()) {
                        await client.query(
                            `INSERT INTO alternativa (texto, correto, posicao, ordem_correta, fk_quiz_id)
                             VALUES ($1,$2,$3,$4,$5)`,
                            [alt.texto, alt.correto, i + 1, alt.ordem_correta, q.rows[0].id]);
                    }
                }
            }
        }
    }

    await client.query('COMMIT');
    console.log(`\nOK: curso "${meta.nome}" cadastrado (id ${cursoId}).`);
} catch (err) {
    await client.query('ROLLBACK');
    console.error('\nErro, nada foi gravado:', err.message);
    process.exitCode = 1;
} finally {
    client.release();
    await pool.end();
}
