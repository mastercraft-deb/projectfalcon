import bcrypt from 'bcrypt';
import db from '../db/connection.js';
import { iniciarSessao, encerrarSessao, exigirSegredo } from '../lib/sessao.js';
import { buscarPerfil } from '../middlewares/auth.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FOTO_REGEX = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
const FOTO_MAX = 3_000_000; // caracteres do texto base64

// hash falso: gasta o mesmo tempo quando o e-mail não existe (não revela quais e-mails têm conta)
const HASH_FALSO = await bcrypt.hash('galea-senha-falsa', 12);

// Limite simples de tentativas (memória do servidor): 8 erros por 15 min por IP+e-mail (login)
// e por usuário (confirmação de senha atual ao trocar a senha)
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

const duplicado = (err) => err?.code === 'ER_DUP_ENTRY';

export async function cadastrar(req, res, next) {
    try {
        exigirSegredo(); // sem chave de sessão não cria conta pela metade
        const { nome_completo, nome, nickname, email, senha, tipo } = req.body ?? {};

        const nomeCompletoLimpo = String(nome_completo ?? nome ?? '').trim();
        const nicknameLimpo = String(nickname ?? '').trim();
        const emailLimpo = String(email ?? '').trim().toLowerCase();
        const senhaTexto = String(senha ?? '');

        if (!nomeCompletoLimpo || !nicknameLimpo) {
            return res.status(400).json({ erro: 'Informe nome completo e nickname.' });
        }
        if (nomeCompletoLimpo.length > 160) {
            return res.status(400).json({ erro: 'Nome completo muito longo (máximo 160 caracteres).' });
        }
        if (nicknameLimpo.length < 3 || nicknameLimpo.length > 50 || /\s/.test(nicknameLimpo)) {
            return res.status(400).json({ erro: 'O nickname deve ter entre 3 e 50 caracteres, sem espaços.' });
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

        const client = await db.connect();
        let id;
        try {
            await client.query('START TRANSACTION');
            const r = await client.query(
                `INSERT INTO usuario (nome_completo, nickname, e_mail, senha) VALUES ($1, $2, $3, $4) RETURNING id`,
                [nomeCompletoLimpo, nicknameLimpo, emailLimpo, hash]
            );
            id = r.rows[0].id;
            const tabela = tipo === 'professor' ? 'professor' : 'aluno';
            await client.query(`INSERT INTO ${tabela} (fk_usuario_id) VALUES ($1)`, [id]);
            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            if (duplicado(err)) {
                const msg = String(err?.sqlMessage || err?.message || '').toLowerCase();
                if (msg.includes('nickname')) {
                    return res.status(409).json({ erro: 'Este nickname já está em uso.' });
                }
                return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });
            }
            throw err;
        } finally {
            client.release();
        }

        iniciarSessao(res, id); // já entra logado depois de cadastrar
        const usuario = await buscarPerfil(id);
        return res.status(201).json({ mensagem: 'Cadastro realizado com sucesso.', id, usuario });
    } catch (err) {
        next(err);
    }
}

export async function login(req, res, next) {
    try {
        exigirSegredo();
        // o login.html manda "usuario" (e-mail OU nome de usuário); "email" também é aceito
        const identificador = String(req.body?.usuario ?? req.body?.email ?? '').trim().toLowerCase();
        const senha = String(req.body?.senha ?? '');
        if (!identificador || !senha) {
            return res.status(400).json({ erro: 'Informe e-mail (ou usuário) e senha.' });
        }

        const chave = `${req.ip}|${identificador}`;
        if (bloqueado(chave)) {
            return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
        }

        const { rows } = await db.query(
            `SELECT id, senha FROM usuario
              WHERE (lower(e_mail) = $1 OR lower(nickname) = $1) AND ativo
              ORDER BY (lower(e_mail) = $1) DESC LIMIT 1`, [identificador]);
        const u = rows[0];
        const ok = await bcrypt.compare(senha.slice(0, 72), u ? u.senha : HASH_FALSO);

        if (!u || !ok) {
            registrarErro(chave);
            return res.status(401).json({ erro: 'Credenciais inválidas. Verifique o usuário e a senha digitados.' });
        }

        tentativas.delete(chave);
        iniciarSessao(res, u.id);
        res.json({ mensagem: 'Login realizado com sucesso.', usuario: await buscarPerfil(u.id) });
    } catch (err) {
        next(err);
    }
}

export function sair(req, res) {
    encerrarSessao(res);
    res.json({ mensagem: 'Logout realizado com sucesso.' });
}

// GET /api/auth/me (ou /eu) -> quem está logado
export function eu(req, res) {
    res.json({ usuario: req.usuario });
}

