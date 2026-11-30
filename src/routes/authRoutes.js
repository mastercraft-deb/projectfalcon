import { Router } from 'express';
import { cadastrar, login, sair, eu } from '../controllers/authController.js';
import { exigirLogin } from '../middlewares/auth.js';

const router = Router();

router.post('/cadastro', cadastrar);   // POST /api/auth/cadastro
router.post('/login', login);          // POST /api/auth/login
router.post('/logout', sair);          // POST /api/auth/logout
router.get('/eu', exigirLogin, eu);    // GET  /api/auth/eu

export default router;
