'use client';

import { useState } from 'react';

/**
 * Controls rendered around the embedded meeting. Mic, camera, screen share, chat and
 * participants are provided by Zoom's own toolbar inside the meeting container.
 */
export default function MeetingControls({ isHost, onLeave, onEnd }) {
  const [busy, setBusy] = useState(null); // 'leave' | 'end' | null
  const [confirmEnd, setConfirmEnd] = useState(false);

  const run = async (kind, fn) => {
    setBusy(kind);
    try {
      await fn();
    } finally {
      setBusy(null);
      setConfirmEnd(false);
    }
  };

  return (
    <div className="controls" role="toolbar" aria-label="Class controls">
      {isHost && !confirmEnd && (
        <button type="button" className="btn btn-outline-danger" disabled={!!busy} onClick={() => setConfirmEnd(true)}>
          End class for all
        </button>
      )}
      {isHost && confirmEnd && (
        <>
          <span className="controls-confirm">End the class for every student?</span>
          <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setConfirmEnd(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => run('end', onEnd)}>
            {busy === 'end' ? 'Ending…' : 'Yes, end class'}
          </button>
        </>
      )}
      <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => run('leave', onLeave)}>
        {busy === 'leave' ? 'Leaving…' : 'Leave class'}
      </button>
    </div>
  );
}
