import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Em produção (ex.: Hostinger), UPLOAD_DIR pode apontar para uma pasta persistente fora do deploy.
export const PASTA_UPLOADS = process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.join(RAIZ, 'uploads');

export const MAX_IMAGEM_BYTES = 5 * 1024 * 1024; // 5 MB
export const FORMATOS_IMAGEM = new Set(['png', 'jpg', 'gif', 'webp']);

// O formato real é decidido pelos magic bytes do arquivo, nunca pela extensão ou Content-Type.
export function detectarImagem(b) {
    if (!Buffer.isBuffer(b)) return null;
    if (b.length > 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'png';
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b.length > 6 && b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
    if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
}

export function sanitizarNomeArquivo(bruto, ext = 'png') {
    let texto = String(bruto ?? '').trim();
    try {
        texto = decodeURIComponent(texto);
    } catch { /* mantém texto original caso não seja URI encoded */ }
    texto = path.basename(texto).replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '_').trim();
    if (!texto || texto === '.' || texto === '..') return `imagem.${ext}`;
    return texto.slice(0, 255);
}

export async function salvarImagemUpload(buffer, subpasta) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
        const err = new Error('Envie um arquivo PNG, JPG, GIF ou WEBP de até 5 MB.');
        err.status = 400;
        throw err;
    }
    if (buffer.length > MAX_IMAGEM_BYTES) {
        const err = new Error('A imagem ultrapassa o limite máximo de 5 MB.');
        err.status = 413;
        throw err;
    }
    const formato = detectarImagem(buffer);
    if (!formato || !FORMATOS_IMAGEM.has(formato)) {
        const err = new Error('Arquivo não é uma imagem PNG, JPG, GIF ou WEBP válida.');
        err.status = 400;
        throw err;
    }

    const partesSubpasta = String(subpasta || '').split('/').filter(Boolean);
    const pasta = path.join(PASTA_UPLOADS, ...partesSubpasta);
    await fs.mkdir(pasta, { recursive: true });

    const nomeArquivo = `${crypto.randomUUID()}.${formato}`;
    const caminhoDisco = path.join(pasta, nomeArquivo);
    await fs.writeFile(caminhoDisco, buffer);

    const prefixoUrl = partesSubpasta.length ? `/${partesSubpasta.join('/')}` : '';
    return {
        url: `/uploads${prefixoUrl}/${nomeArquivo}`,
        formato,
        caminhoDisco,
    };
}

const rawImagem = express.raw({
    type: ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'application/octet-stream'],
    limit: MAX_IMAGEM_BYTES,
});

// Middleware que aceita bytes crus de imagem até 5 MB e responde erro em português caso ultrapasse.
export function middlewareUploadImagem(req, res, next) {
    rawImagem(req, res, (err) => {
        if (!err) return next();
        if (err.type === 'entity.too.large' || err.status === 413) {
            return res.status(413).json({ erro: 'A imagem ultrapassa o limite máximo de 5 MB.' });
        }
        return next(err);
    });
}
