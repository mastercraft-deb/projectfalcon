import bcrypt from 'bcrypt';
import pool from '../db/connection.js';
import { iniciarSessao, encerrarSessao, exigirSegredo } from '../lib/sessao.js';
import { buscarPerfil } from '../middlewares/auth.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// hash falso: gasta o mesmo tempo quando o e-mail não existe (não revela quais e-mails têm conta)
const HASH_FALSO = await bcrypt.hash('galea-senha-falsa', 12);

// Limite simples de tentativas de login (memória do servidor): 8 erros por 15 min por IP+e-mail
const tentativas = new Map();
const JANELA_MS = 15 * 60 * 1000;
const MAX_ERROS = 8;

function bloqueado(chave) {
    const t = tentativas.get(chave);
    if (!t) return false;
    if (t.ate < Date.now()) { tentativas.delete(chave); return false; }
    return t.n >= MAX_ERROS;
}
function registrarErro(chave) {
    const t = tentativas.get(chave);
    if (!t || t.ate < Date.now()) tentativas.set(chave, { n: 1, ate: Date.now() + JANELA_MS });
    else t.n++;
}

export async function cadastrar(req, res, next) {
    try {
        exigirSegredo(); // sem chave de sessão não cria conta pela metade
        const { nome, sobrenome, email, senha, tipo } = req.body ?? {};

        const nomeLimpo = String(nome ?? '').trim();
        const sobrenomeLimpo = String(sobrenome ?? '').trim();
        const emailLimpo = String(email ?? '').trim().toLowerCase();
        const senhaTexto = String(senha ?? '');

        if (!nomeLimpo || !sobrenomeLimpo) {
            return res.status(400).json({ erro: 'Informe nome e sobrenome.' });
        }
        if (nomeLimpo.length > 80 || sobrenomeLimpo.length > 80) {
            return res.status(400).json({ erro: 'Nome ou sobrenome muito longo.' });
        }
        if (!EMAIL_REGEX.test(emailLimpo) || emailLimpo.length > 255) {
            return res.status(400).json({ erro: 'E-mail inválido.' });
        }
        if (senhaTexto.length < 6 || senhaTexto.length > 72) {
            return res.status(400).json({ erro: 'A senha deve ter de 6 a 72 caracteres.' });
        }
        // Só aluno ou professor. Administrador nunca é criado por aqui.
        if (tipo !== 'aluno' && tipo !== 'professor') {
            return res.status(400).json({ erro: 'Tipo de conta inválido.' });
        }

        const hash = await bcrypt.hash(senhaTexto, 12);

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const { rows } = await client.query(
                `INSERT INTO usuario (nome, sobrenome, e_mail, senha)
                 VALUES ($1, $2, $3, $4) RETURNING id`,
                [nomeLimpo, sobrenomeLimpo, emailLimpo, hash]
            );
            const id = rows[0].id;
            const tabela = tipo === 'professor' ? 'professor' : 'aluno';
            await client.query(`INSERT INTO ${tabela} (fk_usuario_id) VALUES ($1)`, [id]);
            await client.query('COMMIT');

            iniciarSessao(res, id); // já entra logado depois de cadastrar
            const usuario = await buscarPerfil(id);
            return res.status(201).json({ mensagem: 'Cadastro realizado com sucesso.', id, usuario });
        } catch (err) {
            await client.query('ROLLBACK');
            if (err.code === '23505') {
                return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });
            }
            throw err;
        } finally {
            client.release();
        }
    } catch (err) {
        next(err);
    }
}

export async function login(req, res, next) {
    try {
        exigirSegredo();
        // o login.html manda "usuario" (e-mail OU nome de usuário); "email" também é aceito
        const email = String(req.body?.usuario ?? req.body?.email ?? '').trim().toLowerCase();
        const senha = String(req.body?.senha ?? '');
        if (!email || !senha) return res.status(400).json({ erro: 'Informe e-mail (ou usuário) e senha.' });

        const chave = `${req.ip}|${email}`;
        if (bloqueado(chave)) {
            return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
        }

        const { rows } = await pool.query(
            `SELECT id, senha FROM usuario
              WHERE (lower(e_mail) = $1 OR lower(usuario) = $1) AND ativo
              ORDER BY (lower(e_mail) = $1) DESC LIMIT 1`, [email]);
        const u = rows[0];
        const ok = await bcrypt.compare(senha.slice(0, 72), u ? u.senha : HASH_FALSO);

        if (!u || !ok) {
            registrarErro(chave);
            return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
        }

        tentativas.delete(chave);
        iniciarSessao(res, u.id);
        res.json({ usuario: await buscarPerfil(u.id) });
    } catch (err) {
        next(err);
    }
}

export function sair(req, res) {
    encerrarSessao(res);
    res.json({ mensagem: 'Sessão encerrada.' });
}

// GET /api/auth/eu -> quem está logado (usado pelas páginas para decidir o que mostrar)
export function eu(req, res) {
    res.json({ usuario: req.usuario });
}
