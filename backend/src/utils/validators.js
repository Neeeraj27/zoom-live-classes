import { badRequest } from './AppError.js';

export const ROLE_PARTICIPANT = 0;
export const ROLE_HOST = 1;

/** Zoom meeting numbers are 9–11 digits; accept spaces/dashes as typed by users. */
export function parseMeetingNumber(value) {
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string') {
    throw badRequest('INVALID_MEETING_ID', 'Meeting ID is required.');
  }
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{9,11}$/.test(digits)) {
    throw badRequest('INVALID_MEETING_ID', 'Meeting ID must be 9 to 11 digits.');
  }
  return digits;
}

export function parseRole(value) {
  const role = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (role !== ROLE_PARTICIPANT && role !== ROLE_HOST) {
    throw badRequest('INVALID_ROLE', 'Role must be 0 (participant) or 1 (host).');
  }
  return role;
}
