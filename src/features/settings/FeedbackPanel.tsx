import { useState } from 'react';
import type { FeedbackKind } from '../../Shell';
import { errorReportsAllowed, setErrorReportsAllowed } from '../../ui/errorSink';
import { Field } from '../../ui/Field';
import ui from '../../ui/ui.module.css';

const FEEDBACK_LIMIT = 1000;

const FEEDBACK_KINDS: Record<FeedbackKind, { label: string; prompt: string; thanks: string }> = {
  feature: {
    label: 'Suggest a feature',
    prompt: 'What would you like the app to do?',
    thanks: 'Thanks, your suggestion was sent.',
  },
  problem: {
    label: 'Report a problem',
    prompt: 'What went wrong, and on which screen?',
    thanks: 'Thanks, your report was sent.',
  },
};

export function SendFeedback({
  send,
  startOpen = false,
}: {
  send: (kind: FeedbackKind, text: string) => Promise<void>;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [kind, setKind] = useState<FeedbackKind>('feature');
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const chosen = FEEDBACK_KINDS[kind];

  if (state === 'sent') {
    return (
      <p className={ui.caption} role="status">
        {chosen.thanks}
      </p>
    );
  }
  if (!open) {
    return (
      <button className={ui.quiet} onClick={() => setOpen(true)} type="button">
        Send feedback
      </button>
    );
  }
  const trimmed = text.trim();
  return (
    <form
      className={ui.page}
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed || state === 'sending') return;
        setState('sending');
        send(kind, trimmed).then(
          () => setState('sent'),
          () => setState('failed'),
        );
      }}
    >
      <div aria-label="Feedback type" className={ui.segmented} role="group">
        {(['feature', 'problem'] as const).map((key) => (
          <button
            aria-pressed={kind === key}
            className={kind === key ? ui.segmentActive : ui.segment}
            key={key}
            onClick={() => setKind(key)}
            type="button"
          >
            {FEEDBACK_KINDS[key].label}
          </button>
        ))}
      </div>
      <Field label={chosen.prompt}>
        <textarea
          maxLength={FEEDBACK_LIMIT}
          onChange={(event) => setText(event.target.value)}
          value={text}
        />
      </Field>
      <p className={ui.caption}>Your name and email aren’t sent. Add them if you’d like a reply.</p>
      {state === 'failed' ? (
        <p className={ui.fieldError} role="alert">
          This couldn’t be sent. Check your connection and try again.
        </p>
      ) : null}
      <div className={ui.actions}>
        <button className={ui.button} disabled={!trimmed || state === 'sending'} type="submit">
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
        <button className={ui.quiet} onClick={() => setOpen(false)} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ErrorReports() {
  const [allowed, setAllowed] = useState(errorReportsAllowed());
  return (
    <div className={ui.metric}>
      <label className={ui.toggleRow}>
        <strong>Send error reports</strong>
        <input
          checked={allowed}
          className={ui.switch}
          onChange={(event) => {
            setAllowed(event.target.checked);
            setErrorReportsAllowed(event.target.checked);
          }}
          role="switch"
          type="checkbox"
        />
      </label>
      <p className={ui.caption}>
        If something breaks, send what failed, on which screen and app version. Never your records,
        names, amounts or email.
      </p>
    </div>
  );
}
