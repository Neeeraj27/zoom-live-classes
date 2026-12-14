import { Router } from 'express';
import { health } from '../controllers/health.controller.js';
import authRoutes from './auth.routes.js';
import zoomRoutes from './zoom.routes.js';

const router = Router();

router.get('/health', health);
router.use('/auth', authRoutes);
router.use('/zoom', zoomRoutes);

export default router;
