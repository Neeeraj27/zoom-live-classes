import { findUser, issueAccessToken, listDevUsers } from '../services/auth.service.js';
import { badRequest, notFound } from '../utils/AppError.js';

/** GET /api/auth/dev-users — demo accounts for local testing only. */
export function getDevUsers(_req, res) {
  res.json({ users: listDevUsers() });
}

/** POST /api/auth/dev-login — Body: { userId } → { token, user } */
export function devLogin(req, res) {
  const userId = req.body?.userId;
  if (typeof userId !== 'string' || !userId) {
    throw badRequest('INVALID_USER', 'userId is required.');
  }
  const user = findUser(userId);
  if (!user) throw notFound('USER_NOT_FOUND', 'User not found.');
  res.json({ token: issueAccessToken(user), user });
}

/** GET /api/auth/me */
export function me(req, res) {
  res.json({ user: req.user });
}
