'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { listMeetings, scheduleMeeting } from '../services/zoomApi';
import { toFriendlyError } from '../services/zoomErrors';

/** "YYYY-MM-DDTHH:mm" in local time, for <input type="datetime-local">. */
function localInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const formatWhen = (iso) =>
  iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Anytime';

/**
 * Lists the classes the user can open. Teachers also get a form that creates the
 * Zoom meeting through the backend (Zoom REST API) and adds it to the list.
 */
export default function ClassList() {
  const [meetings, setMeetings] = useState(null);
  const [canSchedule, setCanSchedule] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [title, setTitle] = useState('');
  const [startAt, setStartAt] = useState(() => localInputValue(new Date()));
  const [duration, setDuration] = useState(60);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await listMeetings();
      setMeetings(data.meetings);
      setCanSchedule(data.canSchedule);
      setLoadError(null);
    } catch (err) {
      setLoadError(toFriendlyError(err));
      setMeetings([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    setCreated(null);
    try {
      const { meeting } = await scheduleMeeting({
        title: title.trim(),
        startTime: startAt ? new Date(startAt).toISOString() : undefined,
        duration: Number(duration),
      });
      setCreated(meeting);
      setTitle('');
      await load();
    } catch (err) {
      setFormError(toFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {canSchedule && (
        <section className="state-card prejoin">
          <h2>Schedule a class</h2>
          <p className="muted small" style={{ textAlign: 'center' }}>
            Creates the Zoom meeting for you. Every enrolled student will see it in their class list.
          </p>
          <form onSubmit={submit} className="form">
            <label htmlFor="title">Class title</label>
            <input
              id="title"
              required
              maxLength={200}
              placeholder="e.g. JEE Maths – Limits"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <label htmlFor="start">Starts at</label>
            <input id="start" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            <label htmlFor="duration">Duration (minutes)</label>
            <input
              id="duration"
              type="number"
              min={15}
              max={300}
              step={5}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
            <button className="btn btn-primary" type="submit" disabled={busy || !title.trim()}>
              {busy ? 'Creating class on Zoom…' : 'Schedule class'}
            </button>
          </form>
          {created && (
            <p className="banner inline" role="status" style={{ background: 'rgba(61,86,240,0.08)', borderColor: 'rgba(61,86,240,0.3)', color: 'var(--blue-deep)' }}>
              “{created.title}” is ready (ID {created.meetingNumber}).{' '}
              <Link href={`/meetings/${created.meetingNumber}`}>Start it now →</Link>
            </p>
          )}
          {formError && (
            <p className="banner banner-warn inline" role="alert">
              <strong>{formError.title}.</strong> {formError.message}
              {formError.detail && <><br /><small>{formError.detail}</small></>}
            </p>
          )}
        </section>
      )}

      <section className="state-card prejoin">
        <h2>Your classes</h2>
        {meetings === null && <p className="muted" style={{ textAlign: 'center' }}>Loading…</p>}
        {loadError && (
          <p className="banner banner-warn inline" role="alert">
            {loadError.message}
          </p>
        )}
        {meetings?.length === 0 && !loadError && (
          <p className="muted" style={{ textAlign: 'center' }}>
            {canSchedule ? 'No classes yet — schedule one above.' : 'No classes yet. Your teacher will schedule one.'}
          </p>
        )}
        {meetings?.length > 0 && (
          <ul className="class-list">
            {meetings.map((m) => (
              <li key={m.meetingNumber}>
                <div>
                  <strong>{m.title}</strong>
                  <span className="muted small">
                    {formatWhen(m.startTime)} · ID {m.meetingNumber}
                  </span>
                </div>
                <Link className="btn btn-primary" href={`/meetings/${m.meetingNumber}`}>
                  {m.canHost ? 'Start' : 'Join'}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn btn-ghost" style={{ width: '100%', marginTop: 12 }} onClick={load}>
          Refresh
        </button>
      </section>
    </>
  );
}
