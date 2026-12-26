export interface ColumnMap {
  date: number;
  description: number;
  debit?: number;
  credit?: number;
  amount?: number;
  direction?: number;
  balance?: number;
  reference?: number;
}

// ---------------------------------------------------------------------------------------------
// Columns

export const key = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');

type Role = keyof ColumnMap;

/** Which role a header cell plays, if any. Order matters: the more specific tests come first. */
function roleOf(header: string): Role | 'valueDate' | null {
  const value = key(header);
  if (!value) return null;
  if (value.includes('valuedate') || value === 'valuedt') return 'valueDate';
  if (
    [
      'date',
      'txndate',
      'trandate',
      'transactiondate',
      'postingdate',
      'postdate',
      'bookingdate',
    ].includes(value) ||
    (value.endsWith('date') && value.length <= 16)
  )
    return 'date';
  if (value.startsWith('balance') || value.endsWith('balance') || value === 'bal') return 'balance';
  if (
    value === 'drcr' ||
    value === 'crdr' ||
    value === 'debitcredit' ||
    value === 'type' ||
    value === 'transactiontype' ||
    value === 'txntype'
  )
    return 'direction';
  if (
    value.includes('withdraw') ||
    value.startsWith('debit') ||
    value === 'dr' ||
    value === 'dramount' ||
    value === 'amountdr' ||
    value === 'paidout' ||
    value === 'moneyout'
  )
    return 'debit';
  if (
    value.includes('deposit') ||
    value.startsWith('credit') ||
    value === 'cr' ||
    value === 'cramount' ||
    value === 'amountcr' ||
    value === 'paidin' ||
    value === 'moneyin'
  )
    return 'credit';
  if (
    [
      'narration',
      'description',
      'particulars',
      'details',
      'transactiondetails',
      'remarks',
      'transactionremarks',
      'transactiondescription',
      'transactionparticulars',
    ].includes(value)
  )
    return 'description';
  if (
    value === 'amount' ||
    value.startsWith('amount') ||
    value === 'transactionamount' ||
    value === 'amt'
  )
    return 'amount';
  if (
    value.includes('chq') ||
    value.includes('cheque') ||
    value.startsWith('ref') ||
    value.includes('refno') ||
    value === 'utr'
  )
    return 'reference';
  return null;
}

/** The columns a header row names, or null when it isn't a statement's header. */
export function columnsOf(cells: string[]): ColumnMap | null {
  const found: Partial<Record<Role | 'valueDate', number>> = {};
  cells.forEach((cell, index) => {
    const role = roleOf(cell);
    if (role && found[role] === undefined) found[role] = index;
  });
  const date = found.date ?? found.valueDate;
  if (date === undefined || found.description === undefined) return null;
  const hasAmounts =
    (found.debit !== undefined && found.credit !== undefined) || found.amount !== undefined;
  if (!hasAmounts) return null;
  return {
    date,
    description: found.description,
    ...(found.debit !== undefined && found.credit !== undefined
      ? { debit: found.debit, credit: found.credit }
      : {}),
    ...(found.amount !== undefined ? { amount: found.amount } : {}),
    ...(found.direction !== undefined ? { direction: found.direction } : {}),
    ...(found.balance !== undefined ? { balance: found.balance } : {}),
    ...(found.reference !== undefined ? { reference: found.reference } : {}),
  };
}

/** The first row, among the first 80, that reads as a statement's header. */
export function findHeader(rows: string[][]) {
  for (let index = 0; index < Math.min(rows.length, 80); index++) {
    const columns = columnsOf(rows[index] ?? []);
    if (columns) return { index, columns };
  }
  return null;
}
