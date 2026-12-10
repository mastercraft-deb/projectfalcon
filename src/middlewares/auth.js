import db from '../db/connection.js';
import { lerToken, tokenDaRequisicao } from '../lib/sessao.js';
import { assincrono } from '../lib/http.js';

// Dados do usuário logado, no formato que o site e o painel do professor leem.
// Uma pessoa pode ser aluno e professor ao mesmo tempo (papeis); "tipo" é o papel principal.
export async function buscarPerfil(id) {
    const { rows } = await db.query(`
        SELECT u.id, u.nome, u.sobrenome, u.e_mail, u.usuario, u.foto_de_perfil,
               EXISTS (SELECT 1 FROM professor p WHERE p.fk_usuario_id = u.id) AS professor,
               EXISTS (SELECT 1 FROM aluno a     WHERE a.fk_usuario_id = u.id) AS aluno,
               EXISTS (SELECT 1 FROM adm d       WHERE d.fk_usuario_id = u.id) AS adm,
               COALESCE((SELECT a2.xp FROM aluno a2 WHERE a2.fk_usuario_id = u.id), 0) AS xp
          FROM usuario u
         WHERE u.id = $1 AND u.ativo`, [id]);
    const u = rows[0];
    if (!u) return null;

    const papeis = { professor: Boolean(u.professor), aluno: Boolean(u.aluno), adm: Boolean(u.adm) }; // EXISTS volta 0/1
    return {
        id: u.id,
        nome: `${u.nome} ${u.sobrenome}`.trim(),   // nome completo, como o site espera
        sobrenome: u.sobrenome,
        email: u.e_mail,
        usuario: u.usuario,
        foto_de_perfil: u.foto_de_perfil ?? null,
        xp_total: Number(u.xp),
        tipo: papeis.adm ? 'admin' : papeis.professor ? 'professor' : 'aluno',
        papeis,
    };
}

async function perfilDaRequisicao(req) {
    const id = lerToken(tokenDaRequisicao(req));
    return id ? buscarPerfil(id) : null;
}

export const exigirLogin = assincrono(async (req, res, next) => {
    const perfil = await perfilDaRequisicao(req);
    if (!perfil) return res.status(401).json({ erro: 'Não autorizado. Faça login para continuar.' });
    req.usuario = perfil;
    next();
});

// Nome que o código antigo do projeto já importava.
export const autenticarToken = exigirLogin;

// Segue com ou sem login (a trilha mostra o progresso só de quem está logado)
export const autenticacaoOpcional = assincrono(async (req, res, next) => {
    const perfil = await perfilDaRequisicao(req);
    if (perfil) req.usuario = perfil;
    next();
});

export const exigirProfessor = assincrono(async (req, res, next) => {
    const perfil = await perfilDaRequisicao(req);
    if (!perfil) return res.status(401).json({ erro: 'Não autorizado. Faça login para continuar.' });
    if (!perfil.papeis.professor) return res.status(403).json({ erro: 'Esta conta não é de professor.' });
    req.usuario = perfil;
    next();
});
