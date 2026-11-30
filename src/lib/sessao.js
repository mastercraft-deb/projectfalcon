// Sessão por cookie assinado (HMAC-SHA256), sem dependências extras.
// O cookie guarda só o id do usuário e a validade; a assinatura impede alteração.
import crypto from 'node:crypto';

export const COOKIE = 'galea_sessao';
const DURACAO_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

function segredo() {
    const s = process.env.SESSION_SECRET;
    if (!s || s.length < 32) {
        throw new Error('Defina SESSION_SECRET no .env (texto aleatório com pelo menos 32 caracteres).');
    }
    return s;
}

// Confere cedo se a chave existe (usado antes de criar contas)
export const exigirSegredo = () => { segredo(); };

const assinar = (dados) =>
    crypto.createHmac('sha256', segredo()).update(dados).digest('base64url');

export function criarToken(usuarioId) {
    const dados = Buffer.from(JSON.stringify({ u: usuarioId, e: Date.now() + DURACAO_MS })).toString('base64url');
    return `${dados}.${assinar(dados)}`;
}

// devolve o id do usuário ou null
export function lerToken(token) {
    if (typeof token !== 'string') return null;
    const [dados, assinatura, ...resto] = token.split('.');
    if (!dados || !assinatura || resto.length) return null;

    const esperado = Buffer.from(assinar(dados));
    const recebido = Buffer.from(assinatura);
    if (esperado.length !== recebido.length || !crypto.timingSafeEqual(esperado, recebido)) return null;

    try {
        const { u, e } = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8'));
        return Number.isInteger(u) && e > Date.now() ? u : null;
    } catch {
        return null;
    }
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
