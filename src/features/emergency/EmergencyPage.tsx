import { ChevronRight, FileDown, Pencil, Phone, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { emergencySummary } from '../../domain/emergency';
import { POLICY_KIND_LABELS } from '../../domain/insurance';
import type { EmergencyNote } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { Choices } from '../../ui/Choices';
import { formatAmount, formatMoney, localDate, ordinal } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import { PageHeader } from '../../ui/PageHeader';
import { downloadSectionsPdf, unprintable } from '../../ui/pdf';
import ui from '../../ui/ui.module.css';
import { dayAndYear, statusText } from '../insurance/policyText';
import styles from './Emergency.module.css';
import { emergencySections } from './emergencyPdf';
import { dialable, gapsText, holdingTitle } from './emergencyText';
import { GapsForm } from './GapsForm';
import { NoteForm } from './NoteForm';

const EVERYONE = '';
const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

function CallLink({ phone, name }: { phone: string | undefined; name: string }) {
  const number = dialable(phone);
  if (!number) return null;
  return (
    <a aria-label={`Call ${name}`} className={`${ui.button} ${styles.call}`} href={`tel:${number}`}>
      <Phone aria-hidden="true" size={14} /> Call
    </a>
  );
}

function Item({
  title,
  detail,
  number,
  missing,
  children,
}: {
  title: string;
  detail: string;
  /** A phone number, kept on one line. */
  number?: string;
  missing?: string | false;
  children?: ReactNode;
}) {
  return (
    <li className={styles.item}>
      <span className={styles.text}>
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
        {number ? <small className={styles.number}>{number}</small> : null}
        {missing ? <small className={styles.missing}>{missing}</small> : null}
      </span>
      {children ? <span className={styles.end}>{children}</span> : null}
    </li>
  );
}

function Section({
  title,
  empty,
  action,
  children,
}: {
  title: string;
  empty: string;
  action?: ReactNode;
  children: ReactNode[];
}) {
  return (
    <section aria-label={title} className={`${ui.card} ${styles.card}`}>
      <div className={ui.cardHeader}>
        <h2 style={{ fontSize: '1.1rem' }}>{title}</h2>
        {action}
      </div>
      {children.length === 0 ? (
        <p className={ui.caption}>{empty}</p>
      ) : (
        <ul className={styles.list}>{children}</ul>
      )}
    </section>
  );
}

function PrintCopy({
  person,
  summary,
  onDone,
}: {
  person: string;
  summary: ReturnType<typeof emergencySummary>;
  onDone: () => void;
}) {
  const [error, setError] = useState('');
  const today = localDate();
  const title = `Emergency summary: ${person || 'the family'}`;
  const sections = emergencySections(summary);
  const garbled = unprintable(sections, title);
  const save = () => {
    downloadSectionsPdf({
      title,
      subtitle: `Made on ${dayAndYear(today)}. Amounts change, so print a fresh copy each year.`,
      footer: "This paper isn't locked like the app is. Keep it somewhere safe.",
      sections,
      file: `emergency-summary-${today}.pdf`,
    }).then(onDone, () =>
      setError("The PDF couldn't be made. Check your connection, then try again."),
    );
  };
  return (
    <div className={styles.print}>
      <p>
        The PDF isn&apos;t encrypted, so anyone who has the file can read it. Print it, keep it
        somewhere safe, then delete the file.
      </p>
      {garbled.length > 0 ? (
        <p className={ui.notice}>
          The PDF can only print English letters. Rewrite this in English first, or it won&apos;t be
          readable: {garbled.join('; ')}
        </p>
      ) : null}
      {summary.gaps.length > 0 ? (
        <p className={ui.caption}>Still missing: {gapsText(summary.gaps)}.</p>
      ) : null}
      {error ? (
        <p className={ui.fieldError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={ui.actions}>
        <button className={ui.button} onClick={save} type="button">
          Save PDF
        </button>
        <button className={ui.quiet} onClick={onDone} type="button">
          Cancel
        </button>
      </div>
    </div>
  );
}

type Dialog =
  | { kind: 'gaps' }
  | { kind: 'print' }
  | { kind: 'note'; type: EmergencyNote['kind']; note?: EmergencyNote };

/** What the family would need if someone couldn't be reached, from what's already recorded. */
export function EmergencyPage() {
  const data = useTracker((state) => state.data);
  const profile = useTracker((state) => state.profile);
  const canEdit = useTracker((state) => state.canEdit);
  const today = localDate();
  const members = data.settings[0]?.familyMembers ?? [];
  const [chosen, setChosen] = useState(profile ?? members[0] ?? EVERYONE);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  // One member, or a name since removed, needs no choosing: everything is shown.
  const person = members.length > 1 && members.includes(chosen) ? chosen : EVERYONE;
  const summary = emergencySummary(data, person || null, today);
  const { policies, holdings, loans, contacts, places, gaps } = summary;

  const add = (type: EmergencyNote['kind'], label: string) =>
    canEdit ? (
      <button className={ui.quiet} onClick={() => setDialog({ kind: 'note', type })} type="button">
        <Plus aria-hidden="true" size={14} /> {label}
      </button>
    ) : null;
  const edit = (note: EmergencyNote) =>
    canEdit ? (
      <button
        aria-label={`Edit ${note.name}`}
        className={ui.smallIcon}
        onClick={() => setDialog({ kind: 'note', type: note.kind, note })}
        type="button"
      >
        <Pencil aria-hidden="true" size={14} />
      </button>
    ) : null;

  const missing = (
    <span className={styles.text}>
      <strong>
        {gaps.length} {gaps.length === 1 ? 'gap' : 'gaps'} to fill
      </strong>
      <small>{gapsText(gaps)}</small>
    </span>
  );

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Family"
        subtitle="What the family needs if someone can't be reached."
        title="Emergency summary"
      />
      {members.length > 1 ? (
        <div>
          <Choices
            label="If this person can't be reached"
            onChange={setChosen}
            options={[...members, EVERYONE].map((name) => ({
              value: name,
              label: name || 'Everyone',
            }))}
            value={person}
          />
          {person ? (
            <p className={ui.caption} style={{ marginTop: 8 }}>
              Includes anything recorded for the household.
            </p>
          ) : null}
        </div>
      ) : null}

      <section aria-label="Totals" className={`${ui.hero} ${styles.hero}`}>
        <div>
          <div className={ui.caption}>{person ? `Life cover on ${person}` : 'Life cover'}</div>
          <div className={ui.heroValue}>
            {summary.life > 0 ? formatAmount(summary.life) : 'None recorded'}
          </div>
        </div>
        <div className={styles.totals}>
          <div>
            <div className={ui.label}>Investments</div>
            <strong>{formatAmount(summary.invested)}</strong>
          </div>
          {summary.bank === null ? null : (
            <div>
              <div className={ui.label}>In the bank</div>
              <strong>{formatAmount(summary.bank)}</strong>
            </div>
          )}
          <div>
            <div className={ui.label}>Still owed</div>
            <strong>{formatAmount(summary.owed)}</strong>
          </div>
          <div>
            <div className={ui.label}>EMIs a month</div>
            <strong>{formatMoney(summary.emis)}</strong>
          </div>
        </div>
      </section>

      {gaps.length > 0 ? (
        canEdit ? (
          <button
            className={`${ui.card} ${styles.gaps}`}
            onClick={() => setDialog({ kind: 'gaps' })}
            type="button"
          >
            {missing}
            <ChevronRight aria-hidden="true" size={18} />
          </button>
        ) : (
          <div className={`${ui.card} ${styles.gaps}`}>{missing}</div>
        )
      ) : null}

      <div className={styles.columns}>
        <Section
          action={add('contact', 'Add contact')}
          empty="Add someone who can help, such as a relative, an accountant or a lawyer."
          title="Who to call"
        >
          {contacts.map((contact) => (
            <Item
              detail={contact.role ?? ''}
              key={contact.id}
              number={contact.phone}
              title={contact.name}
            >
              {edit(contact)}
              <CallLink name={contact.name} phone={contact.phone} />
            </Item>
          ))}
        </Section>

        <Section
          empty="No policies recorded. Add them under Wealth, Insurance."
          title="Insurance to claim on"
        >
          {policies.map(({ policy, status }) => (
            <Item
              detail={join([
                policy.insurer ?? `${POLICY_KIND_LABELS[policy.kind]} insurance`,
                policy.number,
                policy.cover !== undefined && `${formatAmount(policy.cover)} cover`,
                policy.nominee && `Nominee: ${policy.nominee}`,
              ])}
              key={policy.id}
              missing={join([
                gaps.some((gap) => gap.record.id === policy.id && gap.field === 'nominee') &&
                  'No nominee',
                gaps.some((gap) => gap.record.id === policy.id && gap.field === 'helpline') &&
                  'No claims number',
                gaps.some((gap) => gap.record.id === policy.id && gap.field === 'people') &&
                  "Doesn't say who it covers",
                status.kind === 'overdue' &&
                  `${statusText(status, today)}, so cover may have stopped`,
              ])}
              title={policy.name}
            >
              <CallLink name={policy.name} phone={policy.helpline} />
            </Item>
          ))}
        </Section>
      </div>

      <div className={styles.columns}>
        <Section empty="No investments recorded." title="Investments and accounts">
          {[
            ...(summary.bank === null
              ? []
              : [
                  <Item
                    detail="All the household's accounts together. Note each bank and branch under Where things are kept."
                    key="bank"
                    title="Bank balance"
                  >
                    <strong className={styles.value}>{formatAmount(summary.bank)}</strong>
                  </Item>,
                ]),
            ...holdings.map(({ holding, value, pension }) => (
              <Item
                detail={join([
                  holding.kind === 'investment' && holding.type,
                  holding.uan && holding.uan !== holding.name && `UAN ${holding.uan}`,
                  holding.member !== person && holding.member,
                  holding.nominee && `Nominee: ${holding.nominee}`,
                  pension > 0 && `Pension ${formatAmount(pension)}`,
                ])}
                key={holding.id}
                missing={gaps.some((gap) => gap.record.id === holding.id) && 'No nominee'}
                title={holdingTitle(holding)}
              >
                <strong className={styles.value}>{formatAmount(value)}</strong>
              </Item>
            )),
          ]}
        </Section>
        <div className={styles.stack}>
          <Section empty="Nothing owed." title="Loans to keep paying">
            {loans.map(({ loan, remaining, emi, dueDay }) => (
              <Item
                detail={join([
                  emi > 0 && `EMI ${formatMoney(emi)}, due on the ${ordinal(dueDay)}`,
                  loan.member !== person && loan.member,
                ])}
                key={loan.id}
                missing={remaining === null && "Its balance can't be worked out. See Loans."}
                title={loan.type}
              >
                {remaining === null ? null : (
                  <strong className={styles.value}>{formatAmount(remaining)}</strong>
                )}
              </Item>
            ))}
          </Section>

          <Section
            action={add('place', 'Add')}
            empty="Add where the will, house papers, locker key and bank passbooks are."
            title="Where things are kept"
          >
            {places.map((place) => (
              <Item detail={place.where} key={place.id} title={place.name}>
                {edit(place)}
              </Item>
            ))}
          </Section>

          <section className={`${ui.card} ${styles.print}`}>
            <strong>Keep a copy on paper</strong>
            <p className={ui.caption}>
              Your records are encrypted, so only someone with access to the app can open them. A
              printed copy covers everyone else.
            </p>
            <div className={ui.actions}>
              <button
                className={ui.button}
                onClick={() => setDialog({ kind: 'print' })}
                type="button"
              >
                <FileDown aria-hidden="true" size={16} /> Save a copy to print
              </button>
            </div>
          </section>
        </div>
      </div>

      {dialog?.kind === 'gaps' ? (
        <Modal onClose={close} title="Fill the gaps">
          <GapsForm gaps={gaps} onDone={close} />
        </Modal>
      ) : null}
      {dialog?.kind === 'print' ? (
        <Modal onClose={close} title="Save a copy to print?">
          <PrintCopy onDone={close} person={person} summary={summary} />
        </Modal>
      ) : null}
      {dialog?.kind === 'note' ? (
        <Modal
          onClose={close}
          title={
            dialog.note
              ? `Edit ${dialog.note.name}`
              : dialog.type === 'contact'
                ? 'Add a contact'
                : 'Add where something is kept'
          }
        >
          <NoteForm
            kind={dialog.type}
            onDone={close}
            {...(dialog.note ? { note: dialog.note } : {})}
          />
        </Modal>
      ) : null}
    </div>
  );
}
