import { z } from 'zod';
import { addDays, isValidDate } from '../domain/calendar';
import type { FundPrice } from '../domain/fundPrices';

/**
 * Published prices of Indian mutual funds and ETFs, from mfapi.in, a free public copy of
 * AMFI's daily list. It's told only which fund to look up: never units, amounts, names or who
 * is asking. Nothing is fetched until someone presses a button.
 */
const SERVICE = 'https://api.mfapi.in/mf';
const TIMEOUT = 15_000;

const fundsSchema = z.array(z.object({ schemeCode: z.number(), schemeName: z.string() }));
export interface FundMatch {
  code: number;
  name: string;
}

const pricesSchema = z.object({
  data: z.array(z.object({ date: z.string(), nav: z.string() })),
});

async function get(path: string): Promise<unknown> {
  const response = await fetch(`${SERVICE}${path}`, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`The price service answered ${response.status}.`);
  return response.json();
}

export async function searchFunds(query: string): Promise<FundMatch[]> {
  const found = fundsSchema.parse(await get(`/search?q=${encodeURIComponent(query)}`));
  return found.map((row) => ({ code: row.schemeCode, name: row.schemeName }));
}

/** Prices since a little before `from`, so the latest is there after a run of holidays. */
export async function fundPrices(code: number, from: string, today: string): Promise<FundPrice[]> {
  const start = addDays(from < today ? from : today, -14);
  const { data } = pricesSchema.parse(await get(`/${code}?startDate=${start}&endDate=${today}`));
  return data.flatMap((row) => {
    // Written 24-12-2026.
    const date = row.date.split('-').reverse().join('-');
    const price = Number(row.nav);
    return isValidDate(date) && price > 0 ? [{ date, price }] : [];
  });
}
