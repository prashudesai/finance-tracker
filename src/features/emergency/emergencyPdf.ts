import { POLICY_KIND_LABELS } from '../../domain/insurance';
import type { EmergencySummary } from '../../domain/emergency';
import { ordinal } from '../../ui/format';
import type { PdfSection } from '../../ui/pdf';
import { dayAndYear } from '../insurance/policyText';
import { holdingTitle } from './emergencyText';

const rupees = (value: number) => `Rs ${Math.round(value).toLocaleString('en-IN')}`;
const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
const lines = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join('\n');

/** What goes on paper, in the order someone would need it. */
export function emergencySections(summary: EmergencySummary): PdfSection[] {
  const { policies, holdings, loans, contacts, places, gaps } = summary;
  // Said only where it matters, so a car policy or gold isn't reported as missing one.
  const nominee = (id: string, name: string | undefined) =>
    name
      ? `Nominee: ${name}`
      : gaps.some((gap) => gap.record.id === id && gap.field === 'nominee') &&
        'Nominee: not recorded';
  return [
    {
      title: 'Who to call',
      empty: 'Nobody recorded.',
      rows: contacts.map(({ name, role, phone }) => ({
        title: name,
        detail: role ?? '',
        value: phone,
      })),
    },
    {
      title: 'Insurance to claim on',
      empty: 'No policies recorded.',
      rows: policies.map(({ policy, status }) => ({
        title: policy.name,
        detail: lines([
          join([
            `${POLICY_KIND_LABELS[policy.kind]} insurance`,
            policy.insurer,
            policy.number ? `Policy no. ${policy.number}` : 'Policy number not recorded',
          ]),
          join([
            nominee(policy.id, policy.nominee),
            policy.helpline && `Claims: ${policy.helpline}`,
          ]),
          `Covers ${policy.people.length > 0 ? policy.people.join(', ') : 'the household'}`,
          status.kind === 'overdue' &&
            `Was due on ${dayAndYear(status.date)}, so check it is still running`,
        ]),
        value: policy.cover === undefined ? '' : rupees(policy.cover),
      })),
    },
    {
      title: 'Investments and accounts',
      empty: 'None recorded.',
      rows: [
        ...(summary.bank === null
          ? []
          : [
              {
                title: 'Bank balance',
                detail: "All the household's accounts together",
                value: rupees(summary.bank),
              },
            ]),
        ...holdings.map(({ holding, value, pension }) => ({
          title: holdingTitle(holding),
          detail: join([
            holding.kind === 'investment' && holding.type,
            holding.uan && holding.uan !== holding.name && `UAN ${holding.uan}`,
            `In the name of ${holding.member}`,
            nominee(holding.id, holding.nominee),
            pension > 0 && `Pension balance ${rupees(pension)}`,
            holding.maturity && `Matures ${dayAndYear(holding.maturity)}`,
          ]),
          value: rupees(value),
        })),
      ],
    },
    {
      title: 'Loans to keep paying',
      empty: 'Nothing owed.',
      rows: loans.map(({ loan, remaining, emi, dueDay }) => ({
        title: loan.type,
        detail: join([
          loan.member && `In the name of ${loan.member}`,
          emi > 0 && `EMI ${rupees(emi)}, due on the ${ordinal(dueDay)}`,
        ]),
        value: remaining === null ? 'Ask the lender' : `${rupees(remaining)} owed`,
      })),
    },
    {
      title: 'Where things are kept',
      empty: 'Nothing recorded.',
      rows: places.map(({ name, where }) => ({ title: name, detail: where, value: '' })),
    },
  ];
}
