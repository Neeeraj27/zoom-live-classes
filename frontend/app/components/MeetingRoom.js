'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import MeetingLoading from './MeetingLoading';
import MeetingError from './MeetingError';
import MeetingControls from './MeetingControls';
import { getMeetingDetails, getSignature, getToken } from '../services/zoomApi';
import { friendly, toFriendlyError } from '../services/zoomErrors';
import { getActiveSession } from '../services/zoomSession';

// The Zoom SDK touches window/document on import, so it must never run on the server.
const ZoomMeeting = dynamic(() => import('./ZoomMeeting'), { ssr: false });

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'Live Classes';
const ROLE_PARTICIPANT = 0;
const ROLE_HOST = 1;

/**
 * Zoom's full meeting interface (Client View) is the default everywhere: it has the
 * familiar Zoom layout — gallery, self-view, participants, chat, screen share.
 * Add ?view=component to try the compact embedded layout instead.
 */
function detectMode() {
  const override = new URLSearchParams(window.location.search).get('view');
  if (override === 'client' || override === 'component') return override;
  return 'client';
}

function browserSupported() {
  return (
    typeof window.WebAssembly === 'object' &&
    typeof window.RTCPeerConnection === 'function' &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

async function blockedMediaDevices() {
  if (!navigator.permissions?.query) return [];
  const names = ['camera', 'microphone'];
  const results = await Promise.all(
    names.map((name) => navigator.permissions.query({ name }).then((r) => r.state).catch(() => 'prompt')),
  );
  return names.filter((_, i) => results[i] === 'denied');
}

export default function MeetingRoom({ meetingId }) {
  // phase: loading | ready | joining | joined | left | ended | error
  const [phase, setPhase] = useState('loading');
  const [details, setDetails] = useState(null);
  const [role, setRole] = useState(ROLE_PARTICIPANT);
  const [mode, setMode] = useState(null);
  const [join, setJoin] = useState(null);
  const [sessionKey, setSessionKey] = useState(null);
  const [error, setError] = useState(null);
  const [connection, setConnection] = useState(null);
  const [offline, setOffline] = useState(false);
  const [blockedMedia, setBlockedMedia] = useState([]);
  const expiredRetryRef = useRef(false);

  const fail = useCallback((err) => {
    setError(toFriendlyError(err));
    setPhase('error');
    setJoin(null);
    setSessionKey(null);
  }, []);

  // 1. Environment checks + meeting details
  const loadDetails = useCallback(async () => {
    setPhase('loading');
    setError(null);
    if (!/^\d{9,11}$/.test(meetingId)) return fail({ code: 'INVALID_MEETING_ID' });
    if (!browserSupported()) return fail({ code: 'BROWSER_UNSUPPORTED' });
    if (!getToken()) return fail({ code: 'UNAUTHENTICATED' });
    try {
      const data = await getMeetingDetails(meetingId);
      setDetails(data);
      setRole(data.canHost ? ROLE_HOST : ROLE_PARTICIPANT);
      setPhase('ready');
    } catch (err) {
      fail(err);
    }
    blockedMediaDevices().then(setBlockedMedia);
    return undefined;
  }, [meetingId, fail]);

  useEffect(() => {
    setMode(detectMode());
    const params = new URLSearchParams(window.location.search);
    if (params.get('left') === '1') {
      // Returned from Client View's leaveUrl.
      window.history.replaceState(null, '', window.location.pathname);
      setPhase('left');
      return;
    }
    loadDetails();
  }, [loadDetails]);

  // Network status
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // 2. Signature → 3. init + join (inside <ZoomMeeting>)
  const startJoin = useCallback(
    async (selectedRole = role) => {
      if (!navigator.onLine) return fail({ code: 'OFFLINE' });
      setError(null);
      setConnection(null);
      setPhase('joining');
      try {
        const d = details ?? (await getMeetingDetails(meetingId));
        if (!details) setDetails(d);
        const sig = await getSignature(meetingId, selectedRole);
        setJoin({
          signature: sig.signature,
          meetingNumber: sig.meetingNumber,
          password: d.passcode,
          userName: d.user.name,
          userEmail: d.user.email,
          zak: sig.zak,
        });
        setSessionKey(`${sig.meetingNumber}:${sig.role}:${Date.now()}`);
      } catch (err) {
        fail(err);
      }
      return undefined;
    },
    [details, meetingId, role, fail],
  );

  const handleJoined = useCallback(() => {
    expiredRetryRef.current = false;
    setPhase('joined');
  }, []);

  const handleSdkError = useCallback(
    (err) => {
      const friendlyErr = toFriendlyError(err);
      // An expired signature is recoverable: fetch a fresh one once, automatically.
      if (friendlyErr.code === 3705 && !expiredRetryRef.current) {
        expiredRetryRef.current = true;
        startJoin();
        return;
      }
      fail(err);
    },
    [fail, startJoin],
  );

  const handleConnectionChange = useCallback(
    (payload) => {
      const state = payload?.state;
      setConnection(state);
      if (state === 'Closed') {
        setPhase((p) => (p === 'ended' ? p : 'left'));
        setJoin(null);
        setSessionKey(null);
      } else if (state === 'Fail') {
        fail({ code: payload?.errorCode ?? 'NETWORK_ERROR', reason: payload?.reason });
      }
    },
    [fail],
  );

  const leave = useCallback(async () => {
    const client = getActiveSession()?.client;
    try {
      await client?.leaveMeeting?.();
    } catch {
      /* already left */
    }
    setPhase('left');
    setJoin(null);
    setSessionKey(null);
  }, []);

  const endForAll = useCallback(async () => {
    const client = getActiveSession()?.client;
    try {
      await client?.endMeeting?.();
      setPhase('ended');
      setJoin(null);
      setSessionKey(null);
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  const leaveUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/meetings/${meetingId}?left=1` : '';

  const inMeeting = phase === 'joining' || phase === 'joined';
  const isHostSession = role === ROLE_HOST && inMeeting;

  return (
    <div className={`meeting-page ${inMeeting ? 'is-live' : ''}`}>
      <header className="meeting-header">
        <div className="meeting-heading">
          <Link href="/" className="brand">
            {APP_NAME}
          </Link>
          <h1 className="meeting-title">{details?.title || 'Live class'}</h1>
          {details?.user && (
            <p className="participant">
              Participant: <strong>{details.user.name}</strong>
              <span className={`badge ${role === ROLE_HOST ? 'badge-host' : ''}`}>
                {role === ROLE_HOST ? 'Host' : 'Student'}
              </span>
            </p>
          )}
        </div>
        {phase === 'joined' && mode === 'component' && (
          <MeetingControls isHost={isHostSession} onLeave={leave} onEnd={endForAll} />
        )}
      </header>

      {offline && (
        <div className="banner banner-warn" role="status">
          You are offline. {inMeeting ? 'Zoom will reconnect automatically when your connection returns.' : 'Reconnect to join the class.'}
        </div>
      )}
      {phase === 'joined' && connection === 'Reconnecting' && (
        <div className="banner banner-warn" role="status">Connection lost — reconnecting…</div>
      )}

      <main className="meeting-main">
        {phase === 'loading' && <MeetingLoading />}

        {phase === 'error' && (
          <MeetingError
            error={error}
            onRetry={error?.code === 'UNAUTHENTICATED' ? undefined : details ? () => startJoin() : loadDetails}
            signInHref={`/?next=${encodeURIComponent(`/meetings/${meetingId}`)}`}
          />
        )}

        {phase === 'ready' && details && (
          <section className="state-card prejoin">
            <h2>{details.title}</h2>
            {details.startTime && (
              <p className="muted">
                Scheduled {new Date(details.startTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            )}
            {details.status === 'waiting' && role === ROLE_PARTICIPANT && (
              <p className="muted">The teacher has not started this class yet. You can still try to join.</p>
            )}

            {details.canHost && (
              <fieldset className="role-picker">
                <legend>Join as</legend>
                <label>
                  <input type="radio" name="role" checked={role === ROLE_HOST} onChange={() => setRole(ROLE_HOST)} />
                  Host (teacher) — start the class and manage students
                </label>
                <label>
                  <input
                    type="radio"
                    name="role"
                    checked={role === ROLE_PARTICIPANT}
                    onChange={() => setRole(ROLE_PARTICIPANT)}
                  />
                  Participant — join without host controls
                </label>
              </fieldset>
            )}

            {blockedMedia.length > 0 && (
              <div className="banner banner-warn inline" role="alert">
                {friendly('MEDIA_PERMISSION_DENIED').message} (Blocked: {blockedMedia.join(' and ')}.)
              </div>
            )}

            <button type="button" className="btn btn-primary btn-lg" onClick={() => startJoin()}>
              {role === ROLE_HOST ? 'Start class' : 'Join class'}
            </button>
            <p className="muted small">
              Your browser will ask for camera and microphone access. You can turn them on or off anytime in the meeting.
            </p>
          </section>
        )}

        {(phase === 'left' || phase === 'ended') && (
          <section className="state-card">
            <h2>{phase === 'ended' ? 'Class ended' : 'You left the class'}</h2>
            <p className="muted">
              {phase === 'ended' ? 'The class has been ended for everyone.' : 'You can rejoin while the class is still running.'}
            </p>
            <div className="state-actions">
              {phase === 'left' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => (details ? startJoin() : loadDetails())}
                >
                  Rejoin
                </button>
              )}
              <Link className="btn btn-ghost" href="/">
                Back to classes
              </Link>
            </div>
          </section>
        )}

        {inMeeting && join && sessionKey && mode && (
          <div className="meeting-stage">
            {phase === 'joining' && (
              <div className="stage-overlay">
                <MeetingLoading message={role === ROLE_HOST ? 'Starting class…' : 'Joining class…'} />
              </div>
            )}
            <ZoomMeeting
              mode={mode}
              sessionKey={sessionKey}
              join={join}
              leaveUrl={leaveUrl}
              onJoined={handleJoined}
              onError={handleSdkError}
              onConnectionChange={handleConnectionChange}
            />
          </div>
        )}
        {phase === 'joining' && !join && <MeetingLoading message="Preparing your session…" />}
      </main>
    </div>
  );
}

