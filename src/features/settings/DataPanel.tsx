import { useRef, useState } from 'react';
import {
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  MIN_PASSPHRASE_LENGTH,
} from '../../data/crypto';
import { plainError } from '../../data/errors';
import { syncedRecently } from '../../domain/analytics/attention';
import { createBackup, parseBackup, restoreWrites } from '../../domain/backup';
import { undoWrites } from '../../domain/changes';
import type { ChangeRecord } from '../../schema/records';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { downloadText } from '../../ui/download';
import { Field } from '../../ui/Field';
import { localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { failureText } from './failureText';

export function DataBackup() {
  const settings = useSettings();
  const save = useSaveSettings();
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const syncedAt = useTracker((state) => state.syncedAt);
  const synced = syncedRecently(syncedAt ? localDate(syncedAt) : null, localDate());
  const [status, setStatus] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const strong = passphrase.length >= MIN_PASSPHRASE_LENGTH;

  const restore = async (selected: File) => {
    try {
      const text = await selected.text();
      if (isEncryptedBackup(text) && !passphrase) {
        setStatus("Enter this backup's passphrase first, then choose the file again.");
        return;
      }
      const backup = parseBackup(
        isEncryptedBackup(text) ? await decryptBackup(text, passphrase) : text,
      );
      const count = Object.values(backup).reduce((sum, rows) => sum + rows.length, 0);
      if (!canEdit) {
        setStatus('Viewer access can look at records but not change them.');
        return;
      }
      if (!window.confirm(`Replace all current records with ${count} records from this backup?`)) {
        return;
      }
      commit(restoreWrites(data, backup));
      setStatus(`Restored ${count} records.`);
    } catch (error) {
      setStatus(plainError(error, 'This backup could not be read.'));
    }
  };

  return (
    <div className={ui.page}>
      <div className={ui.metric}>
        <strong>Backup passphrase</strong>
        <p className={ui.caption}>
          Backups are encrypted with this passphrase. It can be different from your sign-in
          passphrase. A backup can't be opened without it, and it can't be reset.
        </p>
        <Field label="Backup passphrase">
          <input
            autoComplete="off"
            onChange={(event) => setPassphrase(event.target.value)}
            type="password"
            value={passphrase}
          />
        </Field>
      </div>
      <div className={ui.metric}>
        <strong>Export backup</strong>
        <p className={ui.caption}>
          Download all tracker records as one encrypted file. Use at least {MIN_PASSPHRASE_LENGTH}{' '}
          characters.
        </p>
        <button
          className={ui.button}
          disabled={!strong}
          onClick={() => {
            encryptBackup(createBackup(data, new Date().toISOString()), passphrase).then(
              (file) => {
                downloadText(`finance-backup-${localDate()}.json`, file, 'application/json');
                if (canEdit) save({ lastBackupOn: localDate() });
              },
              (error: unknown) => setStatus(failureText(error)),
            );
          }}
          type="button"
        >
          Export backup
        </button>
      </div>
      {synced ? null : (
        <div className={ui.metric}>
          <strong>Backup care</strong>
          <p className={ui.caption}>
            {settings.lastBackupOn ? `Last backup ${settings.lastBackupOn}.` : 'No backup yet.'}
          </p>
          <label className={ui.caption}>
            Remind me{' '}
            <select
              className={ui.fieldSelect}
              onChange={(event) => save({ backupReminderDays: Number(event.target.value) })}
              value={settings.backupReminderDays}
            >
              <option value="7">Every 7 days</option>
              <option value="30">Every 30 days</option>
              <option value="0">Off</option>
            </select>
          </label>
        </div>
      )}
      <div className={ui.metric}>
        <strong>Import backup</strong>
        <p className={ui.caption}>
          Replaces every current record. A file with any invalid record is rejected.
        </p>
        <input
          accept="application/json"
          aria-label="Backup file"
          hidden
          onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) void restore(selected);
            event.target.value = '';
          }}
          ref={file}
          type="file"
        />
        <button className={ui.quiet} onClick={() => file.current?.click()} type="button">
          Choose backup file
        </button>
      </div>
      <details className={ui.fold}>
        <summary>Change log</summary>
        <ChangeLog />
      </details>
      {status ? (
        <p className={ui.notice} role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

function ChangeLog() {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const report = useTracker((state) => state.report);
  const rows = [...data.changes].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  if (rows.length === 0) return <p className={ui.empty}>No changes recorded yet.</p>;

  const undo = (change: ChangeRecord) => {
    try {
      commit(
        [
          ...undoWrites(data, change),
          {
            type: 'set',
            collection: 'changes',
            id: change.id,
            value: { ...change, undone: true },
          },
        ],
        { log: false },
      );
    } catch (error) {
      report(error instanceof Error ? error.message : 'This change could not be undone.');
    }
  };

  return (
    <div className={ui.page}>
      <p className={ui.caption}>
        Saved changes across your family. Undo restores the earlier version of a record, and refuses
        if that record has changed since. Very large changes can't be undone here, so use a backup
        for those.
      </p>
      <ul className={ui.list}>
        {rows.map((change) => (
          <li className={ui.row} key={change.id}>
            <div className={ui.rowMain}>
              <div className={ui.rowTitle}>{change.summary}</div>
              <div className={ui.rowDetail}>
                {new Date(change.at).toLocaleString('en-IN')}
                {change.actor ? ` · ${change.actor}` : ''}
              </div>
            </div>
            <button
              aria-label={`Undo ${change.summary}`}
              className={ui.quiet}
              disabled={change.undone || change.entries.length === 0}
              onClick={() => undo(change)}
              type="button"
            >
              {change.undone ? 'Undone' : 'Undo'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
