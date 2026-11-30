/* =====================================================
   aula-db.html: mostra uma aula do banco (vídeo, texto, imagem e quizzes jogáveis).
   Uso: aula-db.html?curso=fisica&aula=12
   Tipos de quiz: unica, multipla, lacunas, caca-bug, ordene.
   ===================================================== */
(async () => {
    const { h, substituir, urlSegura, buscarCurso, markdown, params } = window.GaleaDB;
    const pagina = document.getElementById('pagina');
    const slug = params.get('curso');
    const aulaId = Number(params.get('aula'));

    const erro = (msg) => substituir(pagina, h('p', { class: 'db-aviso db-erro', role: 'alert' }, msg));
    if (!slug || !aulaId) return erro('Abra esta página assim: aula-db.html?curso=fisica&aula=12');

    document.getElementById('voltar').href = `curso-db.html?curso=${encodeURIComponent(slug)}`;

    let curso;
    try { curso = await buscarCurso(slug); } catch (e) { return erro(e.message); }

    // lista de todas as aulas na ordem, para os botões anterior/próxima
    const todas = curso.modulos.flatMap((m, mi) => m.aulas.map(a => ({ ...a, modulo: m, moduloNum: mi + 1 })));
    const i = todas.findIndex(a => a.id === aulaId);
    if (i < 0) return erro('Aula não encontrada neste curso.');
    const aula = todas[i];
    document.title = `${aula.titulo} – ${curso.nome}`;

    // ---------- quiz ----------
    const embaralhar = (lista, naoIgualA) => {
        const a = [...lista];
        for (let k = a.length - 1; k > 0; k--) {
            const j = Math.floor(Math.random() * (k + 1));
            [a[k], a[j]] = [a[j], a[k]];
        }
        if (naoIgualA && a.length > 1 && a.every((x, k) => x === naoIgualA[k])) return embaralhar(lista, naoIgualA);
        return a;
    };

    const ROTULO = { unica: 'Escolha uma', multipla: 'Marque todas as corretas', lacunas: 'Complete a frase', 'caca-bug': 'Caça-bug', ordene: 'Ordene' };

    function criarQuiz(c, aoResponder) {
        const alts = c.alternativas;
        const tipo = c.tipo_quiz;
        const multipla = tipo === 'multipla';
        const certas = new Set(alts.filter(a => a.correto).map(a => a.id));
        const corretaOrdem = [...alts].sort((a, b) => a.ordem_correta - b.ordem_correta).map(a => a.id);

        let respondeu = false;
        let jaContou = false;
        let selecionados = new Set();
        let sequencia = [];             // só no tipo "ordene"
        let botoes = new Map();

        const area = h('div');
        const feedback = h('div', { 'aria-live': 'polite' });
        const dicaEl = h('p', { class: 'db-quiz-dica', hidden: true }, c.dica || '');
        const btnVerificar = h('button', { class: 'db-btn', type: 'button', disabled: true, onclick: verificar }, 'Verificar');
        const btnDica = c.dica ? h('button', { class: 'db-btn db-claro', type: 'button', onclick: () => { dicaEl.hidden = !dicaEl.hidden; } }, 'Dica') : null;
        const btnOutra = h('button', { class: 'db-btn db-claro', type: 'button', hidden: true, onclick: reiniciar }, 'Tentar de novo');
        let lacunaEl = null;

        const textoDe = (id) => alts.find(a => a.id === id).texto;

        function podeVerificar() {
            return tipo === 'ordene' ? sequencia.length === alts.length : selecionados.size > 0;
        }

        function atualizar() {
            for (const [id, b] of botoes) {
                const marcado = selecionados.has(id);
                b.classList.toggle('db-marcado', marcado);
                b.setAttribute('aria-pressed', String(marcado));
            }
            if (lacunaEl) {
                const id = [...selecionados][0];
                lacunaEl.textContent = id ? textoDe(id) : '______';
            }
            btnVerificar.disabled = respondeu || !podeVerificar();
        }

        function escolher(a) {
            if (respondeu) return;
            if (multipla) {
                if (selecionados.has(a.id)) selecionados.delete(a.id); else selecionados.add(a.id);
            } else {
                selecionados = new Set([a.id]);
            }
            atualizar();
        }

        function montar() {
            botoes = new Map();
            const opcoes = h('div', { class: 'db-quiz-opcoes' + (tipo === 'caca-bug' || tipo === 'unica' ? ' db-coluna' : '') });

            if (tipo === 'ordene') {
                const embaralhados = embaralhar(corretaOrdem, corretaOrdem);
                const seqEl = h('div', { class: 'db-sequencia', 'aria-label': 'Sua ordem' });
                const render = () => {
                    seqEl.replaceChildren(...sequencia.map(id => {
                        const b = h('button', { type: 'button', class: 'db-chip', 'data-id': id, onclick: () => { if (!respondeu) { sequencia = sequencia.filter(x => x !== id); render(); } } },
                            `${sequencia.indexOf(id) + 1}. ${textoDe(id)}`);
                        return b;
                    }));
                    for (const [id, b] of botoes) { b.hidden = sequencia.includes(id); }
                    btnVerificar.disabled = respondeu || !podeVerificar();
                };
                embaralhados.forEach(id => {
                    const b = h('button', { type: 'button', class: 'db-chip', onclick: () => { if (!respondeu) { sequencia.push(id); render(); } } }, textoDe(id));
                    botoes.set(id, b);
                    opcoes.append(b);
                });
                area.replaceChildren(seqEl, opcoes);
                area._render = render;
                render();
                return;
            }

            alts.forEach(a => {
                const b = h('button', { type: 'button', class: 'db-chip' + (tipo === 'caca-bug' ? ' db-linha-codigo' : ''), 'aria-pressed': 'false', onclick: () => escolher(a) }, a.texto);
                botoes.set(a.id, b);
                opcoes.append(b);
            });

            if (tipo === 'lacunas') {
                const [antes, depois] = String(c.template || '{lacuna}').split('{lacuna}');
                lacunaEl = h('span', { class: 'db-lacuna' }, '______');
                area.replaceChildren(h('p', {}, antes, lacunaEl, depois ?? ''), opcoes);
            } else {
                area.replaceChildren(opcoes);
            }
            atualizar();
        }

        function verificar() {
            if (respondeu || !podeVerificar()) return;
            respondeu = true;
            let acertou;

            if (tipo === 'ordene') {
                acertou = sequencia.every((id, k) => id === corretaOrdem[k]);
                area.querySelectorAll('.db-sequencia .db-chip').forEach(b => {
                    const id = Number(b.dataset.id);
                    b.classList.add(sequencia.indexOf(id) >= 0 && corretaOrdem[sequencia.indexOf(id)] === id ? 'db-certo' : 'db-errado');
                    b.disabled = true;
                });
            } else {
                acertou = selecionados.size === certas.size && [...selecionados].every(id => certas.has(id));
                for (const [id, b] of botoes) {
                    b.disabled = true;
                    if (certas.has(id)) b.classList.add('db-certo');
                    else if (selecionados.has(id)) b.classList.add('db-errado');
                }
            }

            feedback.replaceChildren(h('div', { class: 'db-quiz-resultado ' + (acertou ? 'db-ok' : 'db-erro') },
                acertou ? 'Correto!' : 'Não foi dessa vez.',
                c.explicacao ? h('p', {}, c.explicacao) : null));
            btnVerificar.disabled = true;
            btnOutra.hidden = acertou;
            if (!jaContou) { jaContou = true; aoResponder(c.id, acertou); }
        }

        function reiniciar() {
            respondeu = false;
            selecionados = new Set();
            sequencia = [];
            feedback.replaceChildren();
            btnOutra.hidden = true;
            montar();
        }

        montar();
        const img = urlSegura(c.imagem);
        return h('div', { class: 'db-quiz' },
            h('span', { class: 'db-quiz-tipo' }, ROTULO[tipo] || tipo),
            img ? h('img', { class: 'db-quiz-img', src: img, alt: '' }) : null,
            h('p', { class: 'db-quiz-pergunta' }, c.pergunta),
            area,
            h('div', { class: 'db-quiz-acoes' }, btnVerificar, btnDica, btnOutra),
            dicaEl, feedback);
    }

    // ---------- página ----------
    const resultados = new Map();
    const totalQuiz = aula.conteudos.filter(c => c.tipo === 'quiz').length;
    const placar = h('p', { class: 'db-placar', hidden: totalQuiz === 0, 'aria-live': 'polite' });
    const atualizarPlacar = () => {
        const acertos = [...resultados.values()].filter(Boolean).length;
        placar.textContent = `Perguntas respondidas: ${resultados.size} de ${totalQuiz} · acertos de primeira: ${acertos}`;
    };
    atualizarPlacar();

    const blocos = aula.conteudos.map(c => {
        let corpo;
        if (c.tipo === 'texto') {
            corpo = markdown(c.texto);
        } else if (c.tipo === 'video') {
            const ok = c.embed_url && c.embed_url.startsWith('https://www.youtube-nocookie.com/embed/');
            corpo = ok
                ? h('iframe', { class: 'db-video', src: c.embed_url, title: c.titulo || 'Videoaula', loading: 'lazy',
                    allow: 'encrypted-media; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' })
                : h('p', { class: 'db-aviso db-erro' }, 'Vídeo indisponível.');
        } else if (c.tipo === 'imagem') {
            const src = urlSegura(c.url);
            corpo = src ? h('img', { class: 'db-imagem', src, alt: c.titulo || '' }) : h('p', { class: 'db-aviso db-erro' }, 'Imagem indisponível.');
        } else if (c.tipo === 'quiz') {
            corpo = criarQuiz(c, (id, acertou) => { resultados.set(id, acertou); atualizarPlacar(); });
        } else {
            return null;
        }
        // o título do quiz é só "Fase N": o próprio quiz já mostra a pergunta
        const mostrarTitulo = c.titulo && c.tipo !== 'quiz' && c.tipo !== 'imagem';
        return h('section', { class: 'db-bloco' }, mostrarTitulo ? h('h3', {}, c.titulo) : null, corpo);
    });

    const anterior = todas[i - 1];
    const proxima = todas[i + 1];
    const link = (a, texto) => `aula-db.html?curso=${encodeURIComponent(slug)}&aula=${a.id}`;

    substituir(pagina,
        h('h1', { class: 'db-aula-titulo' }, aula.titulo),
        h('p', { class: 'db-aula-sub' }, `Módulo ${aula.moduloNum} – ${aula.modulo.titulo} · +${aula.recompensa} XP`),
        aula.conteudos.length ? blocos : h('p', { class: 'db-aviso' }, 'Esta aula ainda não tem conteúdo.'),
        placar,
        h('nav', { class: 'db-nav', 'aria-label': 'Navegação entre aulas' },
            anterior ? h('a', { class: 'db-btn db-claro', href: link(anterior), style: 'text-decoration:none' }, '← Aula anterior') : h('span'),
            proxima
                ? h('a', { class: 'db-btn', href: link(proxima), style: 'text-decoration:none;color:#fff' }, 'Próxima aula →')
                : h('a', { class: 'db-btn', href: `curso-db.html?curso=${encodeURIComponent(slug)}`, style: 'text-decoration:none;color:#fff' }, 'Voltar à trilha')));
})();
