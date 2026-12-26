import { useState } from 'react';
import { type GratuityAccount, gratuityAccountSchema } from '../../schema/holdings';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { MemberField, useDefaultMember } from '../../ui/MemberField';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';

/** Adds a gratuity estimate, or edits one, as basic salary changes over the years. */
export function GratuityForm({
  onDone,
  initial,
}: {
  onDone: () => void;
  initial?: GratuityAccount;
}) {
  const commit = useTracker((state) => state.commit);
  const defaultMember = useDefaultMember();
  const [member, setMember] = useState(initial?.member ?? defaultMember);
  const [date, setDate] = useState(initial?.date ?? '');
  const [salary, setSalary] = useState(initial ? String(initial.basicSalary) : '');
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const parsed = gratuityAccountSchema.safeParse({ id, member, date, basicSalary: Number(salary) });
  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed.success) return;
        commit([
          { type: 'set', collection: 'gratuityAccounts', id: parsed.data.id, value: parsed.data },
        ]);
        onDone();
      }}
    >
      <MemberField
        name="member"
        onChange={(event) => setMember(event.target.value)}
        value={member}
      />
      <Field label="Date of joining">
        <input onChange={(event) => setDate(event.target.value)} type="date" value={date} />
      </Field>
      <Field label="Monthly basic salary (₹)">
        <MoneyInput onValue={setSalary} value={salary} />
      </Field>
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!parsed.success} type="submit">
          {initial ? 'Save changes' : 'Save gratuity estimate'}
        </button>
      </div>
    </form>
  );
}
