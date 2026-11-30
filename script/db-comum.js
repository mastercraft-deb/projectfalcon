/* =====================================================
   Funções compartilhadas pelas páginas que leem o curso do banco
   (curso-db.html e aula-db.html). Nada aqui usa innerHTML:
   todo texto vindo do banco entra como texto, nunca como HTML.
   ===================================================== */
(() => {
    // h('div', {class:'x', onclick: fn}, 'texto', outroElemento)
    function h(tag, props, ...filhos) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(props || {})) {
            if (v === false || v == null) continue;
            if (k === 'class') e.className = v;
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

    // Troca o conteúdo de um elemento, ignorando null/false e achatando listas
    // (replaceChildren nativo escreveria "null" e "[object HTMLElement]" como texto)
    function substituir(el, ...filhos) {
        el.replaceChildren(...filhos.flat(Infinity).filter(f => f != null && f !== false));
    }

    // Só deixa passar endereços seguros para <img src> e <a href>
    function urlSegura(u) {
        const s = String(u || '').trim();
        if (/^(https:\/\/|\/uploads\/|images\/)/.test(s) && !s.includes('..')) return s;
        return null;
    }

    async function buscarCurso(slug) {
        const r = await fetch(`/api/cursos/${encodeURIComponent(slug)}`);
        const dados = await r.json().catch(() => null);
        if (!r.ok) throw new Error((dados && dados.erro) || `Erro ${r.status} ao carregar o curso.`);
        return dados;
    }

    // ---- markdown simples: títulos, listas, citação, **negrito**, *itálico*, `código` ----
    function inline(texto) {
        const partes = String(texto).split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g);
        return partes.filter(Boolean).map(p => {
            if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return h('strong', {}, p.slice(2, -2));
            if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return h('code', {}, p.slice(1, -1));
            if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return h('em', {}, p.slice(1, -1));
            return p;
        });
    }

    function markdown(texto) {
        const raiz = h('div', { class: 'db-md' });
        let lista = null;      // <ul> ou <ol> aberto
        let tipoLista = null;

        const fecharLista = () => { lista = null; tipoLista = null; };
        const abrirLista = (tipo) => {
            if (tipoLista !== tipo) {
                lista = h(tipo);
                tipoLista = tipo;
                raiz.append(lista);
            }
        };

        for (const bruta of String(texto || '').split('\n')) {
            const linha = bruta.replace(/\s+$/, '');
            if (!linha.trim()) { fecharLista(); continue; }

            let m;
            if ((m = linha.match(/^(#{1,4})\s+(.*)$/))) {
                fecharLista();
                raiz.append(h('h' + Math.min(m[1].length + 1, 5), {}, inline(m[2])));
            } else if ((m = linha.match(/^>\s?(.*)$/))) {
                fecharLista();
                raiz.append(h('blockquote', {}, inline(m[1])));
            } else if ((m = linha.match(/^\s*[-•*]\s+(.*)$/))) {
                abrirLista('ul');
                lista.append(h('li', {}, inline(m[1])));
            } else if ((m = linha.match(/^\s*\d+\.\s+(.*)$/))) {
                abrirLista('ol');
                lista.append(h('li', {}, inline(m[1])));
            } else {
                fecharLista();
                raiz.append(h('p', {}, inline(linha.trim())));
            }
        }
        return raiz;
    }

    const params = new URLSearchParams(location.search);

    window.GaleaDB = { h, substituir, urlSegura, buscarCurso, markdown, params };
})();
