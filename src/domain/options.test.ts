import { describe, expect, test } from 'vitest';
import { addFamilyName, frequentCategories } from './options';

describe('addFamilyName', () => {
  test('adds a name to an existing list', () => {
    expect(addFamilyName(['Asha'], ' Priya ', 'Asha Rao')).toEqual(['Asha', 'Priya']);
  });

  test('the first name brings the account holder, so there is a choice', () => {
    expect(addFamilyName([], 'Priya', 'Asha Rao')).toEqual(['Asha', 'Priya']);
  });

  test('never uses an email address as a name', () => {
    expect(addFamilyName([], 'Priya', 'asha@example.test')).toEqual(['Priya']);
  });

  test('keeps the list as it is for a name already there, or a blank', () => {
    expect(addFamilyName(['Asha'], 'ASHA', 'Asha Rao')).toEqual(['Asha']);
    expect(addFamilyName([], 'Asha', 'Asha Rao')).toEqual(['Asha']);
    expect(addFamilyName(['Asha'], '  ', 'Asha Rao')).toEqual(['Asha']);
  });
});

test('the categories used most come first, without schedules, old entries or removed ones', () => {
  const row = (category: string, date: string, recurringMonth?: string) => ({
    category,
    date,
    ...(recurringMonth ? { recurringMonth } : {}),
  });
  const rows = [
    row('Fuel', '2026-10-01'),
    row('Food', '2026-09-01'),
    row('Food', '2026-10-02'),
    row('Rent', '2026-10-05'),
    row('Gym', '2026-10-05', '2026-10'),
    row('Gym', '2026-09-05', '2026-09'),
    row('Gym', '2026-08-05', '2026-08'),
    row('Travel', '2025-10-01'),
    row('Travel', '2025-09-01'),
    row('Travel', '2025-08-01'),
    row('Gone', '2026-10-01'),
  ];
  const choices = ['Food', 'Fuel', 'Gym', 'Rent', 'Travel'];
  expect(frequentCategories(rows, choices, '2026-10-20')).toEqual(['Food', 'Rent', 'Fuel']);
  expect(frequentCategories(rows, choices, '2026-10-20', 2)).toEqual(['Food', 'Rent']);
});
