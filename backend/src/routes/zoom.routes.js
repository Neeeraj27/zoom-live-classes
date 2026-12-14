import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { signatureLimiter } from '../middleware/rateLimiters.js';
import {
  createSignature,
  getMeetingDetails,
  listMeetings,
  scheduleMeeting,
} from '../controllers/zoom.controller.js';

const router = Router();

router.use(authenticate);
router.get('/meetings', listMeetings);
router.post('/meetings', scheduleMeeting);
router.post('/meeting-details', getMeetingDetails);
router.post('/signature', signatureLimiter, createSignature);

export default router;
