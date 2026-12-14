/**
 * Browser-side client for the Express backend.
 * Only public values ever reach the frontend: signatures are generated server-side.
 */

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const TOKEN_KEY = 'lc_access_token';
const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// ── Auth token storage (stub — swap for Acadza's real session handling) ──
export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
export function setToken(token) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable (private mode) — token lives for this page only */
  }
}
export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getToken();
    if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ApiError(
      0,
      offline ? 'OFFLINE' : 'NETWORK_ERROR',
      err?.name === 'TimeoutError' ? 'The server took too long to respond.' : 'Could not reach the server.',
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) clearToken();
    throw new ApiError(
      res.status,
      data?.error?.code || `HTTP_${res.status}`,
      data?.error?.message || 'Request failed.',
      data?.error?.details,
    );
  }
  return data;
}

// ── Auth (dev stub) ──
export const getDevUsers = () => request('/api/auth/dev-users', { auth: false });
export async function devLogin(userId) {
  const data = await request('/api/auth/dev-login', { method: 'POST', body: { userId }, auth: false });
  setToken(data.token);
  return data.user;
}
export const getMe = () => request('/api/auth/me');

// ── Zoom ──
export const getHealth = () => request('/api/health', { auth: false });

export const getMeetingDetails = (meetingNumber) =>
  request('/api/zoom/meeting-details', { method: 'POST', body: { meetingNumber } });

export const getSignature = (meetingNumber, role) =>
  request('/api/zoom/signature', { method: 'POST', body: { meetingNumber, role } });

export const listMeetings = () => request('/api/zoom/meetings');

/** Teacher only. startTime: ISO string (optional, defaults to now); duration in minutes. */
export const scheduleMeeting = ({ title, startTime, duration }) =>
  request('/api/zoom/meetings', { method: 'POST', body: { title, startTime, duration } });
