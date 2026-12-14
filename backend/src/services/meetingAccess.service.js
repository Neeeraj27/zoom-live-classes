import config from '../config/index.js';
import { readJsonFile, writeJsonFile } from './dataStore.js';
import { forbidden, notFound } from '../utils/AppError.js';
import { ROLE_HOST, ROLE_PARTICIPANT } from '../utils/validators.js';

/**
 * Meeting access registry. Each class meeting lists who may host it and who may attend.
 *
 * {
 *   "meetingNumber": "85012345678",
 *   "title": "JEE Maths – Live Class",
 *   "hostUserIds": ["teacher-1"],          // app user ids allowed to join as host (role 1)
 *   "zoomHostUser": "teacher@acadza.com",  // Zoom user (email/id) that owns the meeting → ZAK
 *   "participantUserIds": ["student-1"],   // or "*" for every signed-in user
 *   "passcode": ""                          // optional fallback when the Zoom API is not configured
 * }
 */

function findMeeting(meetingNumber) {
  const meetings = readJsonFile(config.data.meetingsFile);
  return meetings.find((m) => String(m.meetingNumber) === meetingNumber) ?? null;
}

const listIncludes = (list, userId) => list === '*' || (Array.isArray(list) && list.includes(userId));

/**
 * Returns the meeting record and the highest role this user may use.
 * Throws 404 for unknown meetings and 403 when the user has no access.
 */
export function resolveAccess(meetingNumber, user) {
  const meeting = findMeeting(meetingNumber);
  if (!meeting) {
    throw notFound('MEETING_NOT_FOUND', 'This class was not found. Please check the meeting link.');
  }

  const canHost = listIncludes(meeting.hostUserIds, user.id);
  const canAttend = canHost || listIncludes(meeting.participantUserIds, user.id);
  if (!canAttend) {
    throw forbidden('MEETING_ACCESS_DENIED', 'You are not enrolled in this class.');
  }

  return { meeting, maxRole: canHost ? ROLE_HOST : ROLE_PARTICIPANT };
}

/** Enforces that the requested role is allowed for this user. */
export function assertRoleAllowed(requestedRole, maxRole) {
  if (requestedRole === ROLE_HOST && maxRole !== ROLE_HOST) {
    throw forbidden('UNAUTHORIZED_HOST', 'Only the class teacher can join as host.');
  }
}

/** Classes this user can see, newest first, with the role they would join as. */
export function listMeetingsForUser(user) {
  const meetings = readJsonFile(config.data.meetingsFile);
  return meetings
    .map((m) => {
      const canHost = listIncludes(m.hostUserIds, user.id);
      const canAttend = canHost || listIncludes(m.participantUserIds, user.id);
      if (!canAttend) return null;
      return {
        meetingNumber: String(m.meetingNumber),
        title: m.title,
        startTime: m.startTime ?? null,
        duration: m.duration ?? null,
        canHost,
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.startTime ?? '').localeCompare(String(a.startTime ?? '')));
}

export function addMeeting(record) {
  const meetings = readJsonFile(config.data.meetingsFile);
  const next = meetings.filter((m) => String(m.meetingNumber) !== record.meetingNumber);
  next.push(record);
  writeJsonFile(config.data.meetingsFile, next);
}
