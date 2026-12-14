import crypto from 'node:crypto';

/**
 * Minimal HS256 JWT helpers built on node:crypto.
 * Used for both the Zoom Meeting SDK signature and the app's own access tokens,
 * so no extra JWT dependency is needed.
 */

const base64url = (input) =>
  Buffer.from(typeof input === 'string' ? input : JSON.stringify(input)).toString('base64url');

const hmac = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

export function signHS256(payload, secret) {
  if (!secret) throw new Error('JWT secret is missing');
  const header = base64url({ alg: 'HS256', typ: 'JWT' });
  const body = base64url(payload);
  const signature = hmac(`${header}.${body}`, secret);
  return `${header}.${body}.${signature}`;
}

/**
 * Verifies an HS256 JWT and returns its payload, or throws.
 * Error messages: 'malformed', 'bad_alg', 'bad_signature', 'expired'.
 */
export function verifyHS256(token, secret, { nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  if (typeof token !== 'string') throw new Error('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('malformed');
  const [header, body, signature] = parts;

  let decodedHeader;
  let payload;
  try {
    decodedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw new Error('malformed');
  }
  if (decodedHeader?.alg !== 'HS256') throw new Error('bad_alg');

  const expected = Buffer.from(hmac(`${header}.${body}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new Error('bad_signature');
  }
  if (typeof payload.exp === 'number' && payload.exp <= nowSeconds) throw new Error('expired');
  return payload;
}

export function decodePayload(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}
