import fs from 'node:fs';
import path from 'node:path';

// Load backend/.env if present (Node >= 20.12 built-in, no dotenv needed).
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const toInt = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Zoom requires exp - iat to be between 30 minutes and 48 hours.
const MIN_SIGNATURE_TTL = 1800;
const MAX_SIGNATURE_TTL = 172800;

const config = Object.freeze({
  nodeEnv,
  isProduction,
  port: toInt(process.env.PORT, 5000),
  trustProxy: toInt(process.env.TRUST_PROXY, 0),
  corsOrigins: (process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),

  zoom: {
    sdkKey: process.env.ZOOM_MEETING_SDK_KEY || '',
    sdkSecret: process.env.ZOOM_MEETING_SDK_SECRET || '',
    signatureTtlSeconds: Math.min(
      MAX_SIGNATURE_TTL,
      Math.max(MIN_SIGNATURE_TTL, toInt(process.env.SIGNATURE_TTL_SECONDS, 7200)),
    ),
    // Zoom user that owns meetings created from the website ("me" = the S2S app's creator).
    defaultHostUser: process.env.ZOOM_DEFAULT_HOST_USER || 'me',
    s2s: {
      accountId: process.env.ZOOM_S2S_ACCOUNT_ID || '',
      clientId: process.env.ZOOM_S2S_CLIENT_ID || '',
      clientSecret: process.env.ZOOM_S2S_CLIENT_SECRET || '',
    },
  },

  auth: {
    jwtSecret: process.env.AUTH_JWT_SECRET || '',
    tokenTtlSeconds: toInt(process.env.AUTH_TOKEN_TTL_SECONDS, 43200),
    devLoginEnabled: !isProduction && process.env.AUTH_DEV_LOGIN === 'true',
  },

  data: {
    meetingsFile: path.resolve(process.cwd(), process.env.MEETINGS_FILE || './data/meetings.json'),
    usersFile: path.resolve(process.cwd(), process.env.USERS_FILE || './data/users.json'),
  },
});

export const isS2sConfigured = () =>
  Boolean(config.zoom.s2s.accountId && config.zoom.s2s.clientId && config.zoom.s2s.clientSecret);

/** Fail fast on startup when required secrets are missing or weak. */
export function assertConfig() {
  const problems = [];
  if (!config.zoom.sdkKey) problems.push('ZOOM_MEETING_SDK_KEY is not set');
  if (!config.zoom.sdkSecret) problems.push('ZOOM_MEETING_SDK_SECRET is not set');
  if (!config.auth.jwtSecret || config.auth.jwtSecret.length < 32) {
    problems.push('AUTH_JWT_SECRET must be set to at least 32 characters');
  }
  if (config.isProduction && config.auth.jwtSecret.startsWith('change-me')) {
    problems.push('AUTH_JWT_SECRET still has the example value');
  }
  return problems;
}

export default config;