// PUT /api/auth/atualizar  { nome_completo?|nome?, nickname?, email?, foto_de_perfil?|foto?, senha_atual?, nova_senha? }
export async function atualizarConta(req, res, next) {
    try {
        exigirSegredo();
        const id = req.usuario.id;
        const { nome_completo, nome, nickname, email, senha_atual, nova_senha } = req.body ?? {};
        const foto = req.body?.foto_de_perfil !== undefined ? req.body.foto_de_perfil : req.body?.foto;

        const campos = [];   // "coluna = ?"
        const valores = [];
        const alteracoes = [];

        const nomeEntrada = nome_completo !== undefined ? nome_completo : nome;
        if (nomeEntrada !== undefined && nomeEntrada !== null && String(nomeEntrada).trim() !== '') {
            const nomeLimpo = String(nomeEntrada).trim();
            if (nomeLimpo.length > 160) {
                return res.status(400).json({ erro: 'Nome completo muito longo (máximo 160 caracteres).' });
            }
            campos.push('nome_completo = $?');
            valores.push(nomeLimpo);
            alteracoes.push('nome');
        }

        if (nickname !== undefined && nickname !== null && String(nickname).trim() !== '') {
            const nicknameLimpo = String(nickname).trim();
            if (nicknameLimpo.length < 3 || nicknameLimpo.length > 50 || /\s/.test(nicknameLimpo)) {
                return res.status(400).json({ erro: 'O nickname deve ter entre 3 e 50 caracteres, sem espaços.' });
            }
            if (nicknameLimpo.toLowerCase() !== String(req.usuario.nickname || '').toLowerCase()) {
                campos.push('nickname = $?');
                valores.push(nicknameLimpo);
                alteracoes.push('nickname');
            }
        }

        if (email !== undefined && email !== null && String(email).trim() !== '') {
            const emailLimpo = String(email).trim().toLowerCase();
            if (!EMAIL_REGEX.test(emailLimpo) || emailLimpo.length > 255) {
                return res.status(400).json({ erro: 'Forneça um endereço de e-mail válido.' });
            }
            if (emailLimpo !== req.usuario.email) {
                campos.push('e_mail = $?');
                valores.push(emailLimpo);
                alteracoes.push('e-mail');
            }
        }

        if (foto !== undefined) {
            if (foto === null || foto === '') {
                campos.push('foto_de_perfil = $?');
                valores.push(null);
            } else {
                const texto = String(foto);
                if (texto.length > FOTO_MAX || !FOTO_REGEX.test(texto)) {
                    return res.status(400).json({ erro: 'Imagem inválida. Use PNG, JPG, GIF ou WEBP.' });
                }
                campos.push('foto_de_perfil = $?');
                valores.push(texto);
            }
            alteracoes.push('foto');
        }

        if (nova_senha !== undefined && nova_senha !== null && String(nova_senha) !== '') {
            const chaveSenha = `senha|${id}`;
            if (bloqueado(chaveSenha)) {
                return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
            }
            if (!senha_atual || typeof senha_atual !== 'string') {
                return res.status(400).json({ erro: 'Para alterar a senha, informe sua senha atual.' });
            }
            const { rows } = await db.query('SELECT senha FROM usuario WHERE id = $1', [id]);
            const confere = await bcrypt.compare(senha_atual.slice(0, 72), rows[0].senha);
            if (!confere) {
                registrarErro(chaveSenha);
                return res.status(400).json({ erro: 'A senha atual digitada está incorreta.' });
            }
            const novaTexto = String(nova_senha);
            if (novaTexto.length < 6 || novaTexto.length > 72) {
                return res.status(400).json({ erro: 'A nova senha deve ter de 6 a 72 caracteres.' });
            }
            tentativas.delete(chaveSenha);
            campos.push('senha = $?');
            valores.push(await bcrypt.hash(novaTexto, 12));
            alteracoes.push('senha');
        }

        if (!campos.length) {
            const nenhum = nome_completo === undefined && nome === undefined && nickname === undefined && email === undefined && foto === undefined && nova_senha === undefined;
            if (nenhum) return res.status(400).json({ erro: 'Nenhum dado informado para atualização.' });
            return res.json({ mensagem: 'Nenhuma alteração necessária.', usuario: req.usuario });
        }

        // numera os parâmetros: "nome_completo = $?, nickname = $?" -> "nome_completo = $1, nickname = $2"
        let n = 0;
        const sets = campos.map(c => c.replace('$?', `$${++n}`)).join(', ');
        try {
            await db.query(`UPDATE usuario SET ${sets} WHERE id = $${n + 1}`, [...valores, id]);
        } catch (err) {
            if (duplicado(err)) {
                const msg = String(err?.sqlMessage || err?.message || '').toLowerCase();
                if (msg.includes('nickname')) return res.status(409).json({ erro: 'Este nickname já está em uso.' });
                return res.status(409).json({ erro: 'Este endereço de e-mail já está em uso.' });
            }
            throw err;
        }

        res.json({
            mensagem: `${alteracoes.join(' e ')} atualizado(s) com sucesso!`,
            usuario: await buscarPerfil(id),
        });
    } catch (err) {
        next(err);
    }
}
