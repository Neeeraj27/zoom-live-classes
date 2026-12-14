/**
 * Owns the single Zoom SDK session on the page.
 *
 * - Prevents duplicate init/join (React Strict Mode mounts effects twice in dev,
 *   and the SDK supports only one meeting per page).
 * - Defers teardown briefly so a Strict Mode unmount → remount reuses the same session.
 * - Leaves the meeting and destroys the Component View client on real unmount.
 *
 * Only imported from client components; the SDK itself is loaded with dynamic import().
 */

let current = null; // { key, kind, sdk, client, promise, destroyTimer, handlers }

const TEARDOWN_DELAY_MS = 250;

// Optional self-hosted SDK assets (run `npm run zoom:assets`), e.g. "/zoom-sdk"
// — a folder containing lib/ and ui/ exactly as in node_modules/@zoom/meetingsdk/dist.
// Useful on school/office networks that block source.zoom.us. Empty = Zoom's CDN.
const ASSET_BASE = (process.env.NEXT_PUBLIC_ZOOM_ASSET_PATH || '').replace(/\/$/, '');
const ASSET_URL = ASSET_BASE && typeof window !== 'undefined' ? new URL(ASSET_BASE, window.location.origin).href : ASSET_BASE;

/** Some SDK calls resolve with an ExecutedFailure instead of rejecting. */
function ensureOk(result, fallbackCode) {
  if (result && typeof result === 'object' && (result.reason || result.errorCode)) {
    throw { code: result.errorCode ?? fallbackCode, ...result };
  }
  return result;
}

async function teardown(session) {
  if (!session) return;
  clearTimeout(session.destroyTimer);
  if (session.kind === 'component' && session.sdk) {
    try {
      await Promise.race([
        Promise.resolve(session.client?.leaveMeeting?.()).catch(() => {}),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch {
      /* not in a meeting */
    }
    try {
      session.sdk.destroyClient();
    } catch {
      /* already destroyed */
    }
  }
  // Client View cannot be torn down in place; the page navigates to leaveUrl instead.
}

/**
 * Starts (or reuses) the session for `key`. `handlersRef` is a React ref whose
 * `.current` holds the latest event callbacks, so remounted components keep receiving events.
 */
export function acquireSession(key, handlersRef, start) {
  if (current && current.key === key) {
    clearTimeout(current.destroyTimer);
    current.destroyTimer = null;
    current.handlers = handlersRef;
    return current.promise;
  }
  if (current) {
    const old = current;
    current = null;
    teardown(old);
  }
  const session = { key, handlers: handlersRef, destroyTimer: null };
  current = session;
  session.promise = start(session);
  // Drop a failed session so "Try again" can start fresh.
  session.promise.catch(() => {
    if (current === session) {
      current = null;
      teardown(session);
    }
  });
  return session.promise;
}

export function releaseSession(key) {
  if (!current || current.key !== key) return;
  const session = current;
  session.destroyTimer = setTimeout(() => {
    if (current === session) current = null;
    teardown(session);
  }, TEARDOWN_DELAY_MS);
}

export function getActiveSession() {
  return current;
}

const emit = (session, name, payload) => session.handlers?.current?.[name]?.(payload);

// ── Component View (desktop) ──────────────────────────────────────────────
export async function startComponentView(session, { root, join, videoSize }) {
  let ZoomMtgEmbedded;
  try {
    const mod = await import('@zoom/meetingsdk/embedded');
    ZoomMtgEmbedded = mod.default ?? mod;
  } catch (err) {
    throw { code: 'SDK_LOAD_FAILED', reason: err?.message };
  }

  const reqs = ZoomMtgEmbedded.checkSystemRequirements?.();
  if (reqs && reqs.audio === false && reqs.video === false) {
    throw { code: 'BROWSER_UNSUPPORTED' };
  }

  const client = ZoomMtgEmbedded.createClient();
  Object.assign(session, { kind: 'component', sdk: ZoomMtgEmbedded, client });

  try {
    ensureOk(
      await client.init({
        zoomAppRoot: root,
        ...(ASSET_URL && { assetPath: `${ASSET_URL}/lib/av` }),
        language: 'en-US',
        patchJsMedia: true,
        leaveOnPageUnload: true,
        customize: {
          video: {
            isResizable: true,
            viewSizes: { default: videoSize, ribbon: { width: 300, height: Math.round(videoSize.height) } },
          },
          meetingInfo: ['topic', 'host', 'mn', 'participant', 'dc'],
        },
      }),
      'SDK_INIT_FAILED',
    );
  } catch (err) {
    throw { code: 'SDK_INIT_FAILED', ...(typeof err === 'object' ? err : { reason: String(err) }) };
  }

  client.on('connection-change', (payload) => emit(session, 'onConnectionChange', payload));

  ensureOk(
    await client.join({
      signature: join.signature,
      meetingNumber: join.meetingNumber,
      password: join.password || '',
      userName: join.userName,
      userEmail: join.userEmail || undefined,
      zak: join.zak || undefined,
    }),
    3000,
  );
  return { kind: 'component' };
}

// ── Client View (mobile / full-page fallback) ───────────────────────────────
const STATUS = { 1: 'Connecting', 2: 'Connected', 3: 'Closed', 4: 'Reconnecting' };

export async function startClientView(session, { join, leaveUrl }) {
  let ZoomMtg;
  try {
    ({ ZoomMtg } = await import('@zoom/meetingsdk'));
  } catch (err) {
    throw { code: 'SDK_LOAD_FAILED', reason: err?.message };
  }
  Object.assign(session, { kind: 'client', sdk: ZoomMtg, client: ZoomMtg });

  // The SDK derives its ui/ folder (stylesheet, UI chunks) from the parent of this lib path.
  if (ASSET_URL) ZoomMtg.setZoomJSLib(`${ASSET_URL}/lib`, '/av');
  ZoomMtg.preLoadWasm();
  ZoomMtg.prepareWebSDK();

  await new Promise((resolve, reject) => {
    ZoomMtg.init({
      leaveUrl,
      patchJsMedia: true,
      leaveOnPageUnload: true,
      disableInvite: true,
      isShowJoiningErrorDialog: false,
      // Gallery view needs SharedArrayBuffer (cross-origin isolation headers on /meetings/*).
      ...(typeof window !== 'undefined' && window.crossOriginIsolated && { defaultView: 'gallery' }),
      success: resolve,
      error: (err) => reject({ code: 'SDK_INIT_FAILED', ...err }),
    });
  });

  ZoomMtg.inMeetingServiceListener('onMeetingStatus', (data) => {
    emit(session, 'onConnectionChange', { state: STATUS[data?.meetingStatus] ?? 'Unknown' });
  });

  await new Promise((resolve, reject) => {
    ZoomMtg.join({
      signature: join.signature,
      meetingNumber: join.meetingNumber,
      passWord: join.password || '',
      userName: join.userName,
      userEmail: join.userEmail || undefined,
      zak: join.zak || undefined,
      success: resolve,
      error: reject,
    });
  });
  return { kind: 'client' };
}

/** Hides the full-page Client View overlay so our own error screen is visible. */
export function hideClientViewOverlay() {
  const root = document.getElementById('zmmtg-root');
  if (root) root.style.display = 'none';
}
