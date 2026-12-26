import { useEffect, useState } from 'react';
import type { AccountSecurity } from '../../Shell';
import { Field } from '../../ui/Field';
import ui from '../../ui/ui.module.css';
import { PassphraseFields, RecoveryCode, validPassphrase } from '../vault/VaultScreen';
import { failureText } from './failureText';

export function DeviceUnlock({ security }: { security: AccountSecurity }) {
  const { passkey } = security;
  const [available, setAvailable] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState(passkey.enabled());
  const [asking, setAsking] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [status, setStatus] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    void passkey.available().then(setAvailable);
  }, [passkey]);

  const run = (task: () => Promise<void>, done: string, next: boolean) => {
    setWorking(true);
    setStatus('');
    task()
      .then(
        () => {
          setEnabled(next);
          setAsking(false);
          setPassphrase('');
          setStatus(done);
        },
        (error: unknown) => setStatus(failureText(error)),
      )
      .finally(() => setWorking(false));
  };

  return (
    <div className={ui.metric}>
      <label className={ui.toggleRow}>
        <strong>Face ID or fingerprint</strong>
        <input
          checked={enabled || asking}
          className={ui.switch}
          disabled={!available || working}
          onChange={(event) => {
            setStatus('');
            if (enabled) run(passkey.disable, 'Turned off.', false);
            else setAsking(event.target.checked);
          }}
          role="switch"
          type="checkbox"
        />
      </label>
      <p className={ui.caption}>
        {available === false
          ? "This device or browser doesn't support it yet."
          : enabled
            ? 'On for this device. The app asks when it opens, and again after 5 minutes away.'
            : 'Off. This device is saved, so it stays unlocked until you sign out. Turn this on to ask for your face or fingerprint when the app opens.'}
      </p>
      {asking ? (
        <>
          <Field label="Enter your passphrase to turn this on">
            <input
              autoComplete="current-password"
              onChange={(event) => setPassphrase(event.target.value)}
              type="password"
              value={passphrase}
            />
          </Field>
          <button
            className={ui.quiet}
            disabled={!passphrase || working}
            onClick={() => run(() => passkey.enable(passphrase), 'Turned on.', true)}
            type="button"
          >
            {working ? 'Setting up…' : 'Continue'}
          </button>
        </>
      ) : null}
      {status ? (
        <p className={ui.caption} role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

type SecurityAction = 'passphrase' | 'recovery';

export function SecurityPanel({ security }: { security: AccountSecurity }) {
  const [action, setAction] = useState<SecurityAction | null>(null);
  const [current, setCurrent] = useState('');
  const [fresh, setFresh] = useState({ passphrase: '', repeat: '' });
  const [recoveryCode, setRecoveryCode] = useState('');
  const [status, setStatus] = useState('');
  const [working, setWorking] = useState(false);

  const choose = (next: SecurityAction) => {
    setAction(action === next ? null : next);
    setStatus('');
    setRecoveryCode('');
  };

  const run = (task: () => Promise<string>) => {
    setWorking(true);
    setStatus('');
    task()
      .then(
        (done) => {
          setStatus(done);
          setAction(null);
          setCurrent('');
          setFresh({ passphrase: '', repeat: '' });
        },
        (error: unknown) => setStatus(failureText(error)),
      )
      .finally(() => setWorking(false));
  };

  return (
    <div className={ui.metric}>
      <strong>Passphrase and recovery code</strong>
      <div className={ui.actions} style={{ marginTop: 8 }}>
        <button
          aria-expanded={action === 'passphrase'}
          className={ui.quiet}
          onClick={() => choose('passphrase')}
          type="button"
        >
          Change passphrase
        </button>
        <button
          aria-expanded={action === 'recovery'}
          className={ui.quiet}
          onClick={() => choose('recovery')}
          type="button"
        >
          New recovery code
        </button>
      </div>
      {action ? (
        <div className={ui.form} style={{ marginTop: 10 }}>
          <Field label="Current passphrase">
            <input
              autoComplete="current-password"
              onChange={(event) => setCurrent(event.target.value)}
              type="password"
              value={current}
            />
          </Field>
          {action === 'passphrase' ? (
            <PassphraseFields label="New passphrase" onChange={setFresh} value={fresh} />
          ) : null}
          <div className={ui.formActions}>
            <button
              className={ui.button}
              disabled={!current || working || (action === 'passphrase' && !validPassphrase(fresh))}
              onClick={() =>
                run(async () => {
                  if (action === 'passphrase') {
                    await security.changePassphrase(current, fresh.passphrase);
                    return 'Passphrase changed.';
                  }
                  setRecoveryCode(await security.newRecoveryCode(current));
                  return 'Your old recovery code no longer works.';
                })
              }
              type="button"
            >
              {action === 'passphrase' ? 'Save passphrase' : 'Create code'}
            </button>
          </div>
        </div>
      ) : null}
      {status ? (
        <p className={ui.caption} role="status">
          {status}
        </p>
      ) : null}
      {recoveryCode ? <RecoveryCode code={recoveryCode} /> : null}
    </div>
  );
}
