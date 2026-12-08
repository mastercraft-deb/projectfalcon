import { Router } from 'express';
import { obterProgresso, concluirAula, matricularCurso, desmatricularCurso } from '../controllers/progressoController.js';
import { autenticarToken } from '../middlewares/auth.js';

const router = Router();

router.get('/', autenticarToken, obterProgresso);
router.post('/', autenticarToken, concluirAula);
router.post('/matricular', autenticarToken, matricularCurso);
router.delete('/matricular/:curso_id', autenticarToken, desmatricularCurso);
router.delete('/matricular', autenticarToken, desmatricularCurso);

export default router;
