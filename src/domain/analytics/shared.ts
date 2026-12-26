export const inMonth = (date: string, month: string) => date.startsWith(month);

export const inRange = (date: string, start: string, end: string) => date >= start && date <= end;

export const sumAmount = (rows: { amount: number }[]) =>
  rows.reduce((sum, row) => sum + row.amount, 0);
