export type Direction = 'in' | 'out';

import { roundMoney } from '../calendar';
export interface ParsedAmount {
  value: number;
  /** A Dr or Cr written with the amount, or a sign. */
  hint: Direction | null;
}

/**
 * An amount cell: 1,23,456.78, ₹500, Rs. 500, INR 500, 500.00 Cr, 500 Dr, -500 or (500).
 * Blank, a dash or zero reads as no amount.
 */
export function parseAmount(input: string): ParsedAmount | null {
  let value = input.trim();
  if (!value || /^[-–—]+$/.test(value)) return null;
  let hint: Direction | null = null;
  // Cr or Dr, or a lone C or D after a space as some card statements write it.
  const suffix = /\s*\(?(cr|dr)\)?\.?$/i.exec(value) ?? /\s+(c|d)$/i.exec(value);
  if (suffix) {
    hint = suffix[1]?.toLowerCase().startsWith('c') ? 'in' : 'out';
    value = value.slice(0, suffix.index);
  }
  const prefix = /^(cr|dr)\.?\s*/i.exec(value);
  if (prefix) {
    hint = prefix[1]?.toLowerCase() === 'cr' ? 'in' : 'out';
    value = value.slice(prefix[0].length);
  }
  value = value.replace(/₹|rs\.?|inr/gi, '').replace(/[,\s]/g, '');
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  if (value.startsWith('-')) {
    negative = true;
    value = value.slice(1);
  } else if (value.startsWith('+')) {
    value = value.slice(1);
    hint = hint ?? 'in';
  }
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const amount = roundMoney(Number(value));
  if (negative) hint = hint ?? 'out';
  return { value: amount, hint };
}
