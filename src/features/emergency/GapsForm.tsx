import { useId, useState } from 'react';
import type { EmergencyGap } from '../../domain/emergency';
import { useSettings, useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import ui from '../../ui/ui.module.css';
import styles from './Emergency.module.css';
import { holdingTitle } from './emergencyText';

const LIMIT = { nominee: 100, helpline: 60, people: 100 } as const;

/** Everything missing in one form. What's left empty stays missing, and nothing else changes. */
export function GapsForm({ gaps, onDone }: { gaps: EmergencyGap[]; onDone: () => void }) {
  const commit = useTracker((state) => state.commit);
  const { familyMembers } = useSettings();
  // Filling one in must not take its field away while the form is open.
  const [shown] = useState(gaps);
  const [values, setValues] = useState<Record<string, string>>({});
  const names = useId();
  const keyOf = (gap: EmergencyGap) => `${gap.collection}/${gap.record.id}/${gap.field}`;

  const groups = new Map<string, EmergencyGap[]>();
  for (const gap of shown) {
    const key = `${gap.collection}/${gap.record.id}`;
    groups.set(key, [...(groups.get(key) ?? []), gap]);
  }

  const save = () => {
    const writes = [...groups.values()].flatMap((group) => {
      const filled = group.flatMap((gap) => {
        const value = values[keyOf(gap)]?.trim();
        if (!value) return [];
        return [[gap.field, gap.field === 'people' ? [value] : value] as const];
      });
      const [first] = group;
      if (!first || filled.length === 0) return [];
      return [
        {
          type: 'set' as const,
          collection: first.collection,
          id: first.record.id,
          value: { ...first.record, ...Object.fromEntries(filled) },
        },
      ];
    });
    if (writes.length > 0) commit(writes);
    onDone();
  };

  return (
    <form
      className={ui.page}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className={ui.caption}>
        Fill in what you know and leave the rest. If something can&apos;t have a nominee, write Not
        needed.
      </p>
      <datalist id={names}>
        {familyMembers.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {[...groups.entries()].map(([key, group]) => (
        <div aria-labelledby={`${names}-${key}`} className={styles.gapGroup} key={key} role="group">
          <strong id={`${names}-${key}`}>
            {group[0]?.collection === 'holdings'
              ? `${holdingTitle(group[0].record)} · ${group[0].record.member}`
              : group[0]?.record.name}
          </strong>
          {group.map((gap) => {
            const field = keyOf(gap);
            const value = values[field] ?? '';
            const change = (next: string) => setValues({ ...values, [field]: next });
            return gap.field === 'people' ? (
              <Field key={field} label="Who it covers">
                <select onChange={(event) => change(event.target.value)} value={value}>
                  <option value="">-- Select family member --</option>
                  {familyMembers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field key={field} label={gap.field === 'nominee' ? 'Nominee' : 'Claims helpline'}>
                <input
                  autoComplete="off"
                  maxLength={LIMIT[gap.field]}
                  onChange={(event) => change(event.target.value)}
                  value={value}
                  {...(gap.field === 'nominee' ? { list: names } : { inputMode: 'tel' as const })}
                />
              </Field>
            );
          })}
        </div>
      ))}
      <div className={ui.actions}>
        <button className={ui.button} type="submit">
          Save
        </button>
        <button className={ui.quiet} onClick={onDone} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}
