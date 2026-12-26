import type { Contribution, Holding, Withdrawal } from '../schema/holdings';
import { priceUpdate, unitsOn, type FundPrice } from './fundPrices';
import { holdingValue } from './holdings';

const fund = {
  id: 'mf',
  kind: 'investment',
  type: 'Mutual Funds',
  name: 'Flexi Cap',
  member: 'A',
  date: '2025-01-01',
  openingInvested: 8_000,
  openingValue: 10_000,
  monthly: 0,
  autoContribute: false,
  fund: { code: 1, name: 'Flexi Cap', units: 100, asOf: '2026-12-01' },
} as Holding;
// No price on the 5th and 6th, a weekend.
const prices: FundPrice[] = [
  { date: '2026-12-08', price: 125 },
  { date: '2026-12-07', price: 120 },
  { date: '2026-12-04', price: 110 },
  { date: '2026-12-01', price: 100 },
];
const oldest = [...prices].reverse();
const put = (id: string, date: string, amount: number): Contribution => ({
  id,
  holdingId: 'mf',
  date,
  amount,
  automatic: false,
});
const none = { contributions: [], withdrawals: [] as Withdrawal[], valuations: [] };

test('units grow by what each contribution bought, at the next price there is', () => {
  const contributions = [
    put('a', '2026-12-01', 5_000), // Already in the units counted that day.
    put('b', '2026-12-05', 1_200), // Saturday: bought at Monday's 120.
  ];
  expect(unitsOn(fund, { ...none, contributions }, oldest, '2026-12-08')).toBe(110);
  const withdrawals = [{ id: 'w', holdingId: 'mf', date: '2026-12-07', amount: 2_400 }];
  expect(unitsOn(fund, { ...none, withdrawals }, oldest, '2026-12-08')).toBe(80);
});

test('the latest price gives a value check on its own day', () => {
  expect(priceUpdate(fund, none, prices, '2026-12-09')).toEqual({
    kind: 'update',
    valuation: { id: 'nav-mf-2026-12-08', holdingId: 'mf', date: '2026-12-08', value: 12_500 },
  });
});

test('money added after the latest price counts once, on top', () => {
  const contributions = [put('c', '2026-12-09', 1_000)];
  const answer = priceUpdate(fund, { ...none, contributions }, prices, '2026-12-09');
  if (answer.kind !== 'update') throw new Error(answer.kind);
  expect(answer.valuation.value).toBe(12_500);
  const data = { contributions, valuations: [answer.valuation] };
  expect(holdingValue(fund, data, '2026-12-09')).toBe(13_500);
});

test('a check on that day or later is never replaced', () => {
  const check = { id: 'v', holdingId: 'mf', date: '2026-12-08', value: 1 };
  expect(priceUpdate(fund, { ...none, valuations: [check] }, prices, '2026-12-09').kind).toBe(
    'current',
  );
});

test('units counted after the latest price are valued at it, unless money moved between', () => {
  const later = {
    ...fund,
    fund: { code: 1, name: 'Flexi Cap', units: 100, asOf: '2026-12-10' },
  };
  expect(priceUpdate(later, none, prices, '2026-12-10')).toMatchObject({
    valuation: { value: 12_500 },
  });
  const contributions = [put('d', '2026-12-09', 1_000)];
  expect(priceUpdate(later, { ...none, contributions }, prices, '2026-12-10').kind).toBe('current');
});

test('no prices, or no linked fund, changes nothing', () => {
  expect(priceUpdate(fund, none, [], '2026-12-09').kind).toBe('unavailable');
  const plain = { ...fund };
  delete plain.fund;
  expect(priceUpdate(plain, none, prices, '2026-12-09').kind).toBe('unavailable');
});
