'use client';

import { useEffect, useRef } from 'react';
import {
  acquireSession,
  releaseSession,
  startClientView,
  startComponentView,
  hideClientViewOverlay,
  getActiveSession,
} from '../services/zoomSession';

/** Video area sized to the container at 16:9, clamped for small and very large screens. */
function computeVideoSize(el) {
  const width = Math.max(280, Math.min(el?.clientWidth || 960, 1280));
  return { width, height: Math.round((width * 9) / 16) };
}

/**
 * Mounts the Zoom Meeting SDK and joins the meeting.
 * Client-only: rendered through next/dynamic with { ssr: false }.
 *
 * Props:
 *  - mode: 'component' (desktop, embedded) | 'client' (mobile, full page)
 *  - sessionKey: changes to force a fresh join (e.g. on retry)
 *  - join: { signature, meetingNumber, password, userName, userEmail, zak }
 *  - leaveUrl: where Client View navigates after leaving
 *  - onJoined(), onError(err), onConnectionChange({ state })
 */
export default function ZoomMeeting({ mode, sessionKey, join, leaveUrl, onJoined, onError, onConnectionChange }) {
  const rootRef = useRef(null);
  const handlersRef = useRef({});
  handlersRef.current = { onJoined, onError, onConnectionChange };

  useEffect(() => {
    let active = true;
    const promise = acquireSession(sessionKey, handlersRef, (session) =>
      mode === 'client'
        ? startClientView(session, { join, leaveUrl })
        : startComponentView(session, {
            root: rootRef.current,
            join,
            videoSize: computeVideoSize(rootRef.current),
          }),
    );

    promise.then(
      () => active && handlersRef.current.onJoined?.(),
      (err) => {
        if (!active) return;
        if (mode === 'client') hideClientViewOverlay();
        handlersRef.current.onError?.(err);
      },
    );

    return () => {
      active = false;
      releaseSession(sessionKey);
    };
    // `join` is fixed for a given sessionKey; re-running on identity changes would re-join.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, mode]);

  // Keep the embedded video sized to the container on resize / rotation.
  useEffect(() => {
    if (mode !== 'component' || typeof ResizeObserver === 'undefined') return undefined;
    const el = rootRef.current;
    let timer;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const session = getActiveSession();
        try {
          session?.client?.updateVideoOptions?.({ viewSizes: { default: computeVideoSize(el) } });
        } catch {
          /* not joined yet */
        }
      }, 200);
    });
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [mode]);

  if (mode === 'client') return null; // Client View renders its own full-page UI.

  return <div ref={rootRef} className="zoom-root" aria-label="Zoom meeting" />;
}
