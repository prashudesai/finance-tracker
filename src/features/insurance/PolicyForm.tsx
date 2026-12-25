import { useState } from 'react';
import { addMonths } from '../../domain/calendar';
import { POLICY_KIND_LABELS } from '../../domain/insurance';
import { POLICY_KINDS, policySchema, type Policy } from '../../schema/records';
import { useSettings, useTracker } from '../../store/tracker';
import { Choices } from '../../ui/Choices';
import { Field } from '../../ui/Field';
import { localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import { MoreOptions } from '../../ui/MoreOptions';
import ui from '../../ui/ui.module.css';
import { EVERY_LABELS, POLICY_ICONS, dayAndYear } from './policyText';
import styles from './Insurance.module.css';

const NAMES: Record<Policy['kind'], string> = {
  life: 'Term life',
  health: 'Family health',
  car: 'Car insurance',
  bike: 'Bike insurance',
  home: 'Home insurance',
  other: '',
};

const text = (value: string) => (value.trim() === '' ? undefined : value.trim());
const amount = (value: string) => (value.trim() === '' ? undefined : Number(value));

/** Adds a policy or edits one. Marking a premium as paid is done from the policy instead. */
export function PolicyForm({ policy, onDone }: { policy?: Policy; onDone: () => void }) {
  const commit = useTracker((state) => state.commit);
  const { familyMembers } = useSettings();
  const today = localDate();
  const [id] = useState(() => policy?.id ?? crypto.randomUUID());
  const [kind, setKind] = useState<Policy['kind']>(policy?.kind ?? 'health');
  const [name, setName] = useState(policy?.name ?? NAMES.health);
  const [nameEdited, setNameEdited] = useState(Boolean(policy));
  const [insurer, setInsurer] = useState(policy?.insurer ?? '');
  const [number, setNumber] = useState(policy?.number ?? '');
  const [people, setPeople] = useState<string[]>(policy?.people ?? []);
  const [nominee, setNominee] = useState(policy?.nominee ?? '');
  const [cover, setCover] = useState(policy?.cover === undefined ? '' : String(policy.cover));
  const [premium, setPremium] = useState(policy ? String(policy.premium) : '');
  const [every, setEvery] = useState<Policy['every']>(policy?.every ?? 'year');
  const [renewsOn, setRenewsOn] = useState(policy?.renewsOn ?? '');
  const [endsOn, setEndsOn] = useState(policy?.endsOn ?? '');
  const [helpline, setHelpline] = useState(policy?.helpline ?? '');
  const [notes, setNotes] = useState(policy?.notes ?? '');
  const [submitted, setSubmitted] = useState(false);

  // Someone since removed from the family stays listed on a policy that names them.
  const names = [...new Set([...familyMembers, ...(policy?.people ?? [])])];
  const once = every === 'once';
  const parsed = policySchema.safeParse({
    id,
    kind,
    name,
    insurer: text(insurer),
    number: text(number),
    people,
    nominee: text(nominee),
    cover: amount(cover),
    premium: amount(premium),
    every,
    renewsOn: once ? undefined : text(renewsOn),
    endsOn: text(endsOn),
    helpline: text(helpline),
    notes: text(notes),
  });
  const errors = new Map<string, string>();
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!errors.has(key)) errors.set(key, issue.message);
    }
  }
  if (premium.trim() === '') errors.set('premium', 'Enter the premium you pay.');
  // The schema only reaches this once every other field is right.
  if (!once && renewsOn === '') errors.set('renewsOn', 'Pick the next renewal date.');
  const shown = (key: string) => (submitted ? errors.get(key) : undefined);

  const chooseKind = (next: Policy['kind']) => {
    setKind(next);
    if (!nameEdited) setName(NAMES[next]);
  };

  const summary = [
    text(insurer) ?? 'Insurer',
    text(number) ? 'policy number saved' : 'policy number',
    endsOn ? `ends ${dayAndYear(endsOn)}` : 'end date',
    text(helpline) ? 'helpline saved' : 'claims helpline',
  ].join(' · ');

  return (
    <form
      className={ui.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!parsed.success || errors.size > 0) return;
        commit([{ type: 'set', collection: 'policies', id, value: parsed.data }]);
        onDone();
      }}
    >
      <Choices
        label="What does it cover?"
        large
        onChange={chooseKind}
        options={POLICY_KINDS.map((value) => ({
          value,
          label: POLICY_KIND_LABELS[value],
          icon: POLICY_ICONS[value],
        }))}
        value={kind}
      />
      <Field error={shown('name')} label="Name">
        <input
          maxLength={100}
          onChange={(event) => {
            setNameEdited(true);
            setName(event.target.value);
          }}
          placeholder="For example, Family health"
          value={name}
        />
      </Field>
      <Field error={shown('cover')} label="Cover amount (₹, optional)">
        <MoneyInput onValue={setCover} value={cover} />
      </Field>
      <Field error={shown('premium')} label="Premium (₹)">
        <MoneyInput onValue={setPremium} value={premium} />
      </Field>
      <Field label="How often it's paid">
        <select onChange={(event) => setEvery(event.target.value as Policy['every'])} value={every}>
          {(Object.keys(EVERY_LABELS) as Policy['every'][]).map((key) => (
            <option key={key} value={key}>
              {EVERY_LABELS[key]}
            </option>
          ))}
        </select>
      </Field>
      {once ? null : (
        <Field error={shown('renewsOn')} label="Next renewal or premium date">
          <input
            max={addMonths(today, 1200)}
            onChange={(event) => setRenewsOn(event.target.value)}
            type="date"
            value={renewsOn}
          />
        </Field>
      )}
      <Field error={shown('nominee')} label="Nominee (optional)">
        <input
          autoComplete="off"
          maxLength={100}
          onChange={(event) => setNominee(event.target.value)}
          value={nominee}
        />
      </Field>
      {names.length > 1 ? (
        <div aria-label="People covered" className={ui.formWide} role="group">
          <span className={ui.label}>People covered</span>
          <div className={styles.people}>
            {names.map((person) => {
              const chosen = people.includes(person);
              return (
                <button
                  aria-pressed={chosen}
                  className={styles.person}
                  key={person}
                  onClick={() =>
                    setPeople(chosen ? people.filter((row) => row !== person) : [...people, person])
                  }
                  type="button"
                >
                  {person}
                </button>
              );
            })}
          </div>
          <span className={ui.caption}>Leave all unpicked for the whole household.</span>
        </div>
      ) : null}
      <MoreOptions
        hasError={
          submitted &&
          ['insurer', 'number', 'endsOn', 'helpline', 'notes'].some((key) => errors.has(key))
        }
        label="Insurer, policy number and more"
        startOpen={policy !== undefined}
        summary={summary}
      >
        <Field error={shown('insurer')} label="Insurer">
          <input
            maxLength={100}
            onChange={(event) => setInsurer(event.target.value)}
            value={insurer}
          />
        </Field>
        <Field error={shown('number')} label="Policy number">
          <input
            autoComplete="off"
            maxLength={60}
            onChange={(event) => setNumber(event.target.value)}
            value={number}
          />
        </Field>
        <Field error={shown('endsOn')} label="Cover ends for good on">
          <input onChange={(event) => setEndsOn(event.target.value)} type="date" value={endsOn} />
        </Field>
        <Field error={shown('helpline')} label="Claims helpline">
          <input
            inputMode="tel"
            maxLength={60}
            onChange={(event) => setHelpline(event.target.value)}
            value={helpline}
          />
        </Field>
        <Field error={shown('notes')} label="Notes">
          <textarea
            maxLength={500}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="For example, where the papers are kept"
            rows={2}
            value={notes}
          />
        </Field>
        <p className={`${ui.caption} ${ui.formWide}`}>
          The end date is for cover that stops altogether, such as a term plan's last year. Leave it
          empty for a policy you renew.
        </p>
      </MoreOptions>
      <div className={`${ui.actions} ${ui.formWide}`}>
        <button className={ui.button} type="submit">
          {policy ? 'Save changes' : 'Add policy'}
        </button>
        <button className={ui.quiet} onClick={onDone} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}
