/* =====================================================
   curso-db.html: monta a capa e a trilha (módulos > aulas)
   de qualquer curso, a partir do banco.
   Uso: curso-db.html?curso=fisica
   ===================================================== */
(async () => {
    const { h, substituir, urlSegura, buscarCurso, params } = window.GaleaDB;
    const pagina = document.getElementById('pagina');
    const slug = params.get('curso');

    function erro(msg) {
        substituir(pagina, h('p', { class: 'db-aviso db-erro', role: 'alert' }, msg));
    }
    if (!slug) return erro('Abra esta página com o curso na URL, por exemplo: curso-db.html?curso=fisica');

    let curso;
    try {
        curso = await buscarCurso(slug);
    } catch (e) {
        return erro(e.message);
    }
    document.title = `${curso.nome} – Galea`;

    const capa = urlSegura(curso.capa_url);
    const blocoCapa = h('section', { class: 'db-capa' + (capa ? '' : ' sem-imagem') },
        capa ? h('img', { src: capa, alt: '' }) : null,
        h('h1', {}, curso.nome));

    const horas = curso.tempo_estimado_min
        ? `${Math.floor(curso.tempo_estimado_min / 60)}h ${String(curso.tempo_estimado_min % 60).padStart(2, '0')}min`
        : '—';
    const fato = (rotulo, valor) => h('span', { class: 'db-fato' }, rotulo + ': ', h('b', {}, valor));

    const resumoAula = (a) => {
        const n = { texto: 0, video: 0, imagem: 0, quiz: 0 };
        a.conteudos.forEach(c => { n[c.tipo] = (n[c.tipo] || 0) + 1; });
        const partes = [];
        if (n.video) partes.push(`${n.video} vídeo${n.video > 1 ? 's' : ''}`);
        if (n.texto) partes.push(`${n.texto} texto${n.texto > 1 ? 's' : ''}`);
        if (n.imagem) partes.push(`${n.imagem} imagem${n.imagem > 1 ? 'ns' : ''}`);
        if (n.quiz) partes.push(`${n.quiz} pergunta${n.quiz > 1 ? 's' : ''}`);
        return partes.join(' · ') || 'Sem conteúdo ainda';
    };

    const modulos = curso.modulos.map((m, i) =>
        h('section', { class: 'db-modulo' },
            h('h2', {}, h('span', { class: 'db-num' }, i + 1), m.titulo),
            m.aulas.length
                ? h('ul', { class: 'db-aulas' }, m.aulas.map(a =>
                    h('li', {},
                        h('a', { href: `aula-db.html?curso=${encodeURIComponent(curso.slug)}&aula=${a.id}` },
                            h('span', {}, a.titulo, h('small', {}, resumoAula(a))),
                            h('span', { class: 'db-xp' }, `+${a.recompensa} XP`)))))
                : h('p', { class: 'db-aviso' }, 'Este módulo ainda não tem aulas.')));

    substituir(pagina,
        blocoCapa,
        curso.descricao ? h('p', {}, curso.descricao) : null,
        h('div', { class: 'db-fatos' },
            fato('Lições', curso.licoes), fato('XP no curso', curso.xp_total),
            fato('Tempo estimado', horas), fato('Nível', curso.nivel || '—'),
            fato('Professor', curso.professor)),
        modulos.length ? modulos : h('p', { class: 'db-aviso' }, 'Este curso ainda não tem módulos.'));

    // mostra o atalho do painel só para quem é professor (a API decide; se der 401, nada acontece)
    try {
        const r = await fetch('/api/auth/eu');
        if (r.ok && (await r.json()).usuario.papeis.professor) document.getElementById('link-professor').hidden = false;
    } catch { /* sem login: ok */ }
})();
