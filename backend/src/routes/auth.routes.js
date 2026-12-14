import { Router } from 'express';
import config from '../config/index.js';
import { authenticate } from '../middleware/authenticate.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { devLogin, getDevUsers, me } from '../controllers/auth.controller.js';

const router = Router();

router.get('/me', authenticate, me);

// Dev-only login stub. Never mounted when NODE_ENV=production.
if (config.auth.devLoginEnabled) {
  router.get('/dev-users', getDevUsers);
  router.post('/dev-login', authLimiter, devLogin);
}

export default router;
