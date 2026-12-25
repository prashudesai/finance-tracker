import {
  ChevronRight,
  Eye,
  EyeOff,
  LifeBuoy,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import {
  insuranceSummary,
  POLICY_KIND_LABELS,
  policyStatus,
  premiumDue,
  sortPolicies,
} from '../../domain/insurance';
import { summarizeLoans, totalOutstanding } from '../../domain/summary';
import type { Policy } from '../../schema/records';
import { useTracker, useView } from '../../store/tracker';
import { EmptyState } from '../../ui/EmptyState';
import { formatAmount, formatMoney, localDate } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import { PageHeader } from '../../ui/PageHeader';
import ui from '../../ui/ui.module.css';
import { WealthChips } from '../wealth/WealthNav';
import styles from './Insurance.module.css';
import { PolicyForm } from './PolicyForm';
import { dayAndYear, needsAction, PER, POLICY_ICONS, statusText } from './policyText';
import { RenewForm } from './RenewForm';

const VISIBLE_DIGITS = 4;

/** Hidden until asked for, so it isn't on show to someone looking over a shoulder. */
function PolicyNumber({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  const masked =
    value.length > VISIBLE_DIGITS + 2 ? `•••• ${value.slice(-VISIBLE_DIGITS)}` : '••••';
  return (
    <span className={styles.number}>
      {shown ? value : masked}
      <button
        aria-label={shown ? 'Hide policy number' : 'Show policy number'}
        className={ui.smallIcon}
        onClick={() => setShown(!shown)}
        type="button"
      >
        <Icon aria-hidden="true" size={14} />
      </button>
    </span>
  );
}

function PolicyDetails({
  policy,
  onRenew,
  onEdit,
  onDelete,
}: {
  policy: Policy;
  onRenew: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const canEdit = useTracker((state) => state.canEdit);
  const today = localDate();
  const status = policyStatus(policy, today);
  const due = premiumDue(policy);
  const dial = policy.helpline?.replace(/[^\d+]/g, '') ?? '';
  const facts: [string, ReactNode][] = [
    ['Type', POLICY_KIND_LABELS[policy.kind]],
    ...(policy.insurer ? [['Insurer', policy.insurer] as [string, ReactNode]] : []),
    ...(policy.number
      ? [
          ['Policy number', <PolicyNumber key={policy.id} value={policy.number} />] as [
            string,
            ReactNode,
          ],
        ]
      : []),
    ['Covers', policy.people.length > 0 ? policy.people.join(', ') : 'The household'],
    ['Nominee', policy.nominee || 'Not recorded'],
    ['Premium', `${formatMoney(policy.premium)} ${PER[policy.every]}`],
    ...(due ? [['Next renewal', dayAndYear(due)] as [string, ReactNode]] : []),
    ...(policy.endsOn ? [['Cover ends', dayAndYear(policy.endsOn)] as [string, ReactNode]] : []),
    ...(policy.helpline
      ? [
          [
            'Claims helpline',
            dial.length >= 3 ? (
              <a className={ui.textLink} href={`tel:${dial}`} key="call">
                <Phone aria-hidden="true" size={13} /> {policy.helpline}
              </a>
            ) : (
              policy.helpline
            ),
          ] as [string, ReactNode],
        ]
      : []),
    ...(policy.notes ? [['Notes', policy.notes] as [string, ReactNode]] : []),
  ];
  return (
    <div className={ui.page}>
      <div className={ui.split}>
        <div>
          <div className={ui.label}>Cover</div>
          <div className={ui.heroValue}>
            {policy.cover === undefined ? 'Not recorded' : formatAmount(policy.cover)}
          </div>
        </div>
        <span className={styles.status} data-tone={needsAction(status) ? 'due' : undefined}>
          {statusText(status, today)}
        </span>
      </div>
      <dl className={ui.detailList}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {canEdit ? (
        <div className={ui.actions}>
          {due && status.kind !== 'ended' ? (
            <button className={ui.button} onClick={onRenew} type="button">
              <RefreshCw aria-hidden="true" size={14} /> Mark as renewed
            </button>
          ) : null}
          <button className={ui.quiet} onClick={onEdit} type="button">
            <Pencil aria-hidden="true" size={14} /> Edit
          </button>
          <button className={ui.quiet} onClick={onDelete} type="button">
            <Trash2 aria-hidden="true" size={14} /> Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Wealth › Insurance: what the family is covered for, what it costs and what's due. */
export function InsurancePage() {
  const data = useView();
  const canEdit = useTracker((state) => state.canEdit);
  const commit = useTracker((state) => state.commit);
  const today = localDate();
  const { state: target, key } = useLocation() as {
    state: { add?: boolean; policy?: string } | null;
    key: string;
  };
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ id: string; view: 'details' | 'edit' | 'renew' } | null>(null);

  // The add menu, search and reminders land here with what to open.
  useEffect(() => {
    if (target?.add) setAdding(true);
    if (target?.policy) setOpen({ id: target.policy, view: 'details' });
  }, [target, key]);

  const summary = insuranceSummary(data.policies, today);
  const rows = sortPolicies(data.policies, today);
  const debts = totalOutstanding(summarizeLoans(data, today));
  const afterLoans = summary.life - debts;
  const chosen = data.policies.find((policy) => policy.id === open?.id);
  const close = () => setOpen(null);
  const [firstMissing] = summary.noNominee;

  const remove = (policy: Policy) => {
    if (!window.confirm(`Delete ${policy.name}? Premiums already in your expenses stay.`)) return;
    commit([{ type: 'delete', collection: 'policies', id: policy.id }]);
    close();
  };

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Protection"
        subtitle="Keep every policy, its nominee and its renewal date in one place."
        title="Wealth"
      />
      <WealthChips section="insurance" />
      {summary.running > 0 ? (
        <section aria-label="Cover" className={`${ui.hero} ${styles.summary}`}>
          <div>
            <div className={ui.caption}>Life cover</div>
            <div className={ui.heroValue}>
              {summary.life > 0 ? formatAmount(summary.life) : 'None recorded'}
            </div>
            {summary.life > 0 && debts > 0 ? (
              <div className={ui.caption}>
                {afterLoans >= 0
                  ? `${formatAmount(afterLoans)} after clearing your loans`
                  : `${formatAmount(-afterLoans)} less than your loans`}
              </div>
            ) : null}
          </div>
          <div className={styles.totals}>
            <div>
              <div className={ui.label}>Health cover</div>
              <strong>{summary.health > 0 ? formatAmount(summary.health) : 'None recorded'}</strong>
            </div>
            <div>
              <div className={ui.label}>Premiums a year</div>
              <strong>{formatMoney(summary.yearly)}</strong>
            </div>
          </div>
          {summary.overdue.length > 0 ? (
            <p className={ui.notice}>
              Counts {summary.overdue.map((policy) => policy.name).join(', ')}, past{' '}
              {summary.overdue.length === 1 ? 'its' : 'their'} renewal date. Cover may have stopped.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={ui.card}>
        <div className={ui.cardHeader}>
          <h2 style={{ fontSize: '1.2rem' }}>Policies</h2>
          {canEdit ? (
            <button className={ui.button} onClick={() => setAdding(true)} type="button">
              <Plus aria-hidden="true" size={16} /> Add policy
            </button>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <EmptyState
            action={
              <button className={ui.quiet} onClick={() => setAdding(true)} type="button">
                Add your first policy
              </button>
            }
            icon={ShieldCheck}
            text="Add life, health, car or any other cover to be reminded before it renews."
            title="No policies recorded yet."
          />
        ) : (
          <ul className={styles.list}>
            {rows.map(({ policy, status }) => {
              const Icon = POLICY_ICONS[policy.kind];
              return (
                <li key={policy.id}>
                  <button
                    className={styles.policy}
                    onClick={() => setOpen({ id: policy.id, view: 'details' })}
                    type="button"
                  >
                    <span aria-hidden="true" className={ui.rowIcon}>
                      <Icon size={18} />
                    </span>
                    <span className={styles.text}>
                      <strong>{policy.name}</strong>
                      <small>
                        {policy.cover === undefined ? '' : `${formatAmount(policy.cover)} cover · `}
                        {formatMoney(policy.premium)} {PER[policy.every]}
                      </small>
                    </span>
                    <span
                      className={styles.status}
                      data-tone={needsAction(status) ? 'due' : undefined}
                    >
                      {statusText(status, today)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {firstMissing ? (
        <button
          className={`${ui.card} ${styles.missing}`}
          onClick={() => setOpen({ id: firstMissing.id, view: canEdit ? 'edit' : 'details' })}
          type="button"
        >
          <span className={styles.text}>
            <strong>
              {summary.noNominee.length === 1
                ? '1 policy has no nominee recorded'
                : `${summary.noNominee.length} policies have no nominee recorded`}
            </strong>
            <small>{summary.noNominee.map((policy) => policy.name).join(', ')}</small>
          </span>
          <ChevronRight aria-hidden="true" size={16} />
        </button>
      ) : null}
      <Link className={`${ui.card} ${styles.emergency}`} to="/emergency">
        <span aria-hidden="true" className={ui.rowIcon}>
          <LifeBuoy size={18} />
        </span>
        <span className={styles.text}>
          <strong>Emergency summary</strong>
          <small>Policies, nominees, accounts and who to call, on one page</small>
        </span>
        <ChevronRight aria-hidden="true" size={16} />
      </Link>
      {rows.length > 0 ? (
        <p className={ui.caption}>
          Cover isn't counted in your net worth. Record a policy that builds savings, such as an
          endowment plan, under Investments too, at its current value.
        </p>
      ) : null}

      {adding && canEdit ? (
        <Modal onClose={() => setAdding(false)} title="Add a policy">
          <PolicyForm onDone={() => setAdding(false)} />
        </Modal>
      ) : null}
      {chosen && open?.view === 'details' ? (
        <Modal onClose={close} title={chosen.name}>
          <PolicyDetails
            onDelete={() => remove(chosen)}
            onEdit={() => setOpen({ id: chosen.id, view: 'edit' })}
            onRenew={() => setOpen({ id: chosen.id, view: 'renew' })}
            policy={chosen}
          />
        </Modal>
      ) : null}
      {chosen && open?.view === 'edit' ? (
        <Modal key="edit" onClose={close} title={`Edit ${chosen.name}`}>
          <PolicyForm onDone={close} policy={chosen} />
        </Modal>
      ) : null}
      {chosen && open?.view === 'renew' ? (
        <Modal key="renew" onClose={close} title={`Renew ${chosen.name}`}>
          <RenewForm onDone={close} policy={chosen} />
        </Modal>
      ) : null}
    </div>
  );
}
