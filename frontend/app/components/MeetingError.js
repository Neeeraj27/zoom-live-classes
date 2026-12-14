'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/**
 * Friendly error card. `error` comes from toFriendlyError():
 * { code, title, message, retry?, autoRetrySeconds?, action?, detail? }
 */
export default function MeetingError({ error, onRetry, signInHref = '/' }) {
  const [countdown, setCountdown] = useState(error?.autoRetrySeconds ?? null);

  useEffect(() => {
    setCountdown(error?.autoRetrySeconds ?? null);
  }, [error]);

  useEffect(() => {
    if (countdown === null || !onRetry) return undefined;
    if (countdown <= 0) {
      onRetry();
      return undefined;
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown, onRetry]);

  if (!error) return null;

  return (
    <div className="state-card state-error" role="alert">
      <div className="state-icon" aria-hidden="true">!</div>
      <h2>{error.title}</h2>
      <p>{error.message}</p>
      {countdown !== null && countdown > 0 && <p className="muted">Retrying in {countdown}s…</p>}
      <div className="state-actions">
        {error.action === 'signin' && (
          <Link className="btn btn-primary" href={signInHref}>
            Sign in
          </Link>
        )}
        {error.retry && onRetry && (
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Try again
          </button>
        )}
        <Link className="btn btn-ghost" href="/">
          Back to classes
        </Link>
      </div>
      {error.code && <p className="error-code">Error code: {String(error.code)}</p>}
      {process.env.NODE_ENV !== 'production' && error.detail && <p className="error-code">{error.detail}</p>}
    </div>
  );
}
