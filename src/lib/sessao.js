// Sessão por JWT em cookie httpOnly (o mesmo "token" que o site já usava).
// O token guarda só o id do usuário; nome, papéis e XP são lidos do banco a cada requisição,
// então trocar de nome ou virar professor vale na hora, sem precisar entrar de novo.
import jwt from 'jsonwebtoken';

export const COOKIE = 'token';
const DURACAO_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

function segredo() {
    const s = process.env.JWT_SECRET;
    if (!s || s.length < 32) {
        throw new Error('Defina JWT_SECRET no .env (texto aleatório com pelo menos 32 caracteres).');
    }
    return s;
}

// Confere cedo se a chave existe (usado antes de criar contas)
export const exigirSegredo = () => { segredo(); };

export function criarToken(usuarioId) {
    return jwt.sign({ id: usuarioId }, segredo(), { algorithm: 'HS256', expiresIn: Math.floor(DURACAO_MS / 1000) });
}

// devolve o id do usuário ou null (assinatura errada, vencido, formato estranho)
export function lerToken(token) {
    if (typeof token !== 'string' || !token) return null;
    try {
        const dados = jwt.verify(token, segredo(), { algorithms: ['HS256'] });
        return Number.isInteger(dados?.id) ? dados.id : null;
    } catch (err) {
        if (err?.message?.startsWith('Defina JWT_SECRET')) throw err; // erro de configuração não é "token inválido"
        return null;
    }
}

// cookie "token" ou cabeçalho "Authorization: Bearer ..."
export function tokenDaRequisicao(req) {
    const cookie = req.cookies?.[COOKIE];
    if (cookie) return cookie;
    const partes = String(req.headers?.authorization ?? '').split(' ');
    return partes.length === 2 && partes[0] === 'Bearer' ? partes[1] : null;
}

const opcoesCookie = () => ({
    httpOnly: true,                                   // JavaScript da página não lê o cookie
    sameSite: 'lax',                                  // não vai em requisições de outros sites
    secure: process.env.NODE_ENV === 'production',    // só HTTPS em produção
    path: '/',
});

export function iniciarSessao(res, usuarioId) {
    res.cookie(COOKIE, criarToken(usuarioId), { ...opcoesCookie(), maxAge: DURACAO_MS });
}

export function encerrarSessao(res) {
    res.clearCookie(COOKIE, opcoesCookie());
}
