import config from '../config/index.js';
import { readJsonFile } from './dataStore.js';
import { signHS256, verifyHS256 } from '../utils/jwt.js';
import { unauthorized } from '../utils/AppError.js';

/**
 * AUTH STUB.
 * Issues and verifies the app's own HS256 access tokens. To plug in Acadza's real login,
 * replace `verifyAccessToken` (e.g. call the Acadza API or verify a Firebase ID token)
 * and keep returning { id, name, email, role }.
 */

const toPublicUser = ({ id, name, email, role }) => ({ id, name, email, role });

export function listDevUsers() {
  return readJsonFile(config.data.usersFile).map(toPublicUser);
}

export function findUser(userId) {
  const user = readJsonFile(config.data.usersFile).find((u) => u.id === userId);
  return user ? toPublicUser(user) : null;
}

export function issueAccessToken(user) {
  const now = Math.floor(Date.now() / 1000);
  return signHS256(
    {
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      iat: now,
      exp: now + config.auth.tokenTtlSeconds,
    },
    config.auth.jwtSecret,
  );
}

export function verifyAccessToken(token) {
  let payload;
  try {
    payload = verifyHS256(token, config.auth.jwtSecret);
  } catch (err) {
    throw unauthorized(
      err.message === 'expired'
        ? 'Your session has expired. Please sign in again.'
        : 'Please sign in to continue.',
    );
  }
  if (!payload.sub) throw unauthorized();
  return { id: payload.sub, name: payload.name, email: payload.email, role: payload.role };
}
