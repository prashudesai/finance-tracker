import { Bike, Car, HeartPulse, Home, ShieldCheck, Umbrella, type LucideIcon } from 'lucide-react';
import type { PolicyStatus } from '../../domain/insurance';
import type { Policy } from '../../schema/records';
import { formatDay } from '../../ui/format';

export const POLICY_ICONS: Record<Policy['kind'], LucideIcon> = {
  life: ShieldCheck,
  health: HeartPulse,
  car: Car,
  bike: Bike,
  home: Home,
  other: Umbrella,
};

export const EVERY_LABELS: Record<Policy['every'], string> = {
  year: 'Yearly',
  half: 'Every 6 months',
  quarter: 'Every 3 months',
  month: 'Monthly',
  once: 'Paid once',
};

/** After an amount, such as "₹24,000 a year". */
export const PER: Record<Policy['every'], string> = {
  year: 'a year',
  half: 'every 6 months',
  quarter: 'every 3 months',
  month: 'a month',
  once: 'paid once',
};

export const dayAndYear = (date: string) => `${formatDay(date)} ${date.slice(0, 4)}`;

/** A date in this year needs no year. */
const shortDate = (date: string, today: string) =>
  date.slice(0, 4) === today.slice(0, 4) ? formatDay(date) : dayAndYear(date);

const inDays = (days: number) =>
  days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;

export function statusText(status: PolicyStatus, today: string) {
  switch (status.kind) {
    case 'overdue':
      return `Was due ${shortDate(status.date, today)}`;
    case 'due':
      return `Due ${inDays(status.days)}`;
    case 'upcoming':
      return `Due ${shortDate(status.date, today)}`;
    case 'ending':
      return `Ends ${inDays(status.days)}`;
    case 'ended':
      return `Ended ${shortDate(status.date, today)}`;
    case 'paid':
      return status.date ? `Until ${shortDate(status.date, today)}` : 'Fully paid';
  }
}

export const needsAction = (status: PolicyStatus) =>
  status.kind === 'overdue' || status.kind === 'due' || status.kind === 'ending';
