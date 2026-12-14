import config from '../config/index.js';
import { signHS256 } from '../utils/jwt.js';

/**
 * Generates a Meeting SDK JWT as documented at
 * https://developers.zoom.us/docs/meeting-sdk/auth/
 *
 * Payload: appKey, mn, role, iat, exp, tokenExp (exp === tokenExp).
 * The old `sdkKey` claim is deprecated since Web SDK v5 and intentionally omitted.
 */
export function generateMeetingSignature({ meetingNumber, role }) {
  const { sdkKey, sdkSecret, signatureTtlSeconds } = config.zoom;

  // Back-date iat slightly to tolerate small clock drift between server and Zoom.
  const iat = Math.floor(Date.now() / 1000) - 30;
  const exp = iat + signatureTtlSeconds;

  const payload = {
    appKey: sdkKey,
    mn: String(meetingNumber),
    role,
    iat,
    exp,
    tokenExp: exp,
  };

  return {
    signature: signHS256(payload, sdkSecret),
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}
