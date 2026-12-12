/* =====================================================
   Fórum / Comunidade (pages/community.html)

   - Conectado ao banco via /api/forum:
     * "Geral": aberto para toda a comunidade.
     * Um fórum por curso: liberado quando o usuário conclui a 1ª atividade
       daquele curso (ou para o professor dono do curso).
   - Fluxo em duas etapas:
     1. Mostra primeiro a lista de tópicos do fórum escolhido (com opção de criar tópico).
     2. Ao clicar em um tópico, abre o tópico completo com suas respostas e caixa de resposta.
   - Editores amplos com barra de botões Markdown, pré-visualização e upload de fotos (até 5 MB).
   ===================================================== */

(() => {
    'use strict';

    const CHAVE_CHAT = 'galea_comunidade_chat';
    const CHAVE_FOTO = 'galea_foto_perfil';
    const FOTO_PADRAO = '../images/avatar-default.webp';
    const CHAT_GERAL = 'geral';
    const MAX_RESUMO = 170;
    const LIMITE_TOPICOS = 10;
    const MAX_FOTO_BYTES = 5 * 1024 * 1024;
    const MAX_ANEXOS = 4;
    const TIPOS_FOTO = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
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
    const barraTopico = document.getElementById('md-barra-topico');
    const inputTextoTopico = document.getElementById('topico-texto-input');
    const previaTopico = document.getElementById('md-previa-topico');
    const anexosPreviaTopico = document.getElementById('anexos-previa-topico');
    const erroNovoTopico = document.getElementById('novo-topico-erro');
    const btnEnviarTopico = document.getElementById('novo-topico-enviar');

    const bannerAviso = document.getElementById('forum-aviso-banner');
    const bannerTexto = document.getElementById('forum-aviso-texto');
    const bannerLoginLink = document.getElementById('forum-login-link');

    const visaoTopicos = document.getElementById('visao-topicos');
    const topicosScroll = document.getElementById('topicos-scroll');
    const listaTopicos = document.getElementById('lista-topicos');
    const topicosRodape = document.getElementById('topicos-rodape');

    const visaoTopico = document.getElementById('visao-topico');
    const btnVoltarTopicos = document.getElementById('btn-voltar-topicos');
    const topicoDetalhe = document.getElementById('topico-detalhe');
    const respostasTitulo = document.getElementById('respostas-titulo');
    const listaRespostas = document.getElementById('lista-respostas');
    const topicoScroll = document.getElementById('topico-scroll');

    const formResposta = document.getElementById('form-resposta');
    const barraResposta = document.getElementById('md-barra-resposta');
    const avatarCompositor = document.getElementById('compositor-avatar');
    const campoResposta = document.getElementById('texto');
    const previaResposta = document.getElementById('md-previa-resposta');
    const anexosPreviaResposta = document.getElementById('anexos-previa-resposta');
    const btnEnviarResposta = document.getElementById('btn-enviar-resposta');
    const erroResposta = document.getElementById('resposta-erro');

    const dialogoFoto = document.getElementById('forum-foto-dialogo');
    const dialogoFotoImg = document.getElementById('forum-foto-ampliada-img');
    const dialogoFotoLegenda = document.getElementById('forum-foto-ampliada-legenda');
    const dialogoFotoFechar = document.getElementById('forum-foto-fechar');

    const aviso = document.getElementById('aviso');

    // ---------- estado ----------
    let foruns = [{ id: 0, slug: CHAT_GERAL, nome: 'Geral', titulo_forum: 'Fórum geral', geral: true, total_topicos: 0 }];
    let autenticado = false;
    let usuarioAtual = null;
    let forumSolicitado = lerForumPedido();
    let forumAtual = CHAT_GERAL;
    let topicos = [];
    let totalTopicosForum = 0;
    let offsetTopicos = 0;
    let temMaisTopicos = false;
    let carregandoTopicos = false;
    let topicoAberto = null;      // { forum, topico, respostas }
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

    // ---------- perfil local / home (avatar do compositor) ----------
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

    function resumirTexto(texto) {
        const limpo = String(texto || '')
            .replace(/```[\s\S]*?```/g, ' [código] ')
            .replace(/[*_`>#~]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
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

    // ---------- Renderizador seguro de Markdown (DOM puro, sem innerHTML) ----------
    function renderizarInline(texto) {
        const tokenRe = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|~~[^~]+~~|`[^`]+`|https?:\/\/[^\s<]+)/g;
        const nos = [];
        let ultimo = 0;
        let m;
        while ((m = tokenRe.exec(String(texto))) !== null) {
            if (m.index > ultimo) nos.push(document.createTextNode(texto.slice(ultimo, m.index)));
            const p = m[0];
            if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
                nos.push(el('strong', '', p.slice(2, -2)));
            } else if (p.startsWith('~~') && p.endsWith('~~') && p.length > 4) {
                nos.push(el('s', '', p.slice(2, -2)));
            } else if (p.startsWith('`') && p.endsWith('`') && p.length > 2) {
                nos.push(el('code', '', p.slice(1, -1)));
            } else if (p.startsWith('*') && p.endsWith('*') && p.length > 2) {
                nos.push(el('em', '', p.slice(1, -1)));
            } else if (/^https?:\/\//.test(p)) {
                const a = el('a', '', p);
                a.href = p;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                nos.push(a);
            } else {
                nos.push(document.createTextNode(p));
            }
            ultimo = tokenRe.lastIndex;
        }
        if (ultimo < texto.length) nos.push(document.createTextNode(texto.slice(ultimo)));
        return nos;
    }

    function renderizarMarkdown(texto) {
        const raiz = el('div', 'md-conteudo');
        const linhas = String(texto || '').replace(/\r\n/g, '\n').split('\n');

        let lista = null;
        let tipoLista = null;
        let blocoCodigo = null;
        let paragrafoLinhas = [];

        const fecharParagrafo = () => {
            if (!paragrafoLinhas.length) return;
            const p = el('p');
            paragrafoLinhas.forEach((linha, idx) => {
                if (idx > 0) p.appendChild(document.createElement('br'));
                renderizarInline(linha).forEach(n => p.appendChild(n));
            });
            raiz.appendChild(p);
            paragrafoLinhas = [];
        };

        const fecharLista = () => {
            lista = null;
            tipoLista = null;
        };

        const abrirLista = (tipo) => {
            fecharParagrafo();
            if (tipoLista !== tipo) {
                lista = el(tipo);
                tipoLista = tipo;
                raiz.appendChild(lista);
            }
        };

        for (const linha of linhas) {
            if (/^```/.test(linha.trim())) {
                fecharParagrafo();
                fecharLista();
                if (blocoCodigo !== null) {
                    const pre = el('pre');
                    pre.appendChild(el('code', '', blocoCodigo.join('\n')));
                    raiz.appendChild(pre);
                    blocoCodigo = null;
                } else {
                    blocoCodigo = [];
                }
                continue;
            }
            if (blocoCodigo !== null) {
                blocoCodigo.push(linha);
                continue;
            }

            if (!linha.trim()) {
                fecharParagrafo();
                fecharLista();
                continue;
            }

            let m;
            if ((m = linha.match(/^(#{1,4})\s+(.+)$/))) {
                fecharParagrafo();
                fecharLista();
                const nivel = Math.min(m[1].length + 2, 5);
                const h = el('h' + nivel);
                renderizarInline(m[2].trim()).forEach(n => h.appendChild(n));
                raiz.appendChild(h);
            } else if ((m = linha.match(/^>\s?(.*)$/))) {
                fecharParagrafo();
                fecharLista();
                const bq = el('blockquote');
                renderizarInline(m[1]).forEach(n => bq.appendChild(n));
                raiz.appendChild(bq);
            } else if ((m = linha.match(/^\s*[-•*]\s+(.+)$/))) {
                abrirLista('ul');
                const li = el('li');
                renderizarInline(m[1]).forEach(n => li.appendChild(n));
                lista.appendChild(li);
            } else if ((m = linha.match(/^\s*\d+\.\s+(.+)$/))) {
                abrirLista('ol');
                const li = el('li');
                renderizarInline(m[1]).forEach(n => li.appendChild(n));
                lista.appendChild(li);
            } else {
                fecharLista();
                paragrafoLinhas.push(linha);
            }
        }

        if (blocoCodigo !== null) {
            const pre = el('pre');
            pre.appendChild(el('code', '', blocoCodigo.join('\n')));
            raiz.appendChild(pre);
        }
        fecharParagrafo();
        return raiz;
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

    async function enviarArquivoImagem(arquivo) {
        if (!arquivo) throw new Error('Selecione uma imagem.');
        if (arquivo.type && !TIPOS_FOTO.has(arquivo.type)) {
            throw new Error('Formato não suportado. Use PNG, JPG, GIF ou WEBP.');
        }
        if (arquivo.size > MAX_FOTO_BYTES) {
            throw new Error(`"${arquivo.name}" ultrapassa o limite de 5 MB.`);
        }
        const resp = await fetch('/api/forum/upload/imagem', {
            method: 'POST',
            credentials: 'include',
            headers: {
                'Content-Type': arquivo.type || 'application/octet-stream',
                'X-Nome-Arquivo': encodeURIComponent(arquivo.name || 'imagem.png'),
            },
            body: arquivo,
        });
        const dados = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(dados.erro || 'Não foi possível enviar a foto.');
        return dados;
    }

    // ---------- Editor Markdown + Upload de Fotos reutilizável ----------
    function aplicarEnvolvimento(textarea, marcador, padrao) {
        const inicio = textarea.selectionStart ?? 0;
        const fim = textarea.selectionEnd ?? 0;
        const val = textarea.value;
        const selecionado = val.slice(inicio, fim);
        const mLen = marcador.length;

        // Alterna (remove) o marcador se já estiver imediatamente ao redor da seleção
        if (
            inicio >= mLen
            && val.slice(inicio - mLen, inicio) === marcador
            && val.slice(fim, fim + mLen) === marcador
        ) {
            textarea.value = val.slice(0, inicio - mLen) + selecionado + val.slice(fim + mLen);
            textarea.focus();
            textarea.setSelectionRange(inicio - mLen, fim - mLen);
        } else {
            const miolo = selecionado || padrao;
            textarea.value = val.slice(0, inicio) + marcador + miolo + marcador + val.slice(fim);
            textarea.focus();
            textarea.setSelectionRange(inicio + mLen, inicio + mLen + miolo.length);
        }
        textarea.dispatchEvent(new Event('input'));
    }

    function aplicarPrefixoLinha(textarea, prefixo, numerada = false) {
        const val = textarea.value;
        const inicio = textarea.selectionStart ?? 0;
        const fim = textarea.selectionEnd ?? 0;

        const inicioLinha = val.lastIndexOf('\n', Math.max(0, inicio - 1)) + 1;
        let fimLinha = val.indexOf('\n', fim);
        if (fimLinha === -1) fimLinha = val.length;

        const bloco = val.slice(inicioLinha, fimLinha);
        const linhas = bloco.split('\n');
        const padraoPrefixo = numerada ? /^\d+\.\s+/ : new RegExp('^' + prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const todasTem = linhas.every(l => padraoPrefixo.test(l));

        const novas = linhas.map((l, idx) => {
            if (todasTem) return l.replace(padraoPrefixo, '');
            if (numerada) return `${idx + 1}. ${l}`;
            return prefixo + l;
        });

        const substituido = novas.join('\n');
        textarea.value = val.slice(0, inicioLinha) + substituido + val.slice(fimLinha);
        textarea.focus();
        textarea.setSelectionRange(inicioLinha, inicioLinha + substituido.length);
        textarea.dispatchEvent(new Event('input'));
    }

    function aplicarCodigo(textarea) {
        const inicio = textarea.selectionStart ?? 0;
        const fim = textarea.selectionEnd ?? 0;
        const selecionado = textarea.value.slice(inicio, fim);
        if (selecionado.includes('\n')) {
            const antes = (inicio > 0 && textarea.value[inicio - 1] !== '\n') ? '\n' : '';
            const depois = (fim < textarea.value.length && textarea.value[fim] !== '\n') ? '\n' : '';
            const bloco = `${antes}\`\`\`\n${selecionado}\n\`\`\`${depois}`;
            textarea.value = textarea.value.slice(0, inicio) + bloco + textarea.value.slice(fim);
            textarea.focus();
            textarea.setSelectionRange(inicio + antes.length + 4, inicio + antes.length + 4 + selecionado.length);
            textarea.dispatchEvent(new Event('input'));
        } else {
            aplicarEnvolvimento(textarea, '`', 'código');
        }
    }

    function criarEditorMarkdown({ barra, textarea, previaEl, anexosEl, erroEl }) {
        let anexos = [];
        let emPrevia = false;
        let enviandoFoto = false;

        const inputArquivo = document.createElement('input');
        inputArquivo.type = 'file';
        inputArquivo.accept = 'image/png,image/jpeg,image/gif,image/webp';
        inputArquivo.multiple = true;
        inputArquivo.hidden = true;
        barra.parentElement.appendChild(inputArquivo);

        const mostrarErro = (msg) => {
            if (!erroEl) return;
            erroEl.textContent = msg;
            erroEl.hidden = !msg;
        };

        const atualizarPrevia = () => {
            if (!emPrevia) return;
            previaEl.replaceChildren();
            if (textarea.value.trim()) {
                previaEl.appendChild(renderizarMarkdown(textarea.value));
            } else {
                previaEl.appendChild(el('p', 'md-previa-vazia', 'Nada escrito ainda para pré-visualizar.'));
            }
        };

        const renderizarAnexosPendentes = () => {
            anexosEl.replaceChildren();
            anexosEl.hidden = anexos.length === 0;
            anexos.forEach((a, idx) => {
                const chip = el('div', 'anexo-chip');
                const img = el('img', 'anexo-chip-img');
                img.src = a.url_arquivo;
                img.alt = a.nome_arquivo;
                const nome = el('span', 'anexo-chip-nome', a.nome_arquivo);
                const btnRem = el('button', 'anexo-chip-remover');
                btnRem.type = 'button';
                btnRem.setAttribute('aria-label', `Remover foto ${a.nome_arquivo}`);
                btnRem.appendChild(criarIcone('close'));
                btnRem.addEventListener('click', async () => {
                    const [removido] = anexos.splice(idx, 1);
                    renderizarAnexosPendentes();
                    if (removido?.url_arquivo) {
                        fetch('/api/forum/upload/imagem', {
                            method: 'DELETE',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: removido.url_arquivo }),
                        }).catch(() => {});
                    }
                });
                chip.append(img, nome, btnRem);
                anexosEl.appendChild(chip);
            });
        };

        const enviarListaArquivos = async (files) => {
            const lista = [...(files || [])].filter(Boolean);
            if (!lista.length || enviandoFoto) return;
            if (!autenticado) {
                mostrarErro('Entre na sua conta para enviar fotos.');
                return;
            }
            if (anexos.length >= MAX_ANEXOS) {
                mostrarErro(`Limite de ${MAX_ANEXOS} fotos por publicação atingido.`);
                return;
            }

            mostrarErro('');
            enviandoFoto = true;
            btnFoto.disabled = true;
            try {
                for (const file of lista) {
                    if (anexos.length >= MAX_ANEXOS) {
                        mostrarErro(`Limite máximo de ${MAX_ANEXOS} fotos por publicação.`);
                        break;
                    }
                    const salvo = await enviarArquivoImagem(file);
                    anexos.push({
                        url_arquivo: salvo.url_arquivo,
                        nome_arquivo: salvo.nome_arquivo,
                        formato: salvo.formato,
                    });
                    renderizarAnexosPendentes();
                }
                anunciar('Foto anexada.');
            } catch (err) {
                mostrarErro(err.message || 'Erro ao enviar foto.');
            } finally {
                enviandoFoto = false;
                btnFoto.disabled = false;
                inputArquivo.value = '';
            }
        };

        const criarBotaoMd = ({ icone, label, title, onClick, classeExtra = '' }) => {
            const b = el('button', 'md-btn' + (classeExtra ? ' ' + classeExtra : ''));
            b.type = 'button';
            b.title = title;
            b.setAttribute('aria-label', title);
            b.appendChild(criarIcone(icone));
            if (label) b.appendChild(document.createTextNode(label));
            b.addEventListener('click', onClick);
            return b;
        };

        const btnPrevia = criarBotaoMd({
            icone: 'visibility',
            label: 'Prévia',
            title: 'Alternar pré-visualização do Markdown',
            onClick: () => {
                emPrevia = !emPrevia;
                btnPrevia.setAttribute('aria-pressed', String(emPrevia));
                previaEl.hidden = !emPrevia;
                textarea.hidden = emPrevia;
                atualizarPrevia();
            },
        });
        btnPrevia.setAttribute('aria-pressed', 'false');

        const btnFoto = criarBotaoMd({
            icone: 'add_photo_alternate',
            label: 'Foto (5MB)',
            title: 'Anexar foto (PNG, JPG, GIF ou WEBP até 5 MB)',
            classeExtra: 'md-btn-foto',
            onClick: () => inputArquivo.click(),
        });

        const botoes = [
            criarBotaoMd({ icone: 'format_bold', title: 'Negrito (**texto**)', onClick: () => aplicarEnvolvimento(textarea, '**', 'negrito') }),
            criarBotaoMd({ icone: 'format_italic', title: 'Itálico (*texto*)', onClick: () => aplicarEnvolvimento(textarea, '*', 'itálico') }),
            criarBotaoMd({ icone: 'title', title: 'Título (### Título)', onClick: () => aplicarPrefixoLinha(textarea, '### ') }),
            criarBotaoMd({ icone: 'format_list_bulleted', title: 'Lista (- item)', onClick: () => aplicarPrefixoLinha(textarea, '- ') }),
            criarBotaoMd({ icone: 'format_list_numbered', title: 'Lista numerada (1. item)', onClick: () => aplicarPrefixoLinha(textarea, '1. ', true) }),
            criarBotaoMd({ icone: 'format_quote', title: 'Citação (> texto)', onClick: () => aplicarPrefixoLinha(textarea, '> ') }),
            criarBotaoMd({ icone: 'code', title: 'Código (`código` ou bloco)', onClick: () => aplicarCodigo(textarea) }),
            el('span', 'md-separador'),
            btnFoto,
            btnPrevia,
        ];
        barra.replaceChildren(...botoes);

        inputArquivo.addEventListener('change', () => enviarListaArquivos(inputArquivo.files));
        textarea.addEventListener('paste', (e) => {
            const itens = [...(e.clipboardData?.items || [])];
            const imagens = itens.filter(i => i.kind === 'file' && TIPOS_FOTO.has(i.type)).map(i => i.getAsFile());
            if (imagens.length) {
                e.preventDefault();
                enviarListaArquivos(imagens);
            }
        });
        textarea.addEventListener('input', atualizarPrevia);

        return {
            obterAnexos: () => [...anexos],
            limpar(removerDoServidor = false) {
                if (removerDoServidor && anexos.length) {
                    anexos.forEach(a => {
                        fetch('/api/forum/upload/imagem', {
                            method: 'DELETE',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: a.url_arquivo }),
                        }).catch(() => {});
                    });
                }
                anexos = [];
                renderizarAnexosPendentes();
                emPrevia = false;
                btnPrevia.setAttribute('aria-pressed', 'false');
                previaEl.hidden = true;
                textarea.hidden = false;
                mostrarErro('');
            },
        };
    }

    const editorTopico = criarEditorMarkdown({
        barra: barraTopico,
        textarea: inputTextoTopico,
        previaEl: previaTopico,
        anexosEl: anexosPreviaTopico,
        erroEl: erroNovoTopico,
    });

    const editorResposta = criarEditorMarkdown({
        barra: barraResposta,
        textarea: campoResposta,
        previaEl: previaResposta,
        anexosEl: anexosPreviaResposta,
        erroEl: erroResposta,
    });

    // ---------- Lightbox de foto ----------
    function abrirFotoAmpliada(anexo) {
        dialogoFotoImg.src = anexo.url_arquivo;
        dialogoFotoImg.alt = anexo.nome_arquivo || 'Foto anexada';
        dialogoFotoLegenda.textContent = anexo.nome_arquivo || '';
        if (window.parent !== window) window.parent.postMessage({ tipo: 'foto-canto', escondida: true }, '*');
        dialogoFoto.showModal();
    }

    dialogoFotoFechar.addEventListener('click', () => dialogoFoto.close());
    dialogoFoto.addEventListener('click', (e) => {
        if (e.target === dialogoFoto) dialogoFoto.close();
    });
    dialogoFoto.addEventListener('close', () => {
        if (window.parent !== window) window.parent.postMessage({ tipo: 'foto-canto', escondida: false }, '*');
    });

    function renderizarAnexosPublicados(anexos) {
        if (!Array.isArray(anexos) || !anexos.length) return null;
        const grade = el('div', 'anexos-grade');
        anexos.forEach(a => {
            if (!fotoSegura(a.url_arquivo)) return;
            const btn = el('button', 'anexo-thumb');
            btn.type = 'button';
            btn.setAttribute('aria-label', `Ampliar imagem ${a.nome_arquivo || 'anexada'}`);
            const img = el('img');
            img.src = a.url_arquivo;
            img.alt = a.nome_arquivo || 'Foto anexada';
            img.loading = 'lazy';
            btn.appendChild(img);
            btn.addEventListener('click', () => abrirFotoAmpliada(a));
            grade.appendChild(btn);
        });
        return grade.childElementCount ? grade : null;
    }

    // ---------- Sessão e Fóruns ----------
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

    // ---------- Visão 1: Lista de Tópicos (com carregamento ao rolar) ----------
    function mostrarVisaoTopicos() {
        topicoAberto = null;
        confirmandoApagar = null;
        visaoTopico.hidden = true;
        formNovoTopico.hidden = true;
        visaoTopicos.hidden = false;
        cabecalhoForum.hidden = false;
        btnNovoTopico.hidden = !autenticado;
    }

    function atualizarRodapeTopicos(erroMsg = '') {
        topicosRodape.replaceChildren();
        if (erroMsg) {
            topicosRodape.appendChild(document.createTextNode(erroMsg + ' '));
            const btnTentar = el('button', 'acao', 'Tentar novamente');
            btnTentar.type = 'button';
            btnTentar.addEventListener('click', () => carregarMaisTopicos());
            topicosRodape.appendChild(btnTentar);
            topicosRodape.hidden = false;
            return;
        }
        if (carregandoTopicos && topicos.length > 0) {
            topicosRodape.textContent = 'Carregando mais tópicos…';
            topicosRodape.hidden = false;
            return;
        }
        if (temMaisTopicos) {
            topicosRodape.textContent = 'Role para baixo para carregar mais tópicos…';
            topicosRodape.hidden = false;
            return;
        }
        if (topicos.length > LIMITE_TOPICOS) {
            topicosRodape.textContent = `Todos os ${topicos.length} tópicos foram carregados.`;
            topicosRodape.hidden = false;
            return;
        }
        topicosRodape.hidden = true;
    }

    async function carregarTopicos(slug, { reiniciar = true } = {}) {
        if (carregandoTopicos && !reiniciar) return;
        const slugRequisitado = slug;

        if (reiniciar) {
            topicos = [];
            offsetTopicos = 0;
            temMaisTopicos = false;
            totalTopicosForum = 0;
            topicosScroll.scrollTop = 0;
            listaTopicos.replaceChildren(el('li', 'mensagens-vazio', 'Carregando tópicos…'));
            atualizarRodapeTopicos();
        }

        carregandoTopicos = true;
        if (!reiniciar) atualizarRodapeTopicos();

        try {
            const url = `/api/forum/${encodeURIComponent(slug)}/topicos?limit=${LIMITE_TOPICOS}&offset=${offsetTopicos}`;
            const dados = await requisicao(url);
            if (slugRequisitado !== forumAtual) return;

            const novos = Array.isArray(dados.topicos) ? dados.topicos : [];
            if (reiniciar) {
                topicos = novos;
                listaTopicos.replaceChildren();
                if (topicos.length === 0) {
                    renderizarEstadoVazioTopicos();
                } else {
                    topicos.forEach(t => listaTopicos.appendChild(criarCardTopico(t)));
                }
            } else {
                const vistos = new Set(topicos.map(t => t.id));
                const filtrados = novos.filter(t => !vistos.has(t.id));
                topicos.push(...filtrados);
                filtrados.forEach(t => listaTopicos.appendChild(criarCardTopico(t)));
            }

            offsetTopicos += novos.length;
            temMaisTopicos = Boolean(dados.tem_mais);
            totalTopicosForum = Number(dados.total ?? topicos.length);

            const f = forumObjAtual();
            if (f) {
                f.total_topicos = totalTopicosForum;
                renderizarAbas();
            }

            carregandoTopicos = false;
            atualizarRodapeTopicos();
            verificarSePrecisaMaisTopicos();
        } catch (e) {
            if (slugRequisitado !== forumAtual) return;
            carregandoTopicos = false;
            if (reiniciar) {
                topicos = [];
                listaTopicos.replaceChildren(el('li', 'mensagens-vazio', e.message || 'Erro ao carregar tópicos.'));
                topicosRodape.hidden = true;
            } else {
                atualizarRodapeTopicos(e.message || 'Não foi possível carregar mais tópicos.');
            }
        }
    }

    function carregarMaisTopicos() {
        if (!temMaisTopicos || carregandoTopicos || visaoTopicos.hidden) return;
        carregarTopicos(forumAtual, { reiniciar: false });
    }

    function verificarSePrecisaMaisTopicos() {
        if (!temMaisTopicos || carregandoTopicos || visaoTopicos.hidden) return;
        const pertoDoFim = topicosScroll.scrollTop + topicosScroll.clientHeight >= topicosScroll.scrollHeight - 160;
        if (pertoDoFim) carregarMaisTopicos();
    }

    topicosScroll.addEventListener('scroll', verificarSePrecisaMaisTopicos);
    if ('IntersectionObserver' in window) {
        const observadorTopicos = new IntersectionObserver((entradas) => {
            if (entradas.some(e => e.isIntersecting)) carregarMaisTopicos();
        }, { root: topicosScroll, rootMargin: '160px' });
        observadorTopicos.observe(topicosRodape);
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
        if (t.texto) {
            btn.appendChild(el('p', 'topico-card-resumo', resumirTexto(t.texto)));
        }

        const rodape = el('div', 'topico-card-rodape');
        const esq = el('span', 'topico-meta-esq');
        const qtd = Number(t.total_respostas ?? 0);
        const cont = el('span', 'topico-respostas-cont');
        cont.appendChild(criarIcone('forum'));
        cont.appendChild(document.createTextNode(qtd === 1 ? '1 resposta' : `${qtd} respostas`));
        esq.appendChild(cont);

        const qtdFotos = Number(t.total_anexos ?? t.anexos?.length ?? 0);
        if (qtdFotos > 0) {
            const contFotos = el('span', 'topico-respostas-cont');
            contFotos.appendChild(criarIcone('image'));
            contFotos.appendChild(document.createTextNode(qtdFotos === 1 ? '1 foto' : `${qtdFotos} fotos`));
            esq.appendChild(contFotos);
        }

        rodape.appendChild(esq);
        rodape.appendChild(el('span', 'topico-abrir-dica', 'Abrir tópico →'));
        btn.appendChild(rodape);

        btn.addEventListener('click', () => abrirTopico(t.id));
        li.appendChild(btn);
        return li;
    }

    function renderizarEstadoVazioTopicos() {
        listaTopicos.replaceChildren();
        const f = forumObjAtual();
        const msg = f.geral
            ? 'Ainda não há tópicos no Fórum geral. Seja o primeiro a iniciar uma discussão!'
            : `Ainda não há tópicos no fórum de ${f.nome}. Clique em "Novo tópico" para começar!`;
        listaTopicos.appendChild(el('li', 'mensagens-vazio', msg));
    }

    // ---------- Criar novo tópico (tela cheia do painel) ----------
    function abrirFormNovoTopico() {
        if (!autenticado) {
            mostrarBanner('Entre na sua conta para criar um tópico.', true);
            return;
        }
        erroNovoTopico.hidden = true;
        erroNovoTopico.textContent = '';
        visaoTopicos.hidden = true;
        visaoTopico.hidden = true;
        cabecalhoForum.hidden = true;
        formNovoTopico.hidden = false;
        inputTituloTopico.focus();
    }

    function fecharFormNovoTopico(devolverFoco = false, limparPendentes = false, restaurarLista = true) {
        formNovoTopico.hidden = true;
        if (limparPendentes) editorTopico.limpar(true);
        else {
            erroNovoTopico.hidden = true;
            erroNovoTopico.textContent = '';
        }
        if (restaurarLista && !topicoAberto) {
            mostrarVisaoTopicos();
        }
        if (devolverFoco && !btnNovoTopico.hidden) btnNovoTopico.focus();
    }

    btnNovoTopico.addEventListener('click', () => {
        if (formNovoTopico.hidden) abrirFormNovoTopico();
        else fecharFormNovoTopico(true, true);
    });
    btnFecharNovoTopico.addEventListener('click', () => fecharFormNovoTopico(true, true));
    btnCancelarNovoTopico.addEventListener('click', () => fecharFormNovoTopico(true, true));

    formNovoTopico.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            e.preventDefault();
            fecharFormNovoTopico(true, true);
        }
    });

    formNovoTopico.addEventListener('submit', async e => {
        e.preventDefault();
        erroNovoTopico.hidden = true;

        const titulo = inputTituloTopico.value.trim();
        const texto = inputTextoTopico.value.trim();
        const anexos = editorTopico.obterAnexos();

        if (!titulo) {
            erroNovoTopico.textContent = 'Informe um título para o tópico.';
            erroNovoTopico.hidden = false;
            inputTituloTopico.focus();
            return;
        }
        if (!texto && anexos.length === 0) {
            erroNovoTopico.textContent = 'Escreva a mensagem do tópico ou anexe uma foto.';
            erroNovoTopico.hidden = false;
            inputTextoTopico.focus();
            return;
        }

        btnEnviarTopico.disabled = true;
        try {
            const dados = await requisicao(`/api/forum/${encodeURIComponent(forumAtual)}/topicos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ titulo, texto, anexos }),
            });
            inputTituloTopico.value = '';
            editorTopico.limpar(false);
            fecharFormNovoTopico(false, false, false);
            anunciar('Tópico criado.');
            await carregarTopicos(forumAtual, { reiniciar: true });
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
        fecharFormNovoTopico(false, false, false);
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
        if (topico.texto) corpo.appendChild(renderizarMarkdown(topico.texto));

        const gradeTopico = renderizarAnexosPublicados(topico.anexos);
        if (gradeTopico) corpo.appendChild(gradeTopico);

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
                if (r.texto) rCorpo.appendChild(renderizarMarkdown(r.texto));
                const gradeResp = renderizarAnexosPublicados(r.anexos);
                if (gradeResp) rCorpo.appendChild(gradeResp);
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
        editorResposta.limpar(true);
        mostrarVisaoTopicos();
        atualizarCabecalho();
        await carregarTopicos(forumAtual, { reiniciar: true });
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
                    await carregarTopicos(forumAtual, { reiniciar: true });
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
        campoResposta.style.height = Math.min(Math.max(campoResposta.scrollHeight, 120), 260) + 'px';
    }
    campoResposta.addEventListener('input', ajustarAlturaResposta);

    campoResposta.addEventListener('keydown', evento => {
        if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey) && !evento.isComposing) {
            evento.preventDefault();
            formResposta.requestSubmit();
        }
    });

    formResposta.addEventListener('submit', async evento => {
        evento.preventDefault();
        if (!topicoAberto) return;
        erroResposta.hidden = true;

        const texto = campoResposta.value.trim();
        const anexos = editorResposta.obterAnexos();
        if (!texto && anexos.length === 0) {
            erroResposta.textContent = 'Escreva sua resposta ou anexe uma foto.';
            erroResposta.hidden = false;
            campoResposta.focus();
            return;
        }

        btnEnviarResposta.disabled = true;
        try {
            const dados = await requisicao(`/api/forum/topicos/${topicoAberto.topico.id}/respostas`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ texto, anexos }),
            });
            if (dados.resposta) {
                novaRespostaId = dados.resposta.id;
                topicoAberto.respostas.push(dados.resposta);
            }
            campoResposta.value = '';
            campoResposta.style.height = '';
            editorResposta.limpar(false);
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
        fecharFormNovoTopico(false, true, false);
        editorResposta.limpar(true);
        mostrarVisaoTopicos();
        renderizarAbas();
        atualizarCabecalho();
        esconderBanner();
        if (!autenticado) {
            mostrarBanner('Entre na sua conta para criar tópicos, responder e desbloquear os fóruns dos cursos.', true);
        }
        if (focarAba) abas.querySelector('[aria-selected="true"]')?.focus();
        anunciar('Fórum ' + (forumObjAtual()?.nome || slug) + ' aberto.');
        await carregarTopicos(forumAtual, { reiniciar: true });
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
        await carregarTopicos(forumAtual, { reiniciar: true });

        const topicoParam = Number(new URLSearchParams(location.search).get('topico'));
        if (Number.isInteger(topicoParam) && topicoParam > 0) {
            await abrirTopico(topicoParam);
        }
    }

    iniciar();
})();
