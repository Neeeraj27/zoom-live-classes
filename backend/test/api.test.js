import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));

// Configure before the app (and its config module) is imported.
process.env.NODE_ENV = 'test';
process.env.ZOOM_MEETING_SDK_KEY = 'test_sdk_key';
process.env.ZOOM_MEETING_SDK_SECRET = 'test_sdk_secret';
process.env.AUTH_JWT_SECRET = 'x'.repeat(40);
process.env.AUTH_DEV_LOGIN = 'true';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.ZOOM_S2S_ACCOUNT_ID = '';
const tmpMeetings = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zlc-')), 'meetings.json');
fs.writeFileSync(tmpMeetings, JSON.stringify([{
  meetingNumber: '85012345678', title: 'Demo Live Class', hostUserIds: ['teacher-1'],
  zoomHostUser: 'teacher@example.com', participantUserIds: ['student-1', 'student-2'], passcode: '',
}]));
process.env.MEETINGS_FILE = tmpMeetings;
process.env.USERS_FILE = path.join(here, '../data/users.json');

const { createApp } = await import('../src/app.js');
const { verifyHS256 } = await import('../src/utils/jwt.js');

let server;
let base;

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

const post = (url, body, token, headers = {}) =>
  fetch(base + url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

async function login(userId) {
  const res = await post('/auth/dev-login', { userId });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}

const MEETING = '85012345678';

test('GET /health returns ok', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.zoom.sdkConfigured, true);
  assert.equal(JSON.stringify(body).includes('test_sdk_secret'), false);
});

test('signature requires authentication', async () => {
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 0 });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.code, 'UNAUTHENTICATED');
});

test('tampered token is rejected', async () => {
  const token = await login('student-1');
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 0 }, token.slice(0, -2) + 'aa');
  assert.equal(res.status, 401);
});

test('student gets a valid participant signature in Zoom JWT format', async () => {
  const token = await login('student-1');
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 0 }, token);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.sdkKey, 'test_sdk_key');
  assert.equal(body.meetingNumber, MEETING);
  assert.equal(body.role, 0);
  assert.equal(body.zak, undefined);
  assert.equal(JSON.stringify(body).includes('test_sdk_secret'), false);

  const p = verifyHS256(body.signature, 'test_sdk_secret');
  assert.equal(p.appKey, 'test_sdk_key');
  assert.equal(p.sdkKey, undefined);
  assert.equal(p.mn, MEETING);
  assert.equal(p.role, 0);
  assert.equal(p.exp, p.tokenExp);
  assert.ok(p.exp - p.iat >= 1800 && p.exp - p.iat <= 172800);
});

test('student cannot join as host', async () => {
  const token = await login('student-1');
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 1 }, token);
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, 'UNAUTHORIZED_HOST');
});

test('non-enrolled user is denied', async () => {
  const token = await login('outsider-1');
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 0 }, token);
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, 'MEETING_ACCESS_DENIED');
});

test('teacher host start reports missing Zoom API config clearly', async () => {
  const token = await login('teacher-1');
  const res = await post('/zoom/signature', { meetingNumber: MEETING, role: 1 }, token);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, 'HOST_START_NOT_CONFIGURED');
});

test('validates meeting number and role', async () => {
  const token = await login('student-1');
  let res = await post('/zoom/signature', { meetingNumber: 'abc', role: 0 }, token);
  assert.equal((await res.json()).error.code, 'INVALID_MEETING_ID');
  res = await post('/zoom/signature', { meetingNumber: MEETING, role: 5 }, token);
  assert.equal((await res.json()).error.code, 'INVALID_ROLE');
  res = await post('/zoom/signature', { meetingNumber: '999 999 9999', role: 0 }, token);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, 'MEETING_NOT_FOUND');
});

test('malformed JSON returns 400', async () => {
  const token = await login('student-1');
  const res = await post('/zoom/signature', '{bad', token);
  assert.equal(res.status, 400);
});

test('meeting-details returns title, role and user without secrets', async () => {
  const token = await login('teacher-1');
  const res = await post('/zoom/meeting-details', { meetingNumber: '850 1234 5678' }, token);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.title, 'Demo Live Class');
  assert.equal(body.role, 1);
  assert.equal(body.canHost, true);
  assert.equal(body.user.name, 'Demo Teacher');
  assert.equal(JSON.stringify(body).includes('test_sdk_secret'), false);
});

test('CORS blocks unknown origins', async () => {
  const res = await fetch(`${base}/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
  const ok = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:3000' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:3000');
});

test('signature endpoint is rate limited per user', async () => {
  const token = await login('student-2');
  let last;
  for (let i = 0; i < 11; i += 1) {
    last = await post('/zoom/signature', { meetingNumber: MEETING, role: 0 }, token);
  }
  assert.equal(last.status, 429);
});
