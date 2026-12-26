import { expect, test } from 'vitest';
import { OPTIONS, returnsText } from './options';

test('a rate the government sets says how long it holds, and that it may have changed after', () => {
  const { pomis, govtBonds, deposits } = OPTIONS;
  const until = pomis.setRate?.until ?? '';
  expect(returnsText(pomis, until)).toBe('7.4% a year until 31 Dec 2026');
  expect(returnsText(pomis, '2027-01-01')).toBe(
    '7.4% a year up to 31 Dec 2026, and may have changed since',
  );
  expect(returnsText(govtBonds, until)).toMatch(/Savings Bonds: 8\.05% until 31 Dec 2026$/);
  expect(returnsText(deposits, '2030-01-01')).toBe(deposits.returns);
});
