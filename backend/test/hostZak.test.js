import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));

process.env.NODE_ENV = 'test';
process.env.ZOOM_MEETING_SDK_KEY = 'test_sdk_key';
process.env.ZOOM_MEETING_SDK_SECRET = 'test_sdk_secret';
process.env.AUTH_JWT_SECRET = 'y'.repeat(40);
process.env.AUTH_DEV_LOGIN = 'true';
process.env.ZOOM_S2S_ACCOUNT_ID = 'acc';
process.env.ZOOM_S2S_CLIENT_ID = 'cid';
process.env.ZOOM_S2S_CLIENT_SECRET = 'csecret';
const tmpMeetings = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zlc-')), 'meetings.json');
fs.writeFileSync(tmpMeetings, JSON.stringify([{
  meetingNumber: '85012345678', title: 'Demo Live Class', hostUserIds: ['teacher-1'],
  zoomHostUser: 'teacher@example.com', participantUserIds: ['student-1', 'student-2'], passcode: '',
}]));
process.env.MEETINGS_FILE = tmpMeetings;
process.env.USERS_FILE = path.join(here, '../data/users.json');

// Mock only Zoom's endpoints; let local test requests through.
const realFetch = globalThis.fetch;
const zoomCalls = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith('https://zoom.us/oauth/token')) {
    zoomCalls.push('oauth');
    return Response.json({ access_token: 'api_token', expires_in: 3600 });
  }
  if (u.startsWith('https://api.zoom.us/v2/users/me/meetings') && init?.method === 'POST') {
    const body = JSON.parse(init.body);
    zoomCalls.push('create');
    return Response.json({ id: 91122233344, topic: body.topic, start_time: body.start_time, duration: body.duration, password: 'xyz789' }, { status: 201 });
  }
  if (u.startsWith('https://api.zoom.us/v2/meetings/91122233344')) {
    return Response.json({ topic: 'Physics', password: 'xyz789', status: 'waiting' });
  }
  if (u.startsWith('https://api.zoom.us/v2/users/')) {
    zoomCalls.push(u);
    return Response.json({ token: 'zak_123' });
  }
  if (u.startsWith('https://api.zoom.us/v2/meetings/85012345678')) {
    return Response.json({ topic: 'Zoom Topic', password: 'abc123', status: 'waiting', host_id: 'h' });
  }
  if (u.startsWith('https://api.zoom.us/v2/meetings/')) {
    return Response.json({ code: 3001, message: 'Meeting does not exist' }, { status: 404 });
  }
  return realFetch(url, init);
};

const { createApp } = await import('../src/app.js');

let server;
let base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

const post = (url, body, token) =>
  fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
const login = async (userId) => (await (await post('/auth/dev-login', { userId })).json()).token;

test('teacher receives ZAK for host start', async () => {
  const token = await login('teacher-1');
  const res = await post('/zoom/signature', { meetingNumber: '85012345678', role: 1 }, token);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.role, 1);
  assert.equal(body.zak, 'zak_123');
  assert.ok(zoomCalls.some((c) => c.includes('/users/teacher%40example.com/token?type=zak')));
});

test('meeting-details uses live Zoom passcode and status', async () => {
  const token = await login('student-1');
  const res = await post('/zoom/meeting-details', { meetingNumber: '85012345678' }, token);
  const body = await res.json();
  assert.equal(body.passcode, 'abc123');
  assert.equal(body.status, 'waiting');
  assert.equal(body.title, 'Demo Live Class');
  assert.equal(body.role, 0);
});

test('OAuth token is cached between calls', () => {
  assert.equal(zoomCalls.filter((c) => c === 'oauth').length, 1);
});

test('teacher schedules a class; students see it; student cannot schedule', async () => {
  const teacher = await login('teacher-1');
  let res = await post('/zoom/meetings', { title: 'Physics', duration: 45 }, teacher);
  assert.equal(res.status, 201);
  const { meeting } = await res.json();
  assert.equal(meeting.meetingNumber, '91122233344');
  assert.equal(meeting.canHost, true);

  const student = await login('student-1');
  const list = await (await fetch(`${base}/zoom/meetings`, { headers: { Authorization: `Bearer ${student}` } })).json();
  const found = list.meetings.find((m) => m.meetingNumber === '91122233344');
  assert.ok(found);
  assert.equal(found.canHost, false);
  assert.equal(list.canSchedule, false);

  res = await post('/zoom/meetings', { title: 'Hack' }, student);
  assert.equal(res.status, 403);

  // Student can get a participant signature for the new class, but not host.
  res = await post('/zoom/signature', { meetingNumber: '91122233344', role: 0 }, student);
  assert.equal(res.status, 200);
  res = await post('/zoom/signature', { meetingNumber: '91122233344', role: 1 }, student);
  assert.equal(res.status, 403);

  // Validation
  res = await post('/zoom/meetings', { title: '', duration: 45 }, teacher);
  assert.equal((await res.json()).error.code, 'INVALID_TITLE');
  res = await post('/zoom/meetings', { title: 'X', duration: 5 }, teacher);
  assert.equal((await res.json()).error.code, 'INVALID_DURATION');
});
