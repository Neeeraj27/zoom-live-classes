import config, { isS2sConfigured } from '../config/index.js';

const devDetail = (body) => (config.isProduction ? undefined : body?.message || undefined);
import { AppError, serviceUnavailable } from '../utils/AppError.js';

/**
 * Thin client for the Zoom REST API using a Server-to-Server OAuth app.
 * Used for: live meeting details (topic / passcode / status) and the host's ZAK token,
 * which the Meeting SDK requires to START a meeting as host.
 */

const ZOOM_OAUTH_URL = 'https://zoom.us/oauth/token';
const ZOOM_API_BASE = 'https://api.zoom.us/v2';
const REQUEST_TIMEOUT_MS = 10_000;

let cachedToken = null; // { value, expiresAt }

async function getAccessToken() {
  if (!isS2sConfigured()) {
    throw serviceUnavailable(
      'ZOOM_API_NOT_CONFIGURED',
      'Zoom API access is not configured on the server.',
    );
  }
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return cachedToken.value;

  const { accountId, clientId, clientSecret } = config.zoom.s2s;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const url = `${ZOOM_OAUTH_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    console.error('[zoom] S2S OAuth failed:', res.status, body);
    throw new AppError(502, 'ZOOM_API_AUTH_FAILED', 'Could not authenticate with Zoom. Check the ZOOM_S2S_* values.', devDetail(body) ?? body?.reason);
  }
  const body = await res.json();
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cachedToken.value;
}

async function zoomRequest(method, pathname, body) {
  const token = await getAccessToken();
  let res;
  try {
    res = await fetch(`${ZOOM_API_BASE}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new AppError(502, 'ZOOM_API_UNREACHABLE', 'Zoom could not be reached. Please try again.');
  }

  if (res.status === 401) cachedToken = null;
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;

  // 404 / Zoom code 3001 = meeting does not exist or has expired.
  if (method === 'GET' && (res.status === 404 || data.code === 3001 || data.code === 1001)) return null;
  console.error(`[zoom] ${method} ${pathname} failed:`, res.status, data);
  if (data.code === 4711 || data.code === 4700) {
    cachedToken = null; // pick up newly added scopes on the next request
    throw new AppError(502, 'ZOOM_API_SCOPE_MISSING', 'The Zoom Server-to-Server app is missing a required scope.', devDetail(data));
  }
  throw new AppError(502, 'ZOOM_API_ERROR', 'Zoom returned an error. Please try again.', devDetail(data));
}

const zoomGet = (pathname) => zoomRequest('GET', pathname);

/** Returns live meeting info, or null when Zoom says the meeting does not exist. */
export async function getMeeting(meetingNumber) {
  const m = await zoomGet(`/meetings/${encodeURIComponent(meetingNumber)}`);
  if (!m) return null;
  return {
    topic: m.topic,
    startTime: m.start_time ?? null,
    duration: m.duration ?? null,
    timezone: m.timezone ?? null,
    status: m.status ?? null, // 'waiting' | 'started'
    passcode: m.password ?? '',
    hostId: m.host_id,
  };
}

/** ZAK token for the given Zoom user (email or user id). Valid ~2 hours. */
export async function getZakToken(zoomUser) {
  const body = await zoomGet(`/users/${encodeURIComponent(zoomUser)}/token?type=zak`);
  if (!body?.token) {
    throw new AppError(502, 'ZAK_UNAVAILABLE', 'Could not get host permissions from Zoom.');
  }
  return body.token;
}

/**
 * Creates a scheduled meeting owned by `hostUser` (email, user id, or "me" =
 * the account that created the Server-to-Server app).
 */
export async function createMeeting(hostUser, { topic, startTime, duration, timezone }) {
  const m = await zoomRequest('POST', `/users/${encodeURIComponent(hostUser)}/meetings`, {
    topic,
    type: 2, // scheduled
    start_time: startTime,
    duration,
    ...(timezone && { timezone }),
    settings: {
      host_video: true,
      participant_video: false,
      join_before_host: false,
      waiting_room: false,
      mute_upon_entry: true,
      approval_type: 2, // no registration
    },
  });
  return {
    meetingNumber: String(m.id),
    topic: m.topic,
    startTime: m.start_time ?? startTime,
    duration: m.duration ?? duration,
    passcode: m.password ?? '',
    hostId: m.host_id,
  };
}

export function __resetTokenCacheForTests() {
  cachedToken = null;
}
