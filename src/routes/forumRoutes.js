import { Router } from 'express';
import {
    listarForuns,
    listarTopicos,
    criarTopico,
    obterTopico,
    criarResposta,
    apagarTopico,
    apagarResposta,
} from '../controllers/forumController.js';
import { exigirLogin, autenticacaoOpcional } from '../middlewares/auth.js';
import { assincrono } from '../lib/http.js';

const router = Router();

router.get('/', autenticacaoOpcional, assincrono(listarForuns));
router.get('/topicos/:topicoId', autenticacaoOpcional, assincrono(obterTopico));
router.post('/topicos/:topicoId/respostas', exigirLogin, assincrono(criarResposta));
router.delete('/topicos/:topicoId', exigirLogin, assincrono(apagarTopico));
router.delete('/respostas/:respostaId', exigirLogin, assincrono(apagarResposta));
router.get('/:forumId/topicos', autenticacaoOpcional, assincrono(listarTopicos));
router.post('/:forumId/topicos', exigirLogin, assincrono(criarTopico));

export default router;
