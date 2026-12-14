/**
 * Maps backend error codes, Zoom SDK error codes and browser problems to friendly messages.
 * Zoom codes: https://developers.zoom.us/docs/meeting-sdk/web/error-codes/
 */

const MESSAGES = {
  // Backend / app
  UNAUTHENTICATED: { title: 'Please sign in', message: 'Sign in to join this class.', action: 'signin' },
  MEETING_ACCESS_DENIED: { title: 'No access to this class', message: 'You are not enrolled in this class. Contact your teacher if this is a mistake.' },
  UNAUTHORIZED_HOST: { title: 'Host access denied', message: 'Only the class teacher can start this class as host. You can still join as a student.' },
  MEETING_NOT_FOUND: { title: 'Class not found', message: 'We could not find this class. Please check the link or meeting ID.' },
  INVALID_MEETING_ID: { title: 'Invalid meeting ID', message: 'The meeting ID should be 9 to 11 digits.' },
  RATE_LIMITED: { title: 'Too many attempts', message: 'Please wait a minute before trying again.', retry: true },
  HOST_START_NOT_CONFIGURED: { title: 'Host start not set up', message: 'Starting this class as host is not configured yet. Please contact support.' },
  ZOOM_API_NOT_CONFIGURED: { title: 'Host start not set up', message: 'Starting this class as host is not configured yet. Please contact support.' },
  ZAK_UNAVAILABLE: { title: 'Could not start class', message: 'Zoom did not grant host permissions. Please try again in a moment.', retry: true },
  ZOOM_API_ERROR: { title: 'Zoom is not responding', message: 'Zoom returned an error. Please try again.', retry: true },
  ZOOM_API_UNREACHABLE: { title: 'Zoom is not responding', message: 'Zoom could not be reached. Please try again.', retry: true },
  ZOOM_API_AUTH_FAILED: { title: 'Zoom configuration error', message: 'The server could not connect to Zoom. Please contact support.' },
  TEACHER_ONLY: { title: 'Teachers only', message: 'Only teachers can schedule classes.' },
  INVALID_TITLE: { title: 'Check the title', message: 'Class title must be 1 to 200 characters.' },
  INVALID_DURATION: { title: 'Check the duration', message: 'Duration must be 15 to 300 minutes.' },
  INVALID_START_TIME: { title: 'Check the start time', message: 'Start time is not a valid date.' },
  ZOOM_API_SCOPE_MISSING: { title: 'Zoom app missing a scope', message: 'Add the scopes meeting:write:meeting:admin, meeting:read:meeting:admin and user:read:token:admin to the Server-to-Server app, then activate it again.' },
  NETWORK_ERROR: { title: 'Connection problem', message: 'Could not reach the server. Check your internet connection and try again.', retry: true },
  OFFLINE: { title: 'You are offline', message: 'Reconnect to the internet to join the class.', retry: true },

  // Client-side
  BROWSER_UNSUPPORTED: { title: 'Browser not supported', message: 'Please use the latest Chrome, Edge or Safari to join live classes.' },
  SDK_LOAD_FAILED: { title: 'Could not load the meeting', message: 'The meeting software failed to load. Check your connection and reload the page.', retry: true },
  SDK_INIT_FAILED: { title: 'Could not start the meeting', message: 'The meeting could not be initialised. Reload the page and try again.', retry: true },
  MEDIA_PERMISSION_DENIED: { title: 'Camera or microphone blocked', message: 'Allow camera and microphone access in your browser settings (click the lock icon in the address bar), then rejoin.' },

  // Zoom SDK (numeric codes)
  '-3000': { title: 'Could not reach Zoom', message: 'Your network could not connect to Zoom. Check your internet connection or firewall and try again.', retry: true },
  1: { title: 'Could not join', message: 'Something went wrong while joining. Please try again.', retry: true },
  3000: { title: 'Could not join', message: 'Zoom could not join the class. Please try again.', retry: true },
  3001: { title: 'Class not found', message: 'This Zoom meeting does not exist or has expired.' },
  3004: { title: 'Incorrect meeting passcode', message: 'The meeting passcode is incorrect. Ask your teacher to check the class settings.' },
  3008: { title: 'Class has not started yet', message: 'Your teacher has not started this class yet. We will keep trying, or tap Try again.', retry: true, autoRetrySeconds: 30 },
  3009: { title: 'Removed from class', message: 'You were removed from this class by the host.' },
  3099: { title: 'Registration required', message: 'This class requires registration. Please contact your teacher.' },
  3100: { title: 'Sign-in required', message: 'This class only allows signed-in Zoom users. Please contact your teacher.' },
  3603: { title: 'Web join disabled', message: 'Joining from the browser is disabled for this class. Ask your teacher to enable it.' },
  3610: { title: 'Class not found', message: 'This Zoom meeting does not exist.' },
  3705: { title: 'Session expired', message: 'Your join session expired. Tap Try again to refresh it.', retry: true },
  3706: { title: 'Invalid meeting ID', message: 'The meeting ID is not valid.' },
  3707: { title: 'Invalid meeting ID', message: 'The meeting ID is not valid.' },
  3708: { title: 'Incorrect role', message: 'You cannot join this class with the selected role.' },
  3709: { title: 'Host not found', message: 'The teacher account for this class could not be found.' },
  3711: { title: 'Host is in another class', message: 'This teacher account is already hosting another class. End that class first.' },
  3712: { title: 'Could not verify session', message: 'Your join session could not be verified. Reload the page and try again.', retry: true },
  3713: { title: 'No permission', message: 'You do not have permission to join this class.' },
};

const DEFAULT = { title: 'Something went wrong', message: 'Could not join the class. Please try again.', retry: true };

/** Extracts a numeric/string code from SDK rejections (shape varies between versions). */
function extractCode(err) {
  if (!err) return null;
  if (err.code && typeof err.code === 'string') return err.code; // ApiError or our own
  const reasonText = String(err.reason ?? err.errorMessage ?? '');
  if (/cdn|asset|js_media|wasm|failed to load/i.test(reasonText)) return 'SDK_LOAD_FAILED';
  if (err.code) return err.code;
  const numeric = err.errorCode ?? err.error?.errorCode ?? err.result?.errorCode;
  if (numeric !== undefined && numeric !== null) return Number(numeric);
  const reason = String(err.reason ?? err.errorMessage ?? err.message ?? '');
  if (/cdn|asset|js_media|wasm|failed to load|load.*fail/i.test(reason)) return 'SDK_LOAD_FAILED';
  if (/signature.*expired|expired.*signature/i.test(reason)) return 3705;
  if (/signature/i.test(reason)) return 3712;
  if (/not (been )?start/i.test(reason)) return 3008;
  if (/password|passcode/i.test(reason)) return 3004;
  if (/permission|NotAllowedError/i.test(reason)) return 'MEDIA_PERMISSION_DENIED';
  return null;
}

export function toFriendlyError(err) {
  const code = extractCode(err);
  const entry = (code !== null && MESSAGES[code]) || DEFAULT;
  const detail = err?.details || err?.reason || err?.errorMessage || (entry === DEFAULT ? err?.message : undefined);
  return { code: code ?? 'UNKNOWN', ...entry, detail: typeof detail === 'string' ? detail : undefined };
}

export const friendly = (code) => toFriendlyError({ code });
