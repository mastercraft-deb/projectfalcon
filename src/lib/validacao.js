// Validações do painel do professor. Funções puras: não acessam o banco.

export const NIVEIS = ['iniciante', 'intermediario', 'avancado'];
export const TIPOS_QUIZ = ['unica', 'multipla', 'lacunas', 'caca-bug', 'ordene'];

export function slugify(texto) {
    const s = String(texto ?? '')
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
    return s || 'curso';
}

// Extrai o id de 11 caracteres de um link do YouTube (watch, youtu.be, embed, shorts)
export function idYoutube(entrada) {
    let u;
    try { u = new URL(String(entrada ?? '').trim()); } catch { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.replace(/^(www\.|m\.)/, '');
    let id = null;
    if (host === 'youtu.be') {
        id = u.pathname.split('/')[1];
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        if (u.pathname === '/watch') id = u.searchParams.get('v');
        else id = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

// Imagem aceita: arquivo enviado (/uploads/...), imagem do site (images/...) ou link https
export function validarImagemRef(valor) {
    const s = String(valor ?? '').trim();
    if (!s || s.length > 255 || s.includes('..')) return null;
    if (/^\/uploads\/[A-Za-z0-9/_.-]+$/.test(s)) return s;
    if (/^images\/[A-Za-z0-9/_.-]+$/.test(s)) return s;
    try { return new URL(s).protocol === 'https:' ? s : null; } catch { return null; }
}

const texto = (v) => String(v ?? '').trim();
const opcional = (v) => (texto(v) === '' ? null : texto(v));

export function validarQuiz(b) {
    const tipo = b.tipo_quiz;
    if (!TIPOS_QUIZ.includes(tipo)) return { erro: 'Tipo de quiz inválido.' };

    const pergunta = texto(b.pergunta);
    if (!pergunta) return { erro: 'Escreva a pergunta.' };
    if (pergunta.length > 2000) return { erro: 'Pergunta muito longa (máximo 2000 caracteres).' };

    if (!Array.isArray(b.alternativas)) return { erro: 'Informe as alternativas.' };
    if (b.alternativas.length < 2 || b.alternativas.length > 12) return { erro: 'Use de 2 a 12 alternativas.' };

    const alternativas = [];
    for (const [i, a] of b.alternativas.entries()) {
        const t = texto(a?.texto);
        if (!t) return { erro: `A alternativa ${i + 1} está vazia.` };
        if (t.length > 500) return { erro: `A alternativa ${i + 1} passa de 500 caracteres.` };
        alternativas.push({ texto: t, correto: tipo === 'ordene' ? true : a?.correto === true, ordem_correta: tipo === 'ordene' ? i + 1 : null });
    }

    if (tipo !== 'caca-bug') {
        const vistos = new Set(alternativas.map(a => a.texto.toLowerCase()));
        if (vistos.size !== alternativas.length) return { erro: 'Há alternativas repetidas.' };
    }

    const certas = alternativas.filter(a => a.correto).length;
    if ((tipo === 'unica' || tipo === 'lacunas' || tipo === 'caca-bug') && certas !== 1) {
        return { erro: 'Marque exatamente uma alternativa como correta.' };
    }
    if (tipo === 'multipla' && certas < 1) return { erro: 'Marque pelo menos uma alternativa correta.' };

    let template = null;
    if (tipo === 'lacunas') {
        template = texto(b.template);
        if ((template.match(/\{lacuna\}/g) || []).length !== 1) {
            return { erro: 'A frase precisa ter exatamente um {lacuna}.' };
        }
        if (template.length > 2000) return { erro: 'Frase muito longa.' };
    }

    let imagem = null;
    if (texto(b.imagem) !== '') {
        imagem = validarImagemRef(b.imagem);
        if (!imagem) return { erro: 'Imagem da pergunta inválida.' };
    }

    return {
        valor: {
            tipo_quiz: tipo, pergunta, template, imagem, alternativas,
            dica: opcional(b.dica), explicacao: opcional(b.explicacao),
        },
    };
}

// Valida o corpo de um conteúdo (texto, vídeo, imagem ou quiz)
export function validarConteudo(tipo, b) {
    b = b ?? {};
    const titulo = opcional(b.titulo);
    if (titulo && titulo.length > 150) return { erro: 'Título muito longo (máximo 150 caracteres).' };

    if (tipo === 'texto') {
        const t = texto(b.texto);
        if (!t) return { erro: 'Escreva o texto.' };
        if (t.length > 50000) return { erro: 'Texto muito longo (máximo 50.000 caracteres).' };
        return { valor: { titulo, texto: t } };
    }
    if (tipo === 'video') {
        const id = idYoutube(b.url);
        if (!id) return { erro: 'Cole um link válido do YouTube.' };
        return { valor: { titulo, url: `https://www.youtube.com/watch?v=${id}` } };
    }
    if (tipo === 'imagem') {
        const ref = validarImagemRef(b.url);
        if (!ref) return { erro: 'Envie uma imagem ou informe um link https válido.' };
        return { valor: { titulo, url: ref } };
    }
    if (tipo === 'quiz') {
        const q = validarQuiz(b);
        return q.erro ? q : { valor: { titulo, ...q.valor } };
    }
    return { erro: 'Tipo de conteúdo inválido.' };
}

// Valida os dados do curso. Com parcial=true, só valida os campos enviados.
export function validarCurso(b, parcial) {
    b = b ?? {};
    const v = {};

    if (!parcial || 'nome' in b) {
        const nome = texto(b.nome);
        if (!nome) return { erro: 'Dê um nome ao curso.' };
        if (nome.length > 150) return { erro: 'Nome muito longo (máximo 150 caracteres).' };
        v.nome = nome;
    }
    if ('descricao' in b) {
        const d = opcional(b.descricao);
        if (d && d.length > 5000) return { erro: 'Descrição muito longa (máximo 5000 caracteres).' };
        v.descricao = d;
    }
    if ('nivel' in b) {
        const n = opcional(b.nivel);
        if (n && !NIVEIS.includes(n)) return { erro: 'Nível inválido.' };
        v.nivel = n;
    }
    if ('tempo_estimado_min' in b) {
        const t = b.tempo_estimado_min === '' || b.tempo_estimado_min == null ? null : Number(b.tempo_estimado_min);
        if (t !== null && (!Number.isInteger(t) || t < 0 || t > 6000)) return { erro: 'Tempo estimado inválido (0 a 6000 minutos).' };
        v.tempo_estimado_min = t;
    }
    if ('capa_url' in b) {
        if (texto(b.capa_url) === '') v.capa_url = null;
        else {
            const c = validarImagemRef(b.capa_url);
            if (!c) return { erro: 'Imagem de capa inválida.' };
            v.capa_url = c;
        }
    }
    if ('ativo' in b) v.ativo = b.ativo === true;
    return { valor: v };
}

export function validarTituloEstrutura(b, obrigatorio = true) {
    const t = texto(b?.titulo);
    if (!t && obrigatorio) return { erro: 'Informe o título.' };
    if (t.length > 150) return { erro: 'Título muito longo (máximo 150 caracteres).' };
    return { valor: t };
}

export function validarRecompensa(valor) {
    if (valor === undefined || valor === null || valor === '') return { valor: 0 };
    const n = Number(valor);
    if (!Number.isInteger(n) || n < 0 || n > 10000) return { erro: 'XP inválido (0 a 10000).' };
    return { valor: n };
}
