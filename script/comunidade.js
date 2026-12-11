/* =====================================================
   Fórum / Comunidade (pages/community.html)

   - Conectado ao banco via /api/forum:
     * "Geral": aberto para toda a comunidade.
     * Um fórum por curso: liberado quando o usuário conclui a 1ª atividade
       daquele curso (ou para o professor dono do curso).
   - Fluxo em duas etapas:
     1. Mostra primeiro a lista de tópicos do fórum escolhido (com opção de criar tópico).
     2. Ao clicar em um tópico, abre o tópico completo com suas respostas e caixa de resposta.
   ===================================================== */

(() => {
    'use strict';

    const CHAVE_CHAT = 'galea_comunidade_chat';
    const CHAVE_NOME = 'galea_nome_perfil';
    const CHAVE_FOTO = 'galea_foto_perfil';
    const FOTO_PADRAO = '../images/avatar-default.webp';
    const CHAT_GERAL = 'geral';
    const MAX_RESUMO = 170;
    const CORES_AVATAR = ['#7678ED', '#F18701', '#d6456f', '#2EC4B6', '#A98BFF', '#FF7A5C'];

    // ---------- elementos ----------
    const abas = document.getElementById('chats');
    const cabecalhoForum = document.getElementById('forum-cabecalho');
    const descricao = document.getElementById('chat-descricao');
    const btnNovoTopico = document.getElementById('btn-novo-topico');
    const formNovoTopico = document.getElementById('form-novo-topico');
    const btnFecharNovoTopico = document.getElementById('novo-topico-fechar');
    const btnCancelarNovoTopico = document.getElementById('novo-topico-cancelar');
    const inputTituloTopico = document.getElementById('topico-titulo-input');
    const inputTextoTopico = document.getElementById('topico-texto-input');
    const erroNovoTopico = document.getElementById('novo-topico-erro');
    const btnEnviarTopico = document.getElementById('novo-topico-enviar');

    const bannerAviso = document.getElementById('forum-aviso-banner');
    const bannerTexto = document.getElementById('forum-aviso-texto');
    const bannerLoginLink = document.getElementById('forum-login-link');

    const visaoTopicos = document.getElementById('visao-topicos');
    const listaTopicos = document.getElementById('lista-topicos');

    const visaoTopico = document.getElementById('visao-topico');
    const btnVoltarTopicos = document.getElementById('btn-voltar-topicos');
    const topicoDetalhe = document.getElementById('topico-detalhe');
    const respostasTitulo = document.getElementById('respostas-titulo');
    const listaRespostas = document.getElementById('lista-respostas');
    const topicoScroll = document.getElementById('topico-scroll');

    const formResposta = document.getElementById('form-resposta');
    const avatarCompositor = document.getElementById('compositor-avatar');
    const campoResposta = document.getElementById('texto');
    const btnEnviarResposta = document.getElementById('btn-enviar-resposta');
    const erroResposta = document.getElementById('resposta-erro');

    const aviso = document.getElementById('aviso');

    // ---------- estado ----------
    let foruns = [{ id: 0, slug: CHAT_GERAL, nome: 'Geral', titulo_forum: 'Fórum geral', geral: true, total_topicos: 0 }];
    let autenticado = false;
    let usuarioAtual = null;
    let forumSolicitado = lerForumPedido();
    let forumAtual = CHAT_GERAL;
    let topicos = [];
    let topicoAberto = null;     // { forum, topico, respostas }
    let confirmandoApagar = null; // { tipo: 'topico' | 'resposta', id: number }
    let novaRespostaId = null;

    function lerForumPedido() {
        const pedido = new URLSearchParams(location.search).get('chat');
        if (pedido && /^[a-z0-9_-]{1,40}$/.test(pedido)) {
            salvarForum(pedido);
            return pedido;
        }
        try { return localStorage.getItem(CHAVE_CHAT) || CHAT_GERAL; } catch (e) { return CHAT_GERAL; }
    }

    function salvarForum(slug) {
        try { localStorage.setItem(CHAVE_CHAT, slug); } catch (e) {}
    }

    // ---------- perfil local / home (para avatar do compositor) ----------
    let perfilDaHome = { nome: null, foto: null };

    function lerFotoLocal() {
        try {
            if (perfilDaHome.foto) return perfilDaHome.foto;
            const fotoSalva = localStorage.getItem(CHAVE_FOTO);
            if (fotoSalva && fotoSegura(fotoSalva)) return fotoSalva;
            const rawUser = localStorage.getItem('galea_usuario');
            if (rawUser) {
                const u = JSON.parse(rawUser);
                if (u?.foto_de_perfil && fotoSegura(u.foto_de_perfil)) return u.foto_de_perfil;
            }
        } catch (e) {}
        return FOTO_PADRAO;
    }

    function fotoSegura(src) {
        return typeof src === 'string' && (src.startsWith('data:image/') || src.startsWith('http') || src.startsWith('/'));
    }

    // ---------- helpers DOM (sem innerHTML) ----------
    function el(tag, classe, texto) {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto !== undefined) e.textContent = texto;
        return e;
    }

    function criarIcone(nome) {
        const i = el('span', 'material-symbols-outlined', nome);
        i.setAttribute('aria-hidden', 'true');
        return i;
    }

    function criarBotaoAcao(acao, rotulo, icone, extra, rotuloAcessivel) {
        const b = el('button', 'acao' + (extra ? ' ' + extra : ''));
        b.type = 'button';
        b.dataset.acao = acao;
        if (icone) b.appendChild(criarIcone(icone));
        b.appendChild(document.createTextNode(rotulo));
        if (rotuloAcessivel) b.setAttribute('aria-label', rotuloAcessivel);
        return b;
    }

    function corDoAutor(id, nome) {
        const base = Number(id) || [...String(nome || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
        return CORES_AVATAR[Math.abs(base) % CORES_AVATAR.length];
    }

    function criarAvatar(foto, nome, id, pequeno = false) {
        const cls = 'avatar' + (pequeno ? ' avatar-pq' : '');
        if (fotoSegura(foto)) {
            const img = el('img', cls);
            img.src = foto;
            img.alt = '';
            return img;
        }
        const inicial = (String(nome || 'G').trim().charAt(0) || 'G').toUpperCase();
        const bolinha = el('span', cls, inicial);
        bolinha.style.backgroundColor = corDoAutor(id, nome);
        bolinha.setAttribute('aria-hidden', 'true');
        return bolinha;
    }

    function resumir(texto) {
        const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
        return limpo.length > MAX_RESUMO ? limpo.slice(0, MAX_RESUMO) + '…' : limpo;
    }

    function formatarHora(ms) {
        const data = new Date(Number(ms) || Date.now());
        const hora = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        if (data.toDateString() === new Date().toDateString()) return 'hoje, ' + hora;
        const dia = data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        return dia + ' ' + hora;
    }

    function anunciar(texto) {
        aviso.textContent = '';
        aviso.textContent = texto;
    }

    function ehMeu(autorId) {
        return Boolean(usuarioAtual && autorId && Number(usuarioAtual.id) === Number(autorId));
    }

    function cabecalhoAutor(item) {
        const cab = el('div', 'mensagem-cabecalho');
        const nomeExibicao = item.autor_nome || item.autor_nickname || 'Estudante Galea';
        cab.appendChild(el('strong', 'mensagem-nick', nomeExibicao));
        if (item.autor_nickname && item.autor_nickname !== nomeExibicao) {
            cab.appendChild(el('span', 'autor-handle', '@' + item.autor_nickname));
        }
        if (ehMeu(item.autor_id)) {
            cab.appendChild(el('span', 'selo-voce', 'Você'));
        }
        const hora = el('time', 'mensagem-hora', formatarHora(item.quando));
        hora.dateTime = new Date(Number(item.quando) || Date.now()).toISOString();
        cab.appendChild(hora);
        return cab;
    }

    function mostrarBanner(texto, mostrarLinkLogin = false) {
        bannerTexto.textContent = texto;
        bannerLoginLink.hidden = !mostrarLinkLogin;
        bannerAviso.hidden = false;
    }

    function esconderBanner() {
        bannerAviso.hidden = true;
    }

    // ---------- API ----------
    async function requisicao(url, opcoes = {}) {
        const r = await fetch(url, { credentials: 'include', ...opcoes });
        const dados = await r.json().catch(() => ({}));
        if (!r.ok) {
            const err = new Error(dados.erro || `Erro ${r.status}`);
            err.status = r.status;
            throw err;
        }
        return dados;
    }

    async function carregarSessao() {
        try {
            const dados = await requisicao('/api/auth/me');
            usuarioAtual = dados.usuario || null;
            autenticado = Boolean(usuarioAtual);
        } catch (e) {
            usuarioAtual = null;
            autenticado = false;
        }
        avatarCompositor.src = lerFotoLocal();
    }

    async function carregarForuns() {
        try {
            const dados = await requisicao('/api/forum');
            autenticado = Boolean(dados.autenticado);
            if (Array.isArray(dados.foruns) && dados.foruns.length > 0) {
                foruns = dados.foruns;
            }
        } catch (e) {
            mostrarBanner('Não foi possível carregar os fóruns. Verifique se o servidor está rodando.');
        }

        const escolhido = foruns.find(f => f.slug === forumSolicitado);
        if (escolhido) {
            forumAtual = escolhido.slug;
            esconderBanner();
        } else {
            forumAtual = CHAT_GERAL;
            if (forumSolicitado && forumSolicitado !== CHAT_GERAL) {
                if (!autenticado) {
                    mostrarBanner('Entre na sua conta e conclua a primeira atividade do curso para acessar esse fórum.', true);
                } else {
                    const cat = window.GaleaCursos ? GaleaCursos.buscar(forumSolicitado) : null;
                    const nomeCurso = cat ? cat.nome : forumSolicitado;
                    mostrarBanner(`O fórum de ${nomeCurso} será liberado assim que você concluir a primeira atividade do curso.`);
                }
            } else if (!autenticado) {
                mostrarBanner('Entre na sua conta para criar tópicos, responder e desbloquear os fóruns dos cursos.', true);
            } else {
                esconderBanner();
            }
        }

        renderizarAbas();
        atualizarCabecalho();
    }

    // ---------- abas ----------
    function forumObjAtual() {
        return foruns.find(f => f.slug === forumAtual) || foruns[0];
    }

    function renderizarAbas() {
        abas.replaceChildren(...foruns.map(f => {
            const ativa = f.slug === forumAtual;
            const aba = el('button', 'aba');
            aba.type = 'button';
            aba.id = 'aba-' + f.slug;
            aba.dataset.chat = f.slug;
            aba.setAttribute('role', 'tab');
            aba.setAttribute('aria-selected', String(ativa));
            aba.tabIndex = ativa ? 0 : -1;
            if (f.geral) aba.appendChild(criarIcone('public'));
            aba.appendChild(document.createTextNode(f.nome));
            aba.appendChild(el('span', 'aba-contagem', String(f.total_topicos ?? 0)));
            return aba;
        }));
        visaoTopicos.setAttribute('aria-labelledby', 'aba-' + forumAtual);
    }

    function atualizarCabecalho() {
        const f = forumObjAtual();
        if (f.geral) {
            descricao.textContent = 'Fórum geral: espaço aberto para todos os alunos e professores da Galea.';
        } else {
            descricao.textContent = `Fórum de ${f.nome}: tire dúvidas, crie tópicos e discuta com quem está no curso.`;
        }
        btnNovoTopico.hidden = !autenticado || Boolean(topicoAberto);
    }

    // ---------- Visão 1: Tópicos ----------
    function mostrarVisaoTopicos() {
        topicoAberto = null;
        confirmandoApagar = null;
        visaoTopico.hidden = true;
        visaoTopicos.hidden = false;
        cabecalhoForum.hidden = false;
        btnNovoTopico.hidden = !autenticado;
    }

    async function carregarTopicos(slug) {
        listaTopicos.replaceChildren(el('li', 'mensagens-vazio', 'Carregando tópicos…'));
        try {
            const dados = await requisicao(`/api/forum/${encodeURIComponent(slug)}/topicos`);
            topicos = Array.isArray(dados.topicos) ? dados.topicos : [];
            const f = forumObjAtual();
            if (f) {
                f.total_topicos = topicos.length;
                renderizarAbas();
            }
            renderizarTopicos();
        } catch (e) {
            topicos = [];
            listaTopicos.replaceChildren(el('li', 'mensagens-vazio', e.message || 'Erro ao carregar tópicos.'));
        }
    }

    function criarCardTopico(t) {
        const li = el('li', 'topico-card');
        const btn = el('button', 'topico-card-botao');
        btn.type = 'button';
        btn.dataset.topicoId = String(t.id);

        const topo = el('div', 'topico-card-topo');
        topo.appendChild(criarAvatar(t.autor_foto, t.autor_nome || t.autor_nickname, t.autor_id, true));
        topo.appendChild(cabecalhoAutor(t));
        btn.appendChild(topo);

        btn.appendChild(el('h3', 'topico-card-titulo', t.titulo));
        btn.appendChild(el('p', 'topico-card-resumo', resumir(t.texto)));

        const rodape = el('div', 'topico-card-rodape');
        const qtd = Number(t.total_respostas ?? 0);
        const cont = el('span', 'topico-respostas-cont');
        cont.appendChild(criarIcone('forum'));
        cont.appendChild(document.createTextNode(qtd === 1 ? '1 resposta' : `${qtd} respostas`));
        rodape.appendChild(cont);
        rodape.appendChild(el('span', 'topico-abrir-dica', 'Abrir tópico →'));
        btn.appendChild(rodape);

        btn.addEventListener('click', () => abrirTopico(t.id));
        li.appendChild(btn);
        return li;
    }

    function renderizarTopicos() {
        listaTopicos.replaceChildren();
        if (topicos.length === 0) {
            const f = forumObjAtual();
            const msg = f.geral
                ? 'Ainda não há tópicos no Fórum geral. Seja o primeiro a iniciar uma discussão!'
                : `Ainda não há tópicos no fórum de ${f.nome}. Clique em "Novo tópico" para começar!`;
            listaTopicos.appendChild(el('li', 'mensagens-vazio', msg));
            return;
        }
        topicos.forEach(t => listaTopicos.appendChild(criarCardTopico(t)));
    }

    // ---------- Criar novo tópico ----------
    function abrirFormNovoTopico() {
        if (!autenticado) {
            mostrarBanner('Entre na sua conta para criar um tópico.', true);
            return;
        }
        erroNovoTopico.hidden = true;
        erroNovoTopico.textContent = '';
        formNovoTopico.hidden = false;
        inputTituloTopico.focus();
    }

    function fecharFormNovoTopico(devolverFoco = false) {
        formNovoTopico.hidden = true;
        erroNovoTopico.hidden = true;
        erroNovoTopico.textContent = '';
        if (devolverFoco && !btnNovoTopico.hidden) btnNovoTopico.focus();
    }

    btnNovoTopico.addEventListener('click', () => {
        if (formNovoTopico.hidden) abrirFormNovoTopico();
        else fecharFormNovoTopico(true);
    });
    btnFecharNovoTopico.addEventListener('click', () => fecharFormNovoTopico(true));
    btnCancelarNovoTopico.addEventListener('click', () => fecharFormNovoTopico(true));

    formNovoTopico.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            e.preventDefault();
            fecharFormNovoTopico(true);
        }
    });

    formNovoTopico.addEventListener('submit', async e => {
        e.preventDefault();
        erroNovoTopico.hidden = true;

        const titulo = inputTituloTopico.value.trim();
        const texto = inputTextoTopico.value.trim();
        if (!titulo) {
            erroNovoTopico.textContent = 'Informe um título para o tópico.';
            erroNovoTopico.hidden = false;
            inputTituloTopico.focus();
            return;
        }
        if (!texto) {
            erroNovoTopico.textContent = 'Escreva a mensagem do tópico.';
            erroNovoTopico.hidden = false;
            inputTextoTopico.focus();
            return;
        }

        btnEnviarTopico.disabled = true;
        try {
            const dados = await requisicao(`/api/forum/${encodeURIComponent(forumAtual)}/topicos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ titulo, texto }),
            });
            inputTituloTopico.value = '';
            inputTextoTopico.value = '';
            fecharFormNovoTopico(false);
            anunciar('Tópico criado.');
            await carregarTopicos(forumAtual);
            if (dados.topico?.id) await abrirTopico(dados.topico.id);
        } catch (err) {
            erroNovoTopico.textContent = err.message || 'Não foi possível criar o tópico.';
            erroNovoTopico.hidden = false;
        } finally {
            btnEnviarTopico.disabled = false;
        }
    });

    // ---------- Visão 2: Tópico clicado + Respostas ----------
    async function abrirTopico(topicoId) {
        fecharFormNovoTopico(false);
        confirmandoApagar = null;
        erroResposta.hidden = true;

        visaoTopicos.hidden = true;
        cabecalhoForum.hidden = true;
        visaoTopico.hidden = false;
        topicoDetalhe.replaceChildren(el('p', 'mensagens-vazio', 'Carregando tópico…'));
        listaRespostas.replaceChildren();
        respostasTitulo.textContent = 'Respostas';

        try {
            const dados = await requisicao(`/api/forum/topicos/${encodeURIComponent(topicoId)}`);
            topicoAberto = dados;
            renderizarTopicoAberto();
            anunciar('Tópico aberto: ' + dados.topico.titulo);
        } catch (err) {
            topicoDetalhe.replaceChildren(el('p', 'mensagens-vazio', err.message || 'Não foi possível abrir o tópico.'));
            formResposta.hidden = true;
        }
    }

    function criarBlocoAcoesExclusao(tipo, id, podeApagar) {
        if (!podeApagar) return null;
        const acoes = el('div', 'mensagem-acoes');
        const confirmando = confirmandoApagar && confirmandoApagar.tipo === tipo && confirmandoApagar.id === id;
        if (confirmando) {
            acoes.appendChild(el('span', 'confirmacao-texto', tipo === 'topico' ? 'Apagar este tópico?' : 'Apagar esta resposta?'));
            const sim = criarBotaoAcao('apagar-sim', 'Sim, apagar', null, 'confirmar');
            sim.dataset.tipo = tipo;
            sim.dataset.id = String(id);
            const nao = criarBotaoAcao('apagar-nao', 'Cancelar');
            acoes.append(sim, nao);
        } else {
            const btn = criarBotaoAcao('apagar', 'Apagar', 'delete', 'perigo', tipo === 'topico' ? 'Apagar tópico' : 'Apagar resposta');
            btn.dataset.tipo = tipo;
            btn.dataset.id = String(id);
            acoes.appendChild(btn);
        }
        return acoes;
    }

    function renderizarTopicoAberto() {
        if (!topicoAberto) return;
        const { topico, respostas } = topicoAberto;

        const avatar = criarAvatar(topico.autor_foto, topico.autor_nome || topico.autor_nickname, topico.autor_id);
        const corpo = el('div', 'mensagem-corpo');
        corpo.appendChild(cabecalhoAutor(topico));
        corpo.appendChild(el('h2', 'topico-detalhe-titulo', topico.titulo));
        corpo.appendChild(el('p', 'mensagem-texto', topico.texto));

        const acoesTopico = criarBlocoAcoesExclusao('topico', topico.id, topico.pode_apagar);
        if (acoesTopico) corpo.appendChild(acoesTopico);

        topicoDetalhe.className = 'mensagem topico-principal' + (ehMeu(topico.autor_id) ? ' minha' : '');
        topicoDetalhe.replaceChildren(avatar, corpo);

        const qtd = respostas.length;
        respostasTitulo.textContent = qtd === 1 ? '1 resposta' : `${qtd} respostas`;

        listaRespostas.replaceChildren();
        if (qtd === 0) {
            listaRespostas.appendChild(el('li', 'mensagens-vazio', 'Ainda não há respostas neste tópico. Seja o primeiro a responder!'));
        } else {
            respostas.forEach(r => {
                const li = el('li', 'mensagem' + (ehMeu(r.autor_id) ? ' minha' : '') + (r.id === novaRespostaId ? ' nova' : ''));
                li.appendChild(criarAvatar(r.autor_foto, r.autor_nome || r.autor_nickname, r.autor_id));
                const rCorpo = el('div', 'mensagem-corpo');
                rCorpo.appendChild(cabecalhoAutor(r));
                rCorpo.appendChild(el('p', 'mensagem-texto', r.texto));
                const rAcoes = criarBlocoAcoesExclusao('resposta', r.id, r.pode_apagar);
                if (rAcoes) rCorpo.appendChild(rAcoes);
                li.appendChild(rCorpo);
                listaRespostas.appendChild(li);
            });
        }
        novaRespostaId = null;

        formResposta.hidden = !autenticado;
        if (autenticado) avatarCompositor.src = lerFotoLocal();
    }

    btnVoltarTopicos.addEventListener('click', async () => {
        mostrarVisaoTopicos();
        atualizarCabecalho();
        await carregarTopicos(forumAtual);
    });

    // ---------- Apagar tópico ou resposta ----------
    async function tratarCliqueExclusao(evento) {
        const botao = evento.target.closest('[data-acao]');
        if (!botao) return;
        const acao = botao.dataset.acao;

        if (acao === 'apagar') {
            confirmandoApagar = { tipo: botao.dataset.tipo, id: Number(botao.dataset.id) };
            renderizarTopicoAberto();
            return;
        }
        if (acao === 'apagar-nao') {
            confirmandoApagar = null;
            renderizarTopicoAberto();
            return;
        }
        if (acao === 'apagar-sim') {
            const tipo = botao.dataset.tipo;
            const id = Number(botao.dataset.id);
            try {
                if (tipo === 'topico') {
                    await requisicao(`/api/forum/topicos/${id}`, { method: 'DELETE' });
                    anunciar('Tópico apagado.');
                    mostrarVisaoTopicos();
                    atualizarCabecalho();
                    await carregarTopicos(forumAtual);
                } else {
                    await requisicao(`/api/forum/respostas/${id}`, { method: 'DELETE' });
                    topicoAberto.respostas = topicoAberto.respostas.filter(r => r.id !== id);
                    confirmandoApagar = null;
                    renderizarTopicoAberto();
                    anunciar('Resposta apagada.');
                }
            } catch (err) {
                anunciar(err.message || 'Não foi possível apagar.');
            }
        }
    }

    topicoDetalhe.addEventListener('click', tratarCliqueExclusao);
    listaRespostas.addEventListener('click', tratarCliqueExclusao);

    // ---------- Enviar resposta ----------
    function ajustarAlturaResposta() {
        campoResposta.style.height = 'auto';
        campoResposta.style.height = Math.min(campoResposta.scrollHeight, 120) + 'px';
    }
    campoResposta.addEventListener('input', ajustarAlturaResposta);

    campoResposta.addEventListener('keydown', evento => {
        if (evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing) {
            evento.preventDefault();
            formResposta.requestSubmit();
        }
    });

    formResposta.addEventListener('submit', async evento => {
        evento.preventDefault();
        if (!topicoAberto) return;
        erroResposta.hidden = true;

        const texto = campoResposta.value.trim();
        if (!texto) return;

        btnEnviarResposta.disabled = true;
        try {
            const dados = await requisicao(`/api/forum/topicos/${topicoAberto.topico.id}/respostas`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ texto }),
            });
            if (dados.resposta) {
                novaRespostaId = dados.resposta.id;
                topicoAberto.respostas.push(dados.resposta);
            }
            campoResposta.value = '';
            ajustarAlturaResposta();
            renderizarTopicoAberto();
            topicoScroll.scrollTop = topicoScroll.scrollHeight;
            campoResposta.focus();
            anunciar('Resposta enviada.');
        } catch (err) {
            erroResposta.textContent = err.message || 'Não foi possível enviar a resposta.';
            erroResposta.hidden = false;
        } finally {
            btnEnviarResposta.disabled = false;
        }
    });

    // ---------- Troca de abas de fórum ----------
    async function abrirForum(slug, { focarAba = false } = {}) {
        if (slug === forumAtual && !topicoAberto) return;
        forumSolicitado = slug;
        forumAtual = slug;
        salvarForum(slug);
        fecharFormNovoTopico(false);
        mostrarVisaoTopicos();
        renderizarAbas();
        atualizarCabecalho();
        esconderBanner();
        if (!autenticado) {
            mostrarBanner('Entre na sua conta para criar tópicos, responder e desbloquear os fóruns dos cursos.', true);
        }
        if (focarAba) abas.querySelector('[aria-selected="true"]')?.focus();
        anunciar('Fórum ' + (forumObjAtual()?.nome || slug) + ' aberto.');
        await carregarTopicos(forumAtual);
    }

    abas.addEventListener('click', evento => {
        const aba = evento.target.closest('[data-chat]');
        if (aba) abrirForum(aba.dataset.chat);
    });

    abas.addEventListener('keydown', evento => {
        const todas = [...abas.querySelectorAll('[role="tab"]')];
        const posicao = todas.findIndex(a => a.dataset.chat === forumAtual);
        let nova = -1;
        if (evento.key === 'ArrowRight') nova = (posicao + 1) % todas.length;
        else if (evento.key === 'ArrowLeft') nova = (posicao - 1 + todas.length) % todas.length;
        else if (evento.key === 'Home') nova = 0;
        else if (evento.key === 'End') nova = todas.length - 1;
        if (nova < 0) return;
        evento.preventDefault();
        abrirForum(todas[nova].dataset.chat, { focarAba: true });
    });

    // ---------- Integração com home.html (avatar atualizado no perfil) ----------
    if (window.parent !== window) {
        window.addEventListener('message', evento => {
            if (evento.source !== window.parent) return;
            const dados = evento.data;
            if (!dados || dados.tipo !== 'perfil') return;
            if (typeof dados.nome === 'string' && dados.nome.trim()) perfilDaHome.nome = dados.nome.trim();
            if (fotoSegura(dados.foto)) perfilDaHome.foto = dados.foto;
            else if (dados.foto === null) perfilDaHome.foto = null;
            avatarCompositor.src = lerFotoLocal();
        });
        window.parent.postMessage({ tipo: 'pedir-perfil' }, '*');
    }

    // ---------- Início ----------
    async function iniciar() {
        await carregarSessao();
        await carregarForuns();
        mostrarVisaoTopicos();
        await carregarTopicos(forumAtual);

        const topicoParam = Number(new URLSearchParams(location.search).get('topico'));
        if (Number.isInteger(topicoParam) && topicoParam > 0) {
            await abrirTopico(topicoParam);
        }
    }

    iniciar();
})();
