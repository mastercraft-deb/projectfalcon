import { Router } from 'express';
import { obterTrilha } from '../controllers/cursosController.js';
import { autenticacaoOpcional } from '../middlewares/auth.js';

const router = Router();

router.get('/:id', autenticacaoOpcional, obterTrilha);

export default router;
