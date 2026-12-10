// Faz erros de funções async chegarem ao errorHandler (vale para Express 4 e 5)
export const assincrono = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

// "123" -> 123 ; qualquer outra coisa -> null
export function idInteiro(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}
