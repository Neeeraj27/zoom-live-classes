import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const tooMany = (message) => ({
  error: { code: 'RATE_LIMITED', message },
});

/** Broad limit for every /api request, keyed by IP. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: tooMany('Too many requests. Please wait a moment and try again.'),
});

/** Strict limit for signature generation, keyed by signed-in user (falls back to IP). */
export const signatureLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
  message: tooMany('Too many join attempts. Please wait a minute and try again.'),
});

/** Limit dev-login attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: tooMany('Too many sign-in attempts. Please try again later.'),
});
