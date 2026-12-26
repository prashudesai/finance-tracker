import { useRef, useState } from 'react';
import { TRACKER_SETTINGS_ID, type TrackerSettings } from '../../schema/settings';
import type { Account } from '../../Shell';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { Avatar } from '../../ui/Avatar';
import { Field } from '../../ui/Field';
import { resizePhoto } from '../../ui/photo';
import ui from '../../ui/ui.module.css';
import { failureText } from './failureText';

const withoutPhoto = (settings: TrackerSettings, email: string) =>
  Object.fromEntries(Object.entries(settings.photos).filter(([owner]) => owner !== email));

const DELETE_PHRASE = 'DELETE MY ACCOUNT';

export function DeleteAccount({ account }: { account: Account }) {
  const repository = useTracker((state) => state.repository);
  const settings = useSettings();
  const [phrase, setPhrase] = useState('');
  const [status, setStatus] = useState('');
  const [deleting, setDeleting] = useState(false);
  const { deleteAccount } = account;
  if (!deleteAccount) return null;
  const confirmed = phrase.trim().toUpperCase() === DELETE_PHRASE;
  return (
    <div className={ui.metric}>
      <strong>Delete account</strong>
      <p className={ui.caption}>
        {account.role === 'owner'
          ? 'Permanently deletes this tracker, all its records and family access, then your sign-in.'
          : 'Permanently removes your access and your sign-in. The tracker stays with its owner.'}{' '}
        Google asks you to confirm first, then you're signed out.
      </p>
      <Field label={`Type ${DELETE_PHRASE} to confirm`}>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          onChange={(event) => setPhrase(event.target.value)}
          placeholder={DELETE_PHRASE}
          value={phrase}
        />
      </Field>
      <div className={ui.actions}>
        <button
          className={ui.quiet}
          disabled={!confirmed || deleting}
          onClick={() => {
            setDeleting(true);
            setStatus('');
            deleteAccount(async () => {
              // Viewers can't write here, and can't have uploaded a photo either.
              if (account.role === 'editor' && settings.photos[account.email]) {
                await repository?.commit([
                  {
                    type: 'set',
                    collection: 'settings',
                    id: TRACKER_SETTINGS_ID,
                    value: { ...settings, photos: withoutPhoto(settings, account.email) },
                  },
                ]);
              }
            })
              .catch((error: unknown) => setStatus(failureText(error)))
              .finally(() => setDeleting(false));
          }}
          type="button"
        >
          {deleting ? 'Deleting…' : 'Delete account'}
        </button>
      </div>
      {status ? (
        <p className={ui.fieldError} role="alert">
          {status}
        </p>
      ) : null}
    </div>
  );
}

export function ProfilePhoto({ account }: { account: Account }) {
  const settings = useSettings();
  const save = useSaveSettings();
  const report = useTracker((state) => state.report);
  const canEdit = useTracker((state) => state.canEdit);
  const file = useRef<HTMLInputElement>(null);
  const uploaded = settings.photos[account.email];

  const setPhotos = (photos: Record<string, string>) => save({ photos });

  return (
    <div className={ui.metric}>
      <strong>Profile photo</strong>
      <div className={ui.photoRow}>
        <Avatar account={account} size={64} />
        {canEdit ? (
          <div className={ui.actions}>
            <input
              accept="image/*"
              aria-label="Choose a profile photo"
              hidden
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = '';
                if (!chosen) return;
                resizePhoto(chosen).then(
                  (photo) => setPhotos({ ...settings.photos, [account.email]: photo }),
                  () => report('That picture could not be used. Try a JPEG or PNG.'),
                );
              }}
              ref={file}
              type="file"
            />
            <button className={ui.quiet} onClick={() => file.current?.click()} type="button">
              Change photo
            </button>
            {uploaded ? (
              <button
                className={ui.quiet}
                onClick={() => setPhotos(withoutPhoto(settings, account.email))}
                type="button"
              >
                Use Google photo
              </button>
            ) : null}
          </div>
        ) : (
          <p className={ui.caption}>
            Your Google photo is used here. Ask the owner for edit access to change it.
          </p>
        )}
      </div>
    </div>
  );
}
