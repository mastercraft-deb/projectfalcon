/* Mostra o botão "Professor" no menu da home, mas só para quem tem conta de professor.
   Quem decide é o servidor (/api/auth/eu); o botão escondido nunca dá acesso a nada
   sozinho, porque a API do painel confere o professor de novo a cada requisição. */
(async () => {
    const botao = document.getElementById('menu-professor');
    if (!botao) return;
    try {
        const r = await fetch('/api/auth/eu', { credentials: 'same-origin' });
        if (!r.ok) return;
        const { usuario } = await r.json();
        if (usuario && usuario.papeis && usuario.papeis.professor) botao.style.removeProperty('display');
    } catch { /* sem servidor ou sem login: o botão continua escondido */ }
})();
