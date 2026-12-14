import { verifyAccessToken } from '../services/auth.service.js';
import { unauthorized } from '../utils/AppError.js';

/** Requires `Authorization: Bearer <token>` and sets req.user. */
export function authenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized());
  req.user = verifyAccessToken(token);
  return next();
}
