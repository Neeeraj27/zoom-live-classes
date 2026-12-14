import config, { isS2sConfigured } from '../config/index.js';
import { parseMeetingNumber, parseRole, ROLE_HOST } from '../utils/validators.js';
import { badRequest, forbidden, notFound, serviceUnavailable } from '../utils/AppError.js';
import {
  resolveAccess,
  assertRoleAllowed,
  listMeetingsForUser,
  addMeeting,
} from '../services/meetingAccess.service.js';
import { generateMeetingSignature } from '../services/zoomSignature.service.js';
import { createMeeting, getMeeting, getZakToken } from '../services/zoomApi.service.js';

/**
 * POST /api/zoom/meeting-details
 * Body: { meetingNumber }
 * Returns what the page needs to render and join — never any Zoom credentials.
 */
export async function getMeetingDetails(req, res) {
  const meetingNumber = parseMeetingNumber(req.body?.meetingNumber);
  const { meeting, maxRole } = resolveAccess(meetingNumber, req.user);

  let live = null;
  if (isS2sConfigured()) {
    live = await getMeeting(meetingNumber);
    if (!live) {
      throw notFound('MEETING_NOT_FOUND', 'This Zoom meeting does not exist or has expired.');
    }
  }

  res.json({
    meetingNumber,
    title: meeting.title || live?.topic || 'Live class',
    startTime: live?.startTime ?? meeting.startTime ?? null,
    duration: live?.duration ?? null,
    timezone: live?.timezone ?? null,
    status: live?.status ?? null,
    // The passcode is required by the SDK to join; only returned to authorized users.
    passcode: live?.passcode ?? meeting.passcode ?? '',
    role: maxRole,
    canHost: maxRole === ROLE_HOST,
    user: { id: req.user.id, name: req.user.name, email: req.user.email },
  });
}

/**
 * POST /api/zoom/signature
 * Body: { meetingNumber, role }
 * Returns { signature, sdkKey, meetingNumber, role, zak?, expiresAt }.
 */
export async function createSignature(req, res) {
  const meetingNumber = parseMeetingNumber(req.body?.meetingNumber);
  const role = parseRole(req.body?.role);

  const { meeting, maxRole } = resolveAccess(meetingNumber, req.user);
  assertRoleAllowed(role, maxRole);

  // Starting a meeting as host requires the host's ZAK token.
  let zak;
  if (role === ROLE_HOST) {
    if (!isS2sConfigured() || !meeting.zoomHostUser) {
      throw serviceUnavailable(
        'HOST_START_NOT_CONFIGURED',
        'Starting this class as host is not set up yet. Please contact support.',
      );
    }
    zak = await getZakToken(meeting.zoomHostUser);
  }

  const { signature, expiresAt } = generateMeetingSignature({ meetingNumber, role });

  res.set('Cache-Control', 'no-store');
  res.json({
    signature,
    sdkKey: config.zoom.sdkKey, // public Client ID — safe to share; the secret never is
    meetingNumber,
    role,
    expiresAt,
    ...(zak && { zak }),
  });
}

/** GET /api/zoom/meetings — classes the signed-in user can join or host. */
export function listMeetings(req, res) {
  res.json({ meetings: listMeetingsForUser(req.user), canSchedule: req.user.role === 'teacher' });
}

/**
 * POST /api/zoom/meetings — teacher schedules a class.
 * Body: { title, startTime?: ISO string, duration?: minutes }
 * Creates the Zoom meeting via the REST API and registers it with this teacher as host
 * and every signed-in student as participant.
 */
export async function scheduleMeeting(req, res) {
  if (req.user.role !== 'teacher') {
    throw forbidden('TEACHER_ONLY', 'Only teachers can schedule classes.');
  }
  if (!isS2sConfigured()) {
    throw serviceUnavailable('ZOOM_API_NOT_CONFIGURED', 'Scheduling needs the Zoom Server-to-Server app (ZOOM_S2S_*).');
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (title.length < 1 || title.length > 200) {
    throw badRequest('INVALID_TITLE', 'Class title must be 1 to 200 characters.');
  }
  const duration = Number(req.body?.duration ?? 60);
  if (!Number.isInteger(duration) || duration < 15 || duration > 300) {
    throw badRequest('INVALID_DURATION', 'Duration must be 15 to 300 minutes.');
  }
  let start = req.body?.startTime ? new Date(req.body.startTime) : new Date();
  if (Number.isNaN(start.getTime())) throw badRequest('INVALID_START_TIME', 'Start time is not a valid date.');
  if (start.getTime() < Date.now() - 5 * 60 * 1000) start = new Date();
  const startTime = start.toISOString().replace(/\.\d{3}Z$/, 'Z');

  const hostUser = config.zoom.defaultHostUser;
  const created = await createMeeting(hostUser, { topic: title, startTime, duration });

  const record = {
    meetingNumber: created.meetingNumber,
    title,
    startTime: created.startTime,
    duration: created.duration,
    hostUserIds: [req.user.id],
    zoomHostUser: hostUser,
    participantUserIds: '*',
    passcode: created.passcode,
    createdBy: req.user.id,
    createdAt: new Date().toISOString(),
  };
  addMeeting(record);

  res.status(201).json({
    meeting: {
      meetingNumber: record.meetingNumber,
      title,
      startTime: record.startTime,
      duration: record.duration,
      canHost: true,
    },
  });
}
