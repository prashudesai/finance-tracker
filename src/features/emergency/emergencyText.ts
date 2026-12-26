import { holdingLabel } from '../../domain/analytics/positions';
import type { EmergencyGap } from '../../domain/emergency';
import type { Holding } from '../../schema/holdings';

/** An account known by its number still says what it is, such as "PF · 100200300400". */
export const holdingTitle = (holding: Holding) => holdingLabel(holding);

const GAP_WORDS: Record<EmergencyGap['field'], [string, string]> = {
  nominee: ['nominee', 'nominees'],
  helpline: ['claims number', 'claims numbers'],
  people: ['person covered', 'people covered'],
};

/** What's missing, counted by kind: "2 nominees and 1 claims number". */
export function gapsText(gaps: readonly EmergencyGap[]) {
  const parts = (['nominee', 'helpline', 'people'] as const).flatMap((field) => {
    const count = gaps.filter((gap) => gap.field === field).length;
    const [one, many] = GAP_WORDS[field];
    return count === 0 ? [] : [`${count} ${count === 1 ? one : many}`];
  });
  return parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** The digits to dial, or null for text that isn't a phone number. */
export function dialable(phone: string | undefined) {
  const digits = phone?.replace(/[^\d+]/g, '') ?? '';
  return digits.length >= 3 ? digits : null;
}
