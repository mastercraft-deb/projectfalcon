export function errorHandler(err, req, res, next) {
    console.error('Erro na requisição:', err);

    const status = err.status || err.statusCode || 500;
    const mensagem = (err.type === 'entity.too.large' || status === 413)
        ? 'Arquivo muito grande. O limite máximo é 5 MB.'
        : (err.message || 'Erro interno no servidor.');

    res.status(status).json({ erro: mensagem });
}
