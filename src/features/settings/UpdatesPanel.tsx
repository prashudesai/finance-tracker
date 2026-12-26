import { useState } from 'react';
import release from '../../release.json';
import { checkForUpdates, type UpdateCheck, useAppUpdate } from '../../ui/pwa';
import ui from '../../ui/ui.module.css';
import { InstallHelp } from '../install/InstallPrompts';
import { ErrorReports } from './FeedbackPanel';

export const VERSION = release.version;

function ReleaseNotes({ title, notes }: { title: string; notes: string[] }) {
  return (
    <div>
      <div className={ui.groupLabel}>{title}</div>
      <ul className={ui.notes}>
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

export function AppUpdates() {
  const { updateReady, applyUpdate } = useAppUpdate();
  const [result, setResult] = useState<UpdateCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const check = () => {
    setChecking(true);
    void checkForUpdates()
      .then(setResult)
      .finally(() => setChecking(false));
  };

  return (
    <div className={ui.page}>
      <div className={ui.metric}>
        <strong>Version {VERSION}</strong>
        <p className={ui.caption}>New versions wait for you to accept them.</p>
        <div className={ui.actions}>
          <button className={ui.quiet} disabled={checking} onClick={check} type="button">
            {checking ? 'Checking…' : 'Check for updates'}
          </button>
          {updateReady ? (
            <button className={ui.button} onClick={applyUpdate} type="button">
              Apply update
            </button>
          ) : null}
        </div>
        {result ? (
          <p className={ui.caption} role="status">
            {updateReady ? 'A new version is ready.' : result.message}
          </p>
        ) : null}
        {result?.next ? (
          <ReleaseNotes notes={result.next.notes} title={`What's new in ${result.next.version}`} />
        ) : null}
        <details className={ui.fold}>
          <summary>In this version</summary>
          <ReleaseNotes notes={release.notes} title={`Version ${VERSION}, ${release.released}`} />
        </details>
      </div>
      <ErrorReports />
      <InstallHelp />
    </div>
  );
}
