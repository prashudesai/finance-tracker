import { z } from 'zod';
import { isValidDate, isValidMonth } from '../domain/calendar';

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

export const date = z.string().refine(isValidDate, 'Enter a valid date.');

export const month = z.string().refine(isValidMonth, 'Enter a valid month.');

export const number = z.number({ error: 'Enter a number.' }).finite();

export const money = number
  .nonnegative('Enter zero or more.')
  .max(1e12, 'That amount is too large.');

export const positiveMoney = number
  .positive('Enter an amount above zero.')
  .max(1e12, 'That amount is too large.');

export const name = z
  .string()
  .trim()
  .min(1, 'This field is required.')
  .max(100, 'Use 100 characters or fewer.');

export const notes = z.string().max(500, 'Use 500 characters or fewer.');
