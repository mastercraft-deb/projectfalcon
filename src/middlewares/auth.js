import pool from '../db/connection.js';
import { COOKIE, lerToken } from '../lib/sessao.js';
import { assincrono } from '../lib/http.js';

// Dados do usuário logado e seus papéis (uma pessoa pode ser aluno e professor)
export async function buscarPerfil(id) {
    const { rows } = await pool.query(`
        SELECT u.id, u.nome, u.sobrenome, u.e_mail,
               EXISTS (SELECT 1 FROM professor p WHERE p.fk_usuario_id = u.id) AS professor,
               EXISTS (SELECT 1 FROM aluno a     WHERE a.fk_usuario_id = u.id) AS aluno,
               EXISTS (SELECT 1 FROM adm d       WHERE d.fk_usuario_id = u.id) AS adm
          FROM usuario u
         WHERE u.id = $1 AND u.ativo`, [id]);
    const u = rows[0];
    if (!u) return null;
    return {
        id: u.id, nome: u.nome, sobrenome: u.sobrenome, e_mail: u.e_mail,
        papeis: { professor: u.professor, aluno: u.aluno, adm: u.adm },
    };
}

export const exigirLogin = assincrono(async (req, res, next) => {
    const id = lerToken(req.cookies?.[COOKIE]);
    const perfil = id ? await buscarPerfil(id) : null;
    if (!perfil) return res.status(401).json({ erro: 'Faça login para continuar.' });
    req.usuario = perfil;
    req.user = perfil; // apelido, caso o código antigo leia req.user
    next();
});

// Nome que o código antigo do projeto (progressoRoutes.js) já importava.
export const autenticarToken = exigirLogin;

export const exigirProfessor = assincrono(async (req, res, next) => {
    const id = lerToken(req.cookies?.[COOKIE]);
    const perfil = id ? await buscarPerfil(id) : null;
    if (!perfil) return res.status(401).json({ erro: 'Faça login para continuar.' });
    if (!perfil.papeis.professor) return res.status(403).json({ erro: 'Esta conta não é de professor.' });
    req.usuario = perfil;
    next();
});
