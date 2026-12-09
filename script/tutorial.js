/* =====================================================
   TUTORIAL DE BOAS-VINDAS (home.html), 5 passos

   Abre sozinho no PRIMEIRO acesso (quando o navegador ainda não guardou
   "galea_tutorial_concluido"). Termina de duas formas, e as duas contam como "visto":
   concluir os 5 passos ou clicar em "Pular tutorial".

   Como rever:
   - Configurações > Sobre a Galea > "Rever tutorial" (a página manda a mensagem
     { tipo: 'iniciar-tutorial' } e o home.js chama GaleaTutorial.iniciar());
   - ou abrindo home.html?tutorial=1 (útil para testar e apresentar).

   Como funciona: o "destaque" é uma caixa transparente posicionada sobre o item
   explicado. A sombra enorme dela escurece o resto da tela. O cartão fica ao lado.
   Para mudar o texto ou o item destacado, edite a lista PASSOS logo abaixo.

   Obs.: hoje o "já viu" é guardado no navegador. Quando houver contas no banco
   de dados, o certo é guardar esse aviso na conta da pessoa.
   ===================================================== */

(() => {
    const CHAVE = 'galea_tutorial_concluido';

    // alvo: seletor CSS do item que fica iluminado (null = passo de boas-vindas, sem destaque)
    const PASSOS = [
        {
            titulo: 'Bem-vindo à Galea!',
            texto: 'Aqui você aprende em lições curtas e ganha recompensas a cada passo. Vamos conhecer a plataforma em 5 passos rápidos.',
            alvo: null,
            botao: 'Vamos lá'
        },
        {
            titulo: 'Comece por aqui',
            texto: 'Em Descobrir você encontra os cursos disponíveis. Escolha um e adicione aos seus cursos.',
            alvo: '.botoes[data-menu="pesquisar"]'
        },
        {
            titulo: 'Meus cursos',
            texto: 'Os cursos que você adicionou ficam aqui. Clique em Começar: as aulas aparecem em uma trilha, e cada aula concluída libera a próxima.',
            alvo: '.botoes[data-menu="cursos"]'
        },
        {
            titulo: 'XP e troféus',
            texto: 'Cada aula concluída dá pontos de experiência (XP) e pode render troféus. No Perfil você acompanha tudo isso.',
            alvo: '.botoes[data-menu="perfil"]'
        },
        {
            titulo: 'Do seu jeito',
            texto: 'Em Configurações você muda o tamanho do texto, o contraste e as animações, e ativa o modo foco com pausas. Para rever este tutorial, vá em Configurações > Sobre a Galea.',
            alvo: '.botoes[data-menu="config"]',
            botao: 'Concluir'
        }
    ];

    let ativo = false;
    let indice = 0;
    let raiz, foco, cartao, passoEl, tituloEl, textoEl, pontosEl, avisoEl, btnPular, btnVoltar, btnProximo;
    let elementoAnterior = null;   // quem tinha o foco antes (volta para ele ao fechar)
    let bloqueados = [];           // elementos do fundo que ficaram "inertes" durante o tutorial

    function jaConcluido() {
        try { return localStorage.getItem(CHAVE) === '1'; } catch (e) { return false; }
    }

    function marcarConcluido() {
        try { localStorage.setItem(CHAVE, '1'); } catch (e) { /* sem armazenamento: vai aparecer de novo */ }
    }

    function criar(tag, classe) {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        return e;
    }

    // ---------- Montagem dos elementos ----------
    function montar() {
        raiz = criar('div', 'tutorial');

        foco = criar('div', 'tutorial-foco');
        foco.setAttribute('aria-hidden', 'true');

        cartao = criar('div', 'tutorial-cartao');
        cartao.setAttribute('role', 'dialog');
        cartao.setAttribute('aria-modal', 'true');
        cartao.setAttribute('aria-labelledby', 'tutorial-titulo');
        cartao.tabIndex = -1;

        // conteúdo fixo (sem dados de usuário), por isso é seguro montar com innerHTML
        cartao.innerHTML =
            '<p class="tutorial-passo" id="tutorial-passo"></p>' +
            '<h2 class="tutorial-titulo" id="tutorial-titulo"></h2>' +
            '<p class="tutorial-texto" id="tutorial-texto"></p>' +
            '<div class="tutorial-pontos" aria-hidden="true"></div>' +
            '<div class="tutorial-acoes">' +
                '<button type="button" class="tutorial-pular">Pular tutorial</button>' +
                '<span class="tutorial-acoes-dir">' +
                    '<button type="button" class="tutorial-botao tutorial-voltar">Voltar</button>' +
                    '<button type="button" class="tutorial-botao tutorial-proximo">Próximo</button>' +
                '</span>' +
            '</div>' +
            '<div class="tutorial-sr" role="status" aria-live="polite"></div>';

        passoEl = cartao.querySelector('#tutorial-passo');
        tituloEl = cartao.querySelector('#tutorial-titulo');
        textoEl = cartao.querySelector('#tutorial-texto');
        pontosEl = cartao.querySelector('.tutorial-pontos');
        avisoEl = cartao.querySelector('.tutorial-sr');
        btnPular = cartao.querySelector('.tutorial-pular');
        btnVoltar = cartao.querySelector('.tutorial-voltar');
        btnProximo = cartao.querySelector('.tutorial-proximo');

        PASSOS.forEach(() => pontosEl.appendChild(document.createElement('span')));

        btnPular.addEventListener('click', fechar);
        btnVoltar.addEventListener('click', () => irPara(indice - 1));
        btnProximo.addEventListener('click', () => {
            if (indice === PASSOS.length - 1) fechar();
            else irPara(indice + 1);
        });

        raiz.append(foco, cartao);
    }

    // Deixa o resto da página "inerte": o teclado e os leitores de tela não entram nela
    function bloquearFundo() {
        bloqueados = [];
        Array.from(document.body.children).forEach(e => {
            if (e === raiz || e.tagName === 'SCRIPT' || e.inert) return;
            e.inert = true;
            bloqueados.push(e);
        });
    }

    function liberarFundo() {
        bloqueados.forEach(e => { e.inert = false; });
        bloqueados = [];
    }

    // ---------- Passos ----------
    function irPara(novo) {
        indice = Math.max(0, Math.min(novo, PASSOS.length - 1));
        mostrar();
    }

    function mostrar() {
        const passo = PASSOS[indice];
        const ultimo = indice === PASSOS.length - 1;

        passoEl.textContent = 'Passo ' + (indice + 1) + ' de ' + PASSOS.length;
        tituloEl.textContent = passo.titulo;
        textoEl.textContent = passo.texto;

        Array.from(pontosEl.children).forEach((ponto, i) => {
            ponto.className = i === indice ? 'atual' : (i < indice ? 'feito' : '');
        });

        btnVoltar.hidden = indice === 0;
        btnPular.hidden = ultimo;               // no último passo o botão principal já encerra
        btnProximo.textContent = passo.botao || 'Próximo';

        // anuncia o passo para leitores de tela (o foco continua no botão principal)
        avisoEl.textContent = passoEl.textContent + ': ' + passo.titulo + '. ' + passo.texto;

        posicionar();
        btnProximo.focus({ preventScroll: true });
    }

    // Retângulo do item destacado (ou null se o passo não tem item ou ele não aparece na tela)
    function medirAlvo(passo) {
        if (!passo.alvo) return null;
        const item = document.querySelector(passo.alvo);
        if (!item) return null;
        const r = item.getBoundingClientRect();
        return (r.width < 4 || r.height < 4) ? null : r;
    }

    // Coloca o destaque sobre o item e o cartão ao lado dele (ou embaixo, se não couber)
    function posicionar() {
        const alvo = medirAlvo(PASSOS[indice]);
        const largura = document.documentElement.clientWidth;
        const altura = document.documentElement.clientHeight;
        const folgaAlvo = 6;      // o destaque é um pouco maior que o item
        const margem = 16;        // distância mínima da borda da tela
        const distancia = 22;     // espaço entre o item e o cartão

        if (alvo) {
            foco.classList.remove('sem-alvo');
            foco.style.left = (alvo.left - folgaAlvo) + 'px';
            foco.style.top = (alvo.top - folgaAlvo) + 'px';
            foco.style.width = (alvo.width + folgaAlvo * 2) + 'px';
            foco.style.height = (alvo.height + folgaAlvo * 2) + 'px';
        } else {
            // sem item: o destaque vira um ponto no centro (a sombra enorme escurece a tela toda)
            foco.classList.add('sem-alvo');
            foco.style.left = (largura / 2) + 'px';
            foco.style.top = (altura / 2) + 'px';
            foco.style.width = '0px';
            foco.style.height = '0px';
        }

        const c = cartao.getBoundingClientRect();   // a largura é fixa; a altura depende do texto
        let esquerda, topo, lado;

        if (!alvo) {
            lado = 'centro';
            esquerda = (largura - c.width) / 2;
            topo = (altura - c.height) / 2;
        } else if (largura - alvo.right - folgaAlvo >= c.width + distancia + margem) {
            lado = 'direita';
            esquerda = alvo.right + folgaAlvo + distancia;
            topo = Math.min(Math.max(alvo.top + alvo.height / 2 - c.height / 2, margem), altura - c.height - margem);
            // a pontinha aponta para o meio do item
            const setaY = Math.min(Math.max(alvo.top + alvo.height / 2 - topo, 28), c.height - 28);
            cartao.style.setProperty('--seta-y', setaY + 'px');
        } else {
            lado = 'baixo';   // telas estreitas: o cartão vai para a parte de baixo
            esquerda = (largura - c.width) / 2;
            topo = altura - c.height - margem;
        }

        cartao.dataset.lado = lado;
        cartao.style.left = Math.max(margem / 2, esquerda) + 'px';
        cartao.style.top = Math.max(margem / 2, topo) + 'px';
    }

    // ---------- Teclado ----------
    function aoApertarTecla(evento) {
        if (!ativo) return;

        if (evento.key === 'Escape') {
            evento.preventDefault();
            evento.stopPropagation();
            fechar();
            return;
        }
        if (evento.key === 'ArrowRight' && indice < PASSOS.length - 1) {
            evento.preventDefault();
            irPara(indice + 1);
            return;
        }
        if (evento.key === 'ArrowLeft' && indice > 0) {
            evento.preventDefault();
            irPara(indice - 1);
            return;
        }

        // Tab fica preso dentro do cartão
        if (evento.key === 'Tab') {
            const botoes = Array.from(cartao.querySelectorAll('button')).filter(b => !b.hidden);
            if (!botoes.length) return;
            const primeiro = botoes[0];
            const ultimo = botoes[botoes.length - 1];
            if (!cartao.contains(document.activeElement)) {
                evento.preventDefault();
                primeiro.focus();
            } else if (evento.shiftKey && document.activeElement === primeiro) {
                evento.preventDefault();
                ultimo.focus();
            } else if (!evento.shiftKey && document.activeElement === ultimo) {
                evento.preventDefault();
                primeiro.focus();
            }
        }
    }

    // ---------- Abrir e fechar ----------
    function iniciar() {
        if (ativo) return;
        ativo = true;
        indice = 0;
        elementoAnterior = document.activeElement;

        montar();
        bloquearFundo();
        document.body.appendChild(raiz);
        mostrar();

        // só depois da 1ª posição liga a animação (senão o destaque "voaria" do canto da tela)
        requestAnimationFrame(() => raiz.classList.add('pronto'));

        document.addEventListener('keydown', aoApertarTecla, true);
        window.addEventListener('resize', posicionar);
    }

    function fechar() {
        if (!ativo) return;
        ativo = false;
        marcarConcluido();   // concluir e pular contam como "já viu"

        document.removeEventListener('keydown', aoApertarTecla, true);
        window.removeEventListener('resize', posicionar);
        raiz.remove();
        liberarFundo();

        if (elementoAnterior && typeof elementoAnterior.focus === 'function') {
            elementoAnterior.focus({ preventScroll: true });
        }
    }

    window.GaleaTutorial = { iniciar: iniciar, jaConcluido: jaConcluido };

    // Primeiro acesso (ou home.html?tutorial=1): abre sozinho, com uma pequena espera para
    // o menu terminar de se ajustar (ex.: menu recolhido) antes de medir as posições.
    const forcado = /[?&]tutorial=1(&|$)/.test(location.search);
    if (forcado || !jaConcluido()) {
        setTimeout(iniciar, 700);
    }
})();
