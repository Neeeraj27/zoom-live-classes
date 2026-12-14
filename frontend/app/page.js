'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearToken, devLogin, getDevUsers, getMe, getToken } from './services/zoomApi';
import { toFriendlyError } from './services/zoomErrors';
import ClassList from './components/ClassList';

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'Live Classes';

/**
 * Entry page: sign in (dev stub) and open a class by meeting ID.
 * In the real site, users arrive already signed in via a link like /meetings/85012345678.
 */
export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [devUsers, setDevUsers] = useState(null); // null = loading, [] = unavailable
  const [selected, setSelected] = useState('');
  const [meetingId, setMeetingId] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState(null);

  useEffect(() => {
    const n = new URLSearchParams(window.location.search).get('next');
    if (n && n.startsWith('/meetings/')) setNext(n);

    if (getToken()) getMe().then((d) => setUser(d.user)).catch(() => setUser(null));
    getDevUsers()
      .then((d) => {
        setDevUsers(d.users);
        setSelected(d.users[0]?.id ?? '');
      })
      .catch(() => setDevUsers([]));
  }, []);

  const signIn = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const u = await devLogin(selected);
      setUser(u);
      if (next) router.push(next);
    } catch (err) {
      setMessage(toFriendlyError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const openMeeting = (e) => {
    e.preventDefault();
    const digits = meetingId.replace(/[\s-]/g, '');
    if (!/^\d{9,11}$/.test(digits)) {
      setMessage('Enter a valid meeting ID (9 to 11 digits).');
      return;
    }
    router.push(`/meetings/${digits}`);
  };

  return (
    <div className="home">
      <header className="meeting-header">
        <div className="meeting-heading">
          <span className="brand">{APP_NAME}</span>
          <h1 className="meeting-title">Live classes</h1>
        </div>
      </header>

      <main className="home-main">
        {user ? (
          <section className="state-card">
            <h2>Hi, {user.name}</h2>
            <p className="muted">
              Signed in as <span className="badge">{user.role}</span>
            </p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                clearToken();
                setUser(null);
              }}
            >
              Sign out
            </button>
          </section>
        ) : null}
        {user && <ClassList />}
        {user && (
          <section className="state-card">
            <form onSubmit={openMeeting} className="form" style={{ margin: 0 }}>
              <label htmlFor="mid">Have a meeting ID?</label>
              <input
                id="mid"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 850 1234 5678"
                value={meetingId}
                onChange={(e) => setMeetingId(e.target.value)}
              />
              <button className="btn btn-ghost" type="submit">
                Open class
              </button>
            </form>
          </section>
        )}
        {!user && (
          <section className="state-card">
            <h2>Sign in</h2>
            {devUsers === null && <p className="muted">Loading…</p>}
            {devUsers?.length === 0 && (
              <p className="muted">
                Development sign-in is disabled or the API is unreachable. Check that the backend is running and
                AUTH_DEV_LOGIN=true.
              </p>
            )}
            {devUsers?.length > 0 && (
              <form onSubmit={signIn} className="form">
                <label htmlFor="user">Demo account (development only)</label>
                <select id="user" value={selected} onChange={(e) => setSelected(e.target.value)}>
                  {devUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — {u.role}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary" type="submit" disabled={busy || !selected}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            )}
          </section>
        )}
        {message && (
          <p className="banner banner-warn inline" role="alert">
            {message}
          </p>
        )}
      </main>
    </div>
  );
}
