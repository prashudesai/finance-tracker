import { Share2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { addFamilyName } from '../../domain/options';
import type { Account, FamilyMember } from '../../Shell';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import {
  APP_URL,
  appInvite,
  familyInvite,
  type ShareMessage,
  shareMessage,
  shareStatus,
} from '../../ui/share';
import ui from '../../ui/ui.module.css';
import { failureText } from './failureText';

function FamilyNames({ account, onInvited }: { account: Account; onInvited: () => void }) {
  const { family } = account;
  const settings = useSettings();
  const save = useSaveSettings();
  const canEdit = useTracker((state) => state.canEdit);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<FamilyMember['role']>('viewer');
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [invited, setInvited] = useState<{ name: string; email: string } | null>(null);
  const value = name.trim();
  const address = email.trim();
  const members = settings.familyMembers;
  const exists = members.some((item) => item.toLowerCase() === value.toLowerCase());
  const addName = () => save({ familyMembers: addFamilyName(members, value, account.name) });
  const clear = () => {
    setName('');
    setEmail('');
  };

  const invite = (invites: NonNullable<Account['family']>) => {
    setSending(true);
    setStatus('');
    invites
      .invite(address, role)
      .then(
        () => {
          addName();
          clear();
          setStatus('');
          setInvited({ name: value, email: address });
          onInvited();
        },
        (error: unknown) => setStatus(failureText(error)),
      )
      .finally(() => setSending(false));
  };

  return (
    <div>
      <p className={ui.caption}>
        Names used in your records.
        {members.length === 1
          ? ' Add one more to choose a person on each record and switch profiles.'
          : ''}
      </p>
      {members.length === 0 ? null : (
        <ul className={ui.list}>
          {members.map((item) => (
            <li className={ui.row} key={item}>
              <div className={ui.rowMain}>{item}</div>
              {canEdit ? (
                <button
                  aria-label={`Remove ${item}`}
                  className={ui.quiet}
                  onClick={() => save({ familyMembers: members.filter((row) => row !== item) })}
                  type="button"
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <form
          className={ui.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (!value || sending) return;
            if (family && address) {
              invite(family);
            } else if (!exists) {
              addName();
              clear();
              setStatus('');
            }
          }}
        >
          <Field label="Name">
            <input
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </Field>
          {family ? (
            <Field label="Google email (optional)">
              <input
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                value={email}
              />
            </Field>
          ) : null}
          {family && address ? (
            <Field label="Access">
              <select
                onChange={(event) => setRole(event.target.value as FamilyMember['role'])}
                value={role}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
            </Field>
          ) : null}
          {family ? (
            <p className={ui.caption}>Add their email if they should sign in too.</p>
          ) : null}
          <div className={ui.formActions}>
            <button
              className={ui.button}
              disabled={!value || sending || (exists && !address)}
              type="submit"
            >
              {address ? 'Add and invite' : '+ Add'}
            </button>
          </div>
        </form>
      ) : null}
      {invited ? (
        <div className={ui.notice} role="status">
          <p style={{ margin: 0 }}>
            <strong>{invited.name} is invited.</strong> Send them the link. They sign in with{' '}
            {invited.email}, and you approve them from your phone.
          </p>
          <ShareButtons
            message={familyInvite(invited.name, invited.email)}
            onStatus={setStatus}
            primary
          />
        </div>
      ) : null}
      {status ? (
        <p className={ui.notice} role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

/** For friends who'd like their own tracker, not a place in this family. */
export function ShareApp() {
  const [status, setStatus] = useState('');
  return (
    <div>
      <ShareButtons label="Share the app" message={appInvite} onStatus={setStatus} />
      {status ? (
        <p className={ui.caption} role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

/** Share through the phone's menu, or copy, with any outcome said plainly. */
function ShareButtons({
  message,
  onStatus,
  primary = false,
  label = 'Share invite',
}: {
  message: ShareMessage;
  onStatus: (status: string) => void;
  primary?: boolean;
  label?: string;
}) {
  return (
    <div className={ui.actions} style={{ marginTop: 10 }}>
      <button
        className={primary ? ui.button : ui.quiet}
        onClick={() => void shareMessage(message).then((result) => onStatus(shareStatus(result)))}
        type="button"
      >
        <Share2 aria-hidden="true" size={16} /> {label}
      </button>
      <button
        className={ui.quiet}
        onClick={() =>
          void navigator.clipboard.writeText(APP_URL).then(
            () => onStatus('Link copied.'),
            () => onStatus(`Copy this link: ${APP_URL}`),
          )
        }
        type="button"
      >
        Copy link
      </button>
    </div>
  );
}

function FamilyMembers({ account, invites }: { account: Account; invites: number }) {
  const { family } = account;
  const [status, setStatus] = useState('');
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const requests = useTracker((state) => state.accessRequests);

  const refresh = useCallback(() => {
    family?.list().then(setMembers, (error: unknown) => setStatus(failureText(error)));
    // A new invite changes the list.
  }, [family, invites]);
  useEffect(refresh, [refresh]);

  const run = (action: Promise<void>, done: string) =>
    action.then(
      () => {
        setStatus(done);
        refresh();
        return true;
      },
      (error: unknown) => {
        setStatus(failureText(error));
        return false;
      },
    );

  return (
    <div className={ui.page}>
      {family ? (
        <>
          {requests.length > 0 ? (
            <div>
              <div className={ui.groupLabel}>Waiting for approval</div>
              <p className={ui.caption}>
                For extra safety, check the code matches the one on their screen before you approve.
              </p>
              <ul className={ui.list}>
                {requests.map((request) => (
                  <li className={ui.row} key={request.uid} style={{ flexWrap: 'wrap' }}>
                    <div className={ui.rowMain} style={{ flexBasis: '100%' }}>
                      <div className={ui.rowTitle}>{request.email}</div>
                      <div className={ui.rowDetail}>Code {request.code}</div>
                    </div>
                    <div className={ui.actions}>
                      <button
                        aria-label={`Approve ${request.email}`}
                        className={ui.button}
                        onClick={() =>
                          void run(family.approve(request), `Approved ${request.email}.`)
                        }
                        type="button"
                      >
                        Approve
                      </button>
                      <button
                        aria-label={`Deny ${request.email}`}
                        className={ui.quiet}
                        onClick={() => {
                          if (window.confirm(`Deny access for ${request.email}?`)) {
                            void run(family.deny(request), `Denied ${request.email}.`);
                          }
                        }}
                        type="button"
                      >
                        Deny
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <div className={ui.groupLabel}>Members</div>
            {members.length === 0 ? (
              <p className={ui.empty}>No one else has access.</p>
            ) : (
              <ul className={ui.list}>
                {members.map((member) => (
                  <li className={ui.row} key={member.email} style={{ flexWrap: 'wrap' }}>
                    <div className={ui.rowMain} style={{ flexBasis: '100%' }}>
                      <div className={ui.rowTitle}>{member.email}</div>
                      <div className={ui.rowDetail}>
                        {member.accepted ? 'Active' : 'Invite pending'}
                      </div>
                    </div>
                    <div className={ui.actions}>
                      <select
                        aria-label={`Access for ${member.email}`}
                        className={ui.fieldSelect}
                        onChange={(event) =>
                          void run(
                            family.setRole(
                              member.email,
                              event.target.value as FamilyMember['role'],
                            ),
                            `Updated ${member.email}.`,
                          )
                        }
                        value={member.role}
                      >
                        <option value="viewer">Viewer</option>
                        <option value="editor">Editor</option>
                      </select>
                      <button
                        aria-label={`Remove ${member.email}`}
                        className={ui.quiet}
                        onClick={() => {
                          if (window.confirm(`Remove access for ${member.email}?`)) {
                            setStatus('Removing access and re-encrypting your records…');
                            void run(family.remove(member.email), `Removed ${member.email}.`);
                          }
                        }}
                        type="button"
                      >
                        Remove
                      </button>
                      {member.accepted ? null : (
                        <button
                          aria-label={`Share invite with ${member.email}`}
                          className={ui.quiet}
                          onClick={() =>
                            void shareMessage(familyInvite(null, member.email)).then((result) =>
                              setStatus(shareStatus(result)),
                            )
                          }
                          type="button"
                        >
                          <Share2 aria-hidden="true" size={16} /> Share invite
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <p className={ui.empty}>Invites are available to the owner after signing in.</p>
      )}
      {status ? (
        <p className={ui.notice} role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

export function FamilyAccessPanel({ account }: { account: Account }) {
  const [invites, setInvites] = useState(0);
  return (
    <div className={ui.page}>
      <section className={ui.metric}>
        <h3 className={ui.panelTitle}>Family members</h3>
        <FamilyNames account={account} onInvited={() => setInvites((count) => count + 1)} />
      </section>
      <section className={ui.metric}>
        <h3 className={ui.panelTitle}>Access</h3>
        <p className={ui.caption}>
          Your role: <strong>{account.role}</strong>. Viewers can view and export. Editors can add,
          edit and delete records. Owners also manage access and import backups.
        </p>
        <FamilyMembers account={account} invites={invites} />
      </section>
    </div>
  );
}
