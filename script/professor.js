/* =====================================================
   Painel do professor (professor.html)
   Fala com /api/professor/* e /api/auth/*. Nada aqui usa innerHTML:
   o que vem do banco entra sempre como texto.
   ===================================================== */
(() => {
    const $ = (s, r = document) => r.querySelector(s);
    const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'hidden']);

    function h(tag, props, ...filhos) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(props || {})) {
            if (v == null) continue;
            if (PROPS.has(k)) e[k] = v;
            else if (v === false) continue;
            else if (k === 'class') e.className = v;
            else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else if (v === true) e.setAttribute(k, '');
            else e.setAttribute(k, v);
        }
        for (const f of filhos.flat()) {
            if (f == null || f === false) continue;
            e.append(f.nodeType ? f : document.createTextNode(String(f)));
        }
        return e;
    }

    // dentro do iframe da home, a barra de cima e o "Sair" ficam por conta da home
    if (window.top !== window.self) document.body.classList.add('pn-embutido');

    // ---------- estado ----------
    let usuario = null;
    let cursos = [];
    let cursoId = null;   // curso aberto no editor
    let curso = null;     // árvore completa do curso aberto

    // ---------- util ----------
    let temporizador = null;
    function aviso(texto, erro = false) {
        const el = $('#aviso');
        el.textContent = texto;
        el.className = 'pn-aviso' + (erro ? ' pn-erro' : '');
        el.hidden = false;
        clearTimeout(temporizador);
        temporizador = setTimeout(() => { el.hidden = true; }, 3500);
    }

    async function api(metodo, url, corpo) {
        const opcoes = { method: metodo, credentials: 'same-origin', headers: {} };
        if (corpo !== undefined) {
            opcoes.headers['Content-Type'] = 'application/json';
            opcoes.body = JSON.stringify(corpo);
        }
        const r = await fetch(url, opcoes);
        const dados = await r.json().catch(() => null);
        if (r.status === 401) { mostrarLogin('Sua sessão expirou. Entre de novo.'); throw new Error('Sessão expirada.'); }
        if (r.status === 404 && !dados) {
            throw new Error(`O servidor não conhece ${url}. Confira se o server.js tem app.use('/api/professor', professorRoutes) e reinicie o servidor.`);
        }
        if (!r.ok) throw new Error((dados && dados.erro) || `Erro ${r.status}`);
        return dados;
    }

    // executa uma ação, mostra o resultado e recarrega o curso
    async function acao(fn, mensagem) {
        const y = window.scrollY;
        try {
            await fn();
            if (mensagem) aviso(mensagem);
            await recarregarCurso();
            window.scrollTo(0, y);
        } catch (e) {
            if (e.message !== 'Sessão expirada.') aviso(e.message, true);
        }
    }

    function idYoutube(texto) {
        try {
            const u = new URL(String(texto).trim());
            const host = u.hostname.replace(/^(www\.|m\.)/, '');
            let id = null;
            if (host === 'youtu.be') id = u.pathname.split('/')[1];
            else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
                id = u.pathname === '/watch' ? u.searchParams.get('v') : (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/) || [])[1];
            }
            return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
        } catch { return null; }
    }

    const imagemSegura = (u) => /^(https:\/\/|\/uploads\/|images\/)/.test(String(u || '')) && !String(u).includes('..');

    async function enviarImagem(arquivo) {
        if (!cursoId) throw new Error('Crie o curso antes de enviar imagens.');
        const r = await fetch(`/api/professor/upload/imagem?curso=${cursoId}`, {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': arquivo.type }, body: arquivo,
        });
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error((d && d.erro) || 'Não foi possível enviar a imagem.');
        return d.url;
    }

    // ---------- login ----------
    function mostrarLogin(mensagem) {
        $('#app').hidden = true;
        $('#tela-login').hidden = false;
        $('#login-erro').textContent = mensagem || '';
    }

    $('#form-login').addEventListener('submit', async (e) => {
        e.preventDefault();
        $('#login-erro').textContent = '';
        try {
            const r = await fetch('/api/auth/login', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: $('#login-email').value, senha: $('#login-senha').value }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) { $('#login-erro').textContent = d.erro || 'Não foi possível entrar.'; return; }
            if (!d.usuario.papeis.professor) {
                await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
                $('#login-erro').textContent = 'Esta conta não é de professor.';
                return;
            }
            usuario = d.usuario;
            $('#login-senha').value = '';
            await entrar();
        } catch {
            $('#login-erro').textContent = 'Servidor fora do ar? Abra por http://localhost:3000/professor.html';
        }
    });

    $('#btn-sair').addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        usuario = null; cursoId = null; curso = null;
        mostrarLogin();
    });

    async function entrar() {
        $('#tela-login').hidden = true;
        $('#app').hidden = false;
        $('#usuario-nome').textContent = `${usuario.nome} ${usuario.sobrenome}`;
        $('#editor').replaceChildren(h('p', { class: 'pn-muted' }, 'Escolha um curso ou crie um novo.'));
        await carregarLista();
    }

    // ---------- lista de cursos ----------
    async function carregarLista() {
        try {
            cursos = await api('GET', '/api/professor/cursos');
        } catch (e) {
            if (e.message === 'Sessão expirada.') return;
            aviso(e.message, true);
            $('#editor').replaceChildren(h('p', { class: 'pn-erro', role: 'alert' }, e.message));
            return;
        }
        renderLista();
    }

    function renderLista() {
        $('#lista-cursos').replaceChildren(...cursos.map(c =>
            h('li', {},
                h('button', { type: 'button', class: 'pn-item-curso' + (c.id === cursoId ? ' pn-ativo' : ''), onclick: () => abrirCurso(c.id) },
                    c.nome,
                    h('small', {}, `${c.modulos} módulo(s) · ${c.aulas} aula(s) · ${c.ativo ? 'Publicado' : 'Rascunho'}`)))));
    }

    $('#btn-novo-curso').addEventListener('click', () => {
        cursoId = null; curso = null;
        renderLista();
        $('#editor').replaceChildren(cartaoDados(null));
    });

    async function abrirCurso(id) {
        cursoId = id;
        await recarregarCurso();
    }

    async function recarregarCurso() {
        if (!cursoId) return;
        curso = await api('GET', `/api/professor/cursos/${cursoId}`);
        await carregarLista();
        renderEditor();
    }

    // ---------- editor do curso ----------
    function renderEditor() {
        $('#editor').replaceChildren(cartaoDados(curso), cartaoEstrutura());
    }

    function cartaoDados(c) {
        const novo = !c;
        const nome = h('input', { id: 'c-nome', type: 'text', maxlength: '150', value: c?.nome || '' });
        const nivel = h('select', { id: 'c-nivel' },
            h('option', { value: '' }, 'Não informado'),
            ...[['iniciante', 'Iniciante'], ['intermediario', 'Intermediário'], ['avancado', 'Avançado']].map(([v, t]) =>
                h('option', { value: v, selected: c?.nivel === v }, t)));
        const tempo = h('input', { id: 'c-tempo', type: 'number', min: '0', max: '6000', value: c?.tempo_estimado_min ?? '' });
        const desc = h('textarea', { id: 'c-desc', maxlength: '5000', value: c?.descricao || '' });
        const capa = h('input', { id: 'c-capa', type: 'text', placeholder: 'Link https ou envie um arquivo', value: c?.capa_url || '' });
        const previa = h('img', { class: 'pn-previa', alt: 'Prévia da capa', hidden: true });
        const atualizarPrevia = () => {
            const ok = imagemSegura(capa.value);
            previa.hidden = !ok;
            if (ok) previa.src = capa.value;
        };
        capa.addEventListener('input', atualizarPrevia);
        atualizarPrevia();
        const arquivo = h('input', {
            type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', 'aria-label': 'Enviar imagem de capa', disabled: novo,
            onchange: async () => {
                const f = arquivo.files[0];
                if (!f) return;
                try { capa.value = await enviarImagem(f); atualizarPrevia(); aviso('Imagem enviada. Clique em Salvar dados.'); }
                catch (e) { aviso(e.message, true); }
            },
        });
        const publicado = h('input', { id: 'c-pub', type: 'checkbox', checked: !!c?.ativo });

        const coletar = () => ({
            nome: nome.value, nivel: nivel.value, descricao: desc.value,
            tempo_estimado_min: tempo.value === '' ? null : Number(tempo.value), capa_url: capa.value,
        });

        const salvar = h('button', { type: 'button', class: 'pn-btn', onclick: async () => {
            if (novo) {
                try {
                    const r = await api('POST', '/api/professor/cursos', coletar());
                    aviso('Curso criado como rascunho. Agora adicione módulos e aulas.');
                    cursoId = r.id;
                    await recarregarCurso();
                } catch (e) { if (e.message !== 'Sessão expirada.') aviso(e.message, true); }
            } else {
                await acao(() => api('PUT', `/api/professor/cursos/${cursoId}`, { ...coletar(), ativo: publicado.checked }), 'Dados salvos.');
            }
        } }, novo ? 'Criar curso' : 'Salvar dados');

        const botoes = [salvar];
        if (!novo) {
            botoes.push(h('a', { class: 'pn-btn pn-claro', href: `curso-db.html?curso=${encodeURIComponent(c.slug)}`, target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, 'Ver como aluno'));
            botoes.push(h('button', { type: 'button', class: 'pn-btn pn-perigo', onclick: async () => {
                if (!confirm(`Excluir o curso "${c.nome}" com todos os módulos, aulas e quizzes? Isso não pode ser desfeito.`)) return;
                try {
                    await api('DELETE', `/api/professor/cursos/${cursoId}`);
                    aviso('Curso excluído.');
                    cursoId = null; curso = null;
                    $('#editor').replaceChildren(h('p', { class: 'pn-muted' }, 'Escolha um curso ou crie um novo.'));
                    await carregarLista();
                } catch (e) { if (e.message !== 'Sessão expirada.') aviso(e.message, true); }
            } }, 'Excluir curso'));
        }

        return h('section', { class: 'pn-cartao' },
            h('h2', {}, novo ? 'Novo curso' : 'Dados do curso ',
                novo ? null : h('span', { class: 'pn-etiqueta ' + (c.ativo ? 'pn-pub' : 'pn-rascunho') }, c.ativo ? 'Publicado' : 'Rascunho')),
            h('label', { for: 'c-nome' }, 'Nome do curso'), nome,
            h('div', { class: 'pn-grade2' },
                h('div', {}, h('label', { for: 'c-nivel' }, 'Nível'), nivel),
                h('div', {}, h('label', { for: 'c-tempo' }, 'Tempo estimado (minutos)'), tempo)),
            h('label', { for: 'c-desc' }, 'Descrição'), desc,
            h('label', { for: 'c-capa' }, 'Imagem de capa'),
            capa, h('div', { class: 'pn-linha', style: 'margin-top:6px' }, arquivo),
            novo ? h('p', { class: 'pn-dica' }, 'Para enviar um arquivo de imagem, crie o curso primeiro.') : null,
            previa,
            novo ? null : h('div', { class: 'pn-linha', style: 'margin-top:12px' }, publicado,
                h('label', { for: 'c-pub', style: 'margin:0' }, 'Publicado (visível para os alunos)')),
            h('div', { class: 'pn-acoes' }, botoes),
            novo ? null : h('p', { class: 'pn-dica' }, 'Rascunhos só aparecem aqui. O botão "Ver como aluno" só funciona depois de publicar.'));
    }

    // ---------- módulos, aulas e conteúdos ----------
    const SETAS = (aoMover) => [
        h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', 'aria-label': 'Mover para cima', title: 'Subir', onclick: () => aoMover('cima') }, '↑'),
        h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', 'aria-label': 'Mover para baixo', title: 'Descer', onclick: () => aoMover('baixo') }, '↓'),
    ];

    function cartaoEstrutura() {
        const novoTitulo = h('input', { type: 'text', maxlength: '150', placeholder: 'Título do novo módulo', 'aria-label': 'Título do novo módulo' });
        const adicionar = () => {
            if (!novoTitulo.value.trim()) { aviso('Dê um título ao módulo.', true); return; }
            acao(() => api('POST', `/api/professor/cursos/${cursoId}/modulos`, { titulo: novoTitulo.value }), 'Módulo criado.');
        };
        novoTitulo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } });

        return h('section', { class: 'pn-cartao' },
            h('h2', {}, 'Módulos e aulas'),
            curso.modulos.length ? curso.modulos.map(moduloEl) : h('p', { class: 'pn-muted' }, 'Nenhum módulo ainda. Crie o primeiro abaixo.'),
            h('div', { class: 'pn-linha', style: 'margin-top:12px' }, novoTitulo,
                h('button', { type: 'button', class: 'pn-btn', onclick: adicionar }, '+ Novo módulo')));
    }

    function moduloEl(m, indice) {
        const titulo = h('input', { type: 'text', maxlength: '150', value: m.titulo, 'aria-label': `Título do módulo ${indice + 1}` });
        const novaAula = h('input', { type: 'text', maxlength: '150', placeholder: 'Título da nova aula', 'aria-label': 'Título da nova aula' });
        const novoXp = h('input', { type: 'number', class: 'pn-xp', min: '0', max: '10000', value: '50', 'aria-label': 'XP da nova pn-aula', style: 'width:84px;flex:none' });
        const adicionarAula = () => {
            if (!novaAula.value.trim()) { aviso('Dê um título à aula.', true); return; }
            acao(() => api('POST', `/api/professor/modulos/${m.id}/aulas`, { titulo: novaAula.value, recompensa: Number(novoXp.value) }), 'Aula criada.');
        };
        return h('div', { class: 'pn-modulo' },
            h('div', { class: 'pn-modulo-topo' },
                h('span', { class: 'pn-etiqueta' }, `Módulo ${indice + 1}`),
                titulo,
                h('button', { type: 'button', class: 'pn-btn pn-pequeno', onclick: () => acao(() => api('PUT', `/api/professor/modulos/${m.id}`, { titulo: titulo.value }), 'Módulo salvo.') }, 'Salvar'),
                SETAS((d) => acao(() => api('POST', `/api/professor/modulos/${m.id}/mover`, { direcao: d }))),
                h('button', { type: 'button', class: 'pn-btn pn-perigo pn-pequeno', onclick: () => {
                    if (confirm(`Excluir o módulo "${m.titulo}" e todas as suas aulas?`)) acao(() => api('DELETE', `/api/professor/modulos/${m.id}`), 'Módulo excluído.');
                } }, 'Excluir')),
            h('div', { class: 'pn-modulo-corpo' },
                m.aulas.length ? m.aulas.map((a, i) => aulaEl(a, i)) : h('p', { class: 'pn-muted' }, 'Sem aulas ainda.'),
                h('div', { class: 'pn-linha', style: 'margin-top:8px' }, novaAula, novoXp, h('span', { class: 'pn-muted' }, 'XP'),
                    h('button', { type: 'button', class: 'pn-btn pn-claro', onclick: adicionarAula }, '+ Aula'))));
    }

    function aulaEl(a, indice) {
        const titulo = h('input', { type: 'text', maxlength: '150', value: a.titulo, 'aria-label': `Título da aula ${indice + 1}` });
        const xp = h('input', { type: 'number', class: 'pn-xp', min: '0', max: '10000', value: String(a.recompensa), 'aria-label': 'XP da pn-aula', style: 'width:84px;flex:none' });
        return h('div', { class: 'pn-aula' },
            h('div', { class: 'pn-aula-topo' },
                h('span', { class: 'pn-etiqueta' }, `Aula ${indice + 1}`), titulo, xp, h('span', { class: 'pn-muted' }, 'XP'),
                h('button', { type: 'button', class: 'pn-btn pn-pequeno', onclick: () => acao(() => api('PUT', `/api/professor/aulas/${a.id}`, { titulo: titulo.value, recompensa: Number(xp.value) }), 'Aula salva.') }, 'Salvar'),
                SETAS((d) => acao(() => api('POST', `/api/professor/aulas/${a.id}/mover`, { direcao: d }))),
                h('button', { type: 'button', class: 'pn-btn pn-perigo pn-pequeno', onclick: () => {
                    if (confirm(`Excluir a aula "${a.titulo}" e todo o conteúdo dela?`)) acao(() => api('DELETE', `/api/professor/aulas/${a.id}`), 'Aula excluída.');
                } }, 'Excluir')),
            h('ul', { class: 'pn-conteudos' }, a.conteudos.map(c => conteudoEl(c, a))),
            h('div', { class: 'pn-novo' }, h('span', { class: 'pn-muted' }, 'Adicionar:'),
                ...['texto', 'video', 'imagem', 'quiz'].map(t =>
                    h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', onclick: () => abrirConteudo({ aulaId: a.id, tipo: t }) }, '+ ' + NOME_TIPO[t]))));
    }

    const NOME_TIPO = { texto: 'Texto', video: 'Vídeo', imagem: 'Imagem', quiz: 'Quiz' };
    const NOME_QUIZ = { unica: 'Escolha uma', multipla: 'Várias corretas', lacunas: 'Lacunas', 'caca-bug': 'Caça-bug', ordene: 'Ordene' };

    function conteudoEl(c, aula) {
        const resumo = c.tipo === 'texto' ? c.texto : c.tipo === 'quiz' ? c.pergunta : c.url;
        return h('li', { class: 'pn-conteudo' },
            h('span', { class: 'pn-etiqueta' }, c.tipo === 'quiz' ? `Quiz · ${NOME_QUIZ[c.tipo_quiz] || c.tipo_quiz}` : NOME_TIPO[c.tipo] || c.tipo),
            h('span', { class: 'pn-resumo', title: resumo || '' }, (c.titulo ? c.titulo + ' — ' : '') + String(resumo || '').slice(0, 80)),
            h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', onclick: () => abrirConteudo({ aulaId: aula.id, tipo: c.tipo, conteudo: c }) }, 'Editar'),
            SETAS((d) => acao(() => api('POST', `/api/professor/conteudos/${c.id}/mover`, { direcao: d }))),
            h('button', { type: 'button', class: 'pn-btn pn-perigo pn-pequeno', onclick: () => {
                if (confirm('Excluir este conteúdo?')) acao(() => api('DELETE', `/api/professor/conteudos/${c.id}`), 'Conteúdo excluído.');
            } }, 'Excluir'));
    }

    // ---------- janela de edição do conteúdo ----------
    const dlg = $('#dlg');
    $('#dlg-cancelar').addEventListener('click', () => dlg.close());

    function abrirConteudo({ aulaId, tipo, conteudo }) {
        const editando = !!conteudo;
        $('#dlg-titulo').textContent = `${editando ? 'Editar' : 'Novo'} ${NOME_TIPO[tipo].toLowerCase()}`;
        $('#dlg-erro').textContent = '';
        const corpo = $('#dlg-corpo');

        const titulo = h('input', { type: 'text', id: 'k-titulo', maxlength: '150', value: conteudo?.titulo || '' });
        const rotuloTitulo = tipo === 'imagem' ? 'Descrição da imagem (para leitores de tela)' : 'Título (opcional)';
        const campos = [h('label', { for: 'k-titulo' }, rotuloTitulo), titulo];
        let coletar;

        if (tipo === 'texto') {
            const texto = h('textarea', { id: 'k-texto', style: 'min-height:240px', value: conteudo?.texto || '' });
            campos.push(h('label', { for: 'k-texto' }, 'Texto'), texto,
                h('p', { class: 'pn-dica' }, 'Dá para usar: ### título, **negrito**, *itálico*, `código`, listas com "- " ou "1. " e citações com "> ".'));
            coletar = () => ({ titulo: titulo.value, texto: texto.value });
        }

        if (tipo === 'video') {
            const url = h('input', { type: 'text', id: 'k-url', placeholder: 'https://www.youtube.com/watch?v=…', value: conteudo?.url || '' });
            const previa = h('iframe', { class: 'pn-previa', title: 'Prévia do vídeo', hidden: true, allow: 'encrypted-media; picture-in-picture' });
            const atualizar = () => {
                const id = idYoutube(url.value);
                previa.hidden = !id;
                if (id) previa.src = `https://www.youtube-nocookie.com/embed/${id}`;
            };
            url.addEventListener('input', atualizar);
            atualizar();
            campos.push(h('label', { for: 'k-url' }, 'Link do vídeo no YouTube'), url, previa,
                h('p', { class: 'pn-dica' }, 'Aceita links watch, youtu.be, embed e shorts. Vídeos "não listados" funcionam.'));
            coletar = () => ({ titulo: titulo.value, url: url.value });
        }

        if (tipo === 'imagem') {
            const url = h('input', { type: 'text', id: 'k-url', placeholder: 'Link https ou envie um arquivo', value: conteudo?.url || '' });
            const previa = h('img', { class: 'pn-previa', alt: 'Prévia', hidden: true });
            const atualizar = () => { const ok = imagemSegura(url.value); previa.hidden = !ok; if (ok) previa.src = url.value; };
            url.addEventListener('input', atualizar);
            atualizar();
            const arquivo = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', 'aria-label': 'Enviar arquivo de imagem',
                onchange: async () => {
                    const f = arquivo.files[0];
                    if (!f) return;
                    try { url.value = await enviarImagem(f); atualizar(); }
                    catch (e) { $('#dlg-erro').textContent = e.message; }
                } });
            campos.push(h('label', { for: 'k-url' }, 'Imagem'), url, h('div', { class: 'pn-linha', style: 'margin-top:6px' }, arquivo), previa,
                h('p', { class: 'pn-dica' }, 'PNG, JPG, GIF ou WEBP de até 5 MB.'));
            coletar = () => ({ titulo: titulo.value, url: url.value });
        }

        if (tipo === 'quiz') coletar = montarEditorQuiz(campos, titulo, conteudo);

        corpo.replaceChildren(...campos);
        $('#dlg-form').onsubmit = async (e) => {
            e.preventDefault();
            $('#dlg-erro').textContent = '';
            const botao = $('#dlg-salvar');
            botao.disabled = true;
            try {
                const dados = coletar();
                if (editando) await api('PUT', `/api/professor/conteudos/${conteudo.id}`, dados);
                else await api('POST', `/api/professor/aulas/${aulaId}/conteudos`, { tipo, ...dados });
                dlg.close();
                aviso('Conteúdo salvo.');
                await recarregarCurso();
            } catch (err) {
                $('#dlg-erro').textContent = err.message;
            } finally {
                botao.disabled = false;
            }
        };
        dlg.showModal();
    }

    const AJUDA_QUIZ = {
        unica: 'O aluno escolhe uma alternativa. Marque a única correta.',
        multipla: 'O aluno marca várias. Marque TODAS as corretas; ele precisa acertar exatamente essas.',
        lacunas: 'Escreva a frase com {lacuna} no ponto da resposta. As alternativas são as opções; marque a correta.',
        'caca-bug': 'Cada alternativa é uma linha (de código ou de uma afirmação). Marque a linha que contém o erro.',
        ordene: 'Escreva os itens NA ORDEM CORRETA. O aluno os verá embaralhados e terá de reordenar.',
    };

    // monta o formulário do quiz dentro de "campos" e devolve a função que coleta os dados
    function montarEditorQuiz(campos, titulo, conteudo) {
        const q = {
            tipo: conteudo?.tipo_quiz || 'unica',
            imagem: conteudo?.imagem || '',
            alts: conteudo
                ? [...conteudo.alternativas].sort((a, b) => a.posicao - b.posicao).map(a => ({ texto: a.texto, correto: !!a.correto }))
                : [{ texto: '', correto: false }, { texto: '', correto: false }, { texto: '', correto: false }, { texto: '', correto: false }],
        };

        const tipo = h('select', { id: 'q-tipo' },
            ...Object.entries(NOME_QUIZ).map(([v, t]) => h('option', { value: v, selected: v === q.tipo }, t)));
        const ajuda = h('p', { class: 'pn-dica' });
        const pergunta = h('textarea', { id: 'q-pergunta', maxlength: '2000', value: conteudo?.pergunta || '' });
        const template = h('input', { type: 'text', id: 'q-template', placeholder: 'Ex.: A capital do Brasil é {lacuna}', value: conteudo?.template || '' });
        const blocoTemplate = h('div', {}, h('label', { for: 'q-template' }, 'Frase com a lacuna'), template);
        const lista = h('div', { 'aria-label': 'Alternativas' });
        const dica = h('input', { type: 'text', id: 'q-dica', value: conteudo?.dica || '' });
        const explicacao = h('textarea', { id: 'q-explicacao', style: 'min-height:70px', value: conteudo?.explicacao || '' });

        function desenhar() {
            ajuda.textContent = AJUDA_QUIZ[q.tipo];
            blocoTemplate.hidden = q.tipo !== 'lacunas';
            const ordene = q.tipo === 'ordene';
            const unica = q.tipo === 'unica' || q.tipo === 'lacunas' || q.tipo === 'caca-bug';

            lista.replaceChildren(...q.alts.map((a, i) => {
                const texto = h('input', { type: 'text', maxlength: '500', value: a.texto, 'aria-label': `Alternativa ${i + 1}`,
                    oninput: () => { a.texto = texto.value; } });
                const partes = [];
                if (ordene) {
                    partes.push(h('span', { class: 'pn-num' }, `${i + 1}º`));
                } else {
                    partes.push(h('input', {
                        type: unica ? 'radio' : 'checkbox', name: 'q-correta', checked: a.correto,
                        'aria-label': `Alternativa ${i + 1} é correta`, title: 'Marque se for correta',
                        onchange: (e) => {
                            if (unica) q.alts.forEach((x, k) => { x.correto = k === i; });
                            else a.correto = e.target.checked;
                        },
                    }));
                }
                partes.push(texto);
                if (ordene) {
                    partes.push(h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', 'aria-label': 'Subir item', onclick: () => { if (i > 0) { [q.alts[i - 1], q.alts[i]] = [q.alts[i], q.alts[i - 1]]; desenhar(); } } }, '↑'));
                    partes.push(h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', 'aria-label': 'Descer item', onclick: () => { if (i < q.alts.length - 1) { [q.alts[i + 1], q.alts[i]] = [q.alts[i], q.alts[i + 1]]; desenhar(); } } }, '↓'));
                }
                partes.push(h('button', { type: 'button', class: 'pn-btn pn-perigo pn-pequeno', 'aria-label': `Remover alternativa ${i + 1}`, disabled: q.alts.length <= 2,
                    onclick: () => { q.alts.splice(i, 1); desenhar(); } }, '✕'));
                return h('div', { class: 'pn-alt' }, partes);
            }));
        }

        tipo.addEventListener('change', () => {
            q.tipo = tipo.value;
            if (q.tipo === 'unica' || q.tipo === 'lacunas' || q.tipo === 'caca-bug') {
                let achou = false;
                q.alts.forEach(a => { if (a.correto && !achou) achou = true; else a.correto = false; });
            }
            desenhar();
        });
        desenhar();

        campos.push(
            h('label', { for: 'q-tipo' }, 'Tipo de quiz'), tipo, ajuda,
            h('label', { for: 'q-pergunta' }, 'Pergunta ou enunciado'), pergunta,
            blocoTemplate,
            h('label', {}, 'Alternativas'), lista,
            h('button', { type: 'button', class: 'pn-btn pn-claro pn-pequeno', onclick: () => { if (q.alts.length < 12) { q.alts.push({ texto: '', correto: false }); desenhar(); } } }, '+ Alternativa'),
            h('label', { for: 'q-dica' }, 'Dica (opcional)'), dica,
            h('label', { for: 'q-explicacao' }, 'Explicação mostrada depois de responder (opcional)'), explicacao);

        return () => ({
            titulo: titulo.value, tipo_quiz: q.tipo, pergunta: pergunta.value, template: template.value,
            dica: dica.value, explicacao: explicacao.value, imagem: q.imagem,
            alternativas: q.alts.map(a => ({ texto: a.texto, correto: a.correto })),
        });
    }

    // ---------- início ----------
    (async () => {
        try {
            const r = await fetch('/api/auth/eu', { credentials: 'same-origin' });
            if (r.ok) {
                usuario = (await r.json()).usuario;
                if (usuario.papeis.professor) { await entrar(); return; }
                mostrarLogin('Você está logado, mas esta conta não é de professor. Entre com outra conta.');
                return;
            }
        } catch { /* servidor fora do ar: cai no login */ }
        mostrarLogin();
    })();
})();
