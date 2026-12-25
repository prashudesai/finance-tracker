import { useState } from 'react';
import { emergencyNoteSchema, type EmergencyNote } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import ui from '../../ui/ui.module.css';

/** Adds or edits someone to call, or where something is kept. */
export function NoteForm({
  kind,
  note,
  onDone,
}: {
  kind: EmergencyNote['kind'];
  note?: EmergencyNote;
  onDone: () => void;
}) {
  const commit = useTracker((state) => state.commit);
  const [id] = useState(() => note?.id ?? crypto.randomUUID());
  const [name, setName] = useState(note?.name ?? '');
  const [role, setRole] = useState(note?.kind === 'contact' ? (note.role ?? '') : '');
  const [phone, setPhone] = useState(note?.kind === 'contact' ? note.phone : '');
  const [where, setWhere] = useState(note?.kind === 'place' ? note.where : '');
  const [submitted, setSubmitted] = useState(false);
  const contact = kind === 'contact';

  const check = () =>
    emergencyNoteSchema.safeParse({
      id,
      name,
      addedAt: note?.addedAt ?? new Date().toISOString(),
      ...(contact
        ? { kind: 'contact', phone, ...(role.trim() ? { role } : {}) }
        : { kind: 'place', where }),
    });
  const checked = submitted ? check() : null;
  const errorFor = (field: string) =>
    checked?.error?.issues.find((issue) => issue.path[0] === field)?.message;

  const remove = () => {
    if (!note || !window.confirm(`Delete ${note.name}?`)) return;
    commit([{ type: 'delete', collection: 'emergencyNotes', id: note.id }]);
    onDone();
  };

  return (
    <form
      className={ui.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        const parsed = check();
        if (!parsed.success) return;
        commit([{ type: 'set', collection: 'emergencyNotes', id, value: parsed.data }]);
        onDone();
      }}
    >
      <Field error={errorFor('name')} label={contact ? 'Name' : 'What is it?'}>
        <input
          autoComplete="off"
          data-autofocus={note ? undefined : true}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          placeholder={contact ? '' : 'For example, Will and house papers'}
          value={name}
        />
      </Field>
      {contact ? (
        <>
          <Field error={errorFor('phone')} label="Phone">
            <input
              autoComplete="off"
              inputMode="tel"
              maxLength={40}
              onChange={(event) => setPhone(event.target.value)}
              value={phone}
            />
          </Field>
          <Field error={errorFor('role')} label="Who they are (optional)">
            <input
              autoComplete="off"
              maxLength={100}
              onChange={(event) => setRole(event.target.value)}
              placeholder="For example, chartered accountant"
              value={role}
            />
          </Field>
        </>
      ) : (
        <>
          <Field error={errorFor('where')} label="Where is it kept?">
            <input
              autoComplete="off"
              maxLength={300}
              onChange={(event) => setWhere(event.target.value)}
              placeholder="For example, blue folder in the bedroom cupboard"
              value={where}
            />
          </Field>
          <p className={`${ui.caption} ${ui.formWide}`}>
            Say where it is, not what&apos;s inside. Never write passwords or PINs here, as this is
            shown to the family and printed.
          </p>
        </>
      )}
      <div className={`${ui.actions} ${ui.formWide}`}>
        <button className={ui.button} type="submit">
          {note ? 'Save changes' : contact ? 'Add contact' : 'Add'}
        </button>
        {note ? (
          <button className={ui.quiet} onClick={remove} type="button">
            Delete
          </button>
        ) : (
          <button className={ui.quiet} onClick={onDone} type="button">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
