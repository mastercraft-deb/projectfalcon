import { Router } from 'express';
import { cadastrar, login, sair, eu, atualizarConta } from '../controllers/authController.js';
import { exigirLogin } from '../middlewares/auth.js';

const router = Router();

router.post('/cadastro', cadastrar);                 // POST /api/auth/cadastro
router.post('/login', login);                        // POST /api/auth/login
router.post('/logout', sair);                        // POST /api/auth/logout
router.get('/me', exigirLogin, eu);                  // GET  /api/auth/me   (nome que o site usa)
router.get('/eu', exigirLogin, eu);                  // GET  /api/auth/eu   (apelido, usado pelo painel do professor)
router.put('/atualizar', exigirLogin, atualizarConta); // PUT  /api/auth/atualizar

export default router;
