import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

async function addInvestment(page: Page) {
  await page.goto('/investments');
  await page
    .getByRole('button', { name: /^Add( investment)?$/ })
    .first()
    .click();
  return page.getByRole('dialog', { name: 'Add investment' });
}

test('a fund is linked to its price, and its value follows it', async ({ page }) => {
  const asked: string[] = [];
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await page.route('https://api.mfapi.in/**', async (route) => {
    const url = route.request().url();
    asked.push(url);
    const json = url.includes('/search')
      ? [{ schemeCode: 123, schemeName: 'Sample Flexi Cap - Direct - Growth' }]
      : { data: [{ date: yesterday.split('-').reverse().join('-'), nav: '50.00000' }] };
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });

  const dialog = await addInvestment(page);
  await dialog.getByRole('radio', { name: /Mutual Funds/ }).click();
  await dialog.getByLabel('Investment Name').fill('Sample Flexi Cap');
  await dialog.getByLabel('Invested Amount (₹)').fill('4000');
  await dialog.getByLabel('Current Value (₹)').fill('4100');
  await dialog.getByLabel('Purchase Date').fill('2026-01-05');
  await dialog.getByText(/Follow a fund’s daily price/).click();
  await dialog.getByRole('button', { name: 'Search' }).click();
  await dialog.getByRole('button', { name: /Sample Flexi Cap - Direct/ }).click();

  // Units are needed before it saves.
  await dialog.getByRole('button', { name: 'Save investment' }).click();
  await expect(dialog.getByText('Enter the units you hold, or remove the fund.')).toBeVisible();
  await dialog.getByLabel('Units you hold now').fill('100.5');
  await dialog.getByRole('button', { name: 'Save investment' }).click();

  const prices = page.getByRole('region', { name: 'Fund prices' });
  await prices.getByRole('button', { name: 'Update fund prices' }).click();
  await expect(prices.getByText('1 updated.')).toBeVisible();
  await prices.getByRole('button', { name: 'Update fund prices' }).click();
  await expect(prices.getByText('1 already at the latest price.')).toBeVisible();

  // Only the fund was looked up: no units or amounts left the device.
  expect(asked.length).toBe(3);
  for (const url of asked) expect(url).not.toMatch(/100\.5|4000|4100/);
});

test('a price list that can’t be reached says so', async ({ page }) => {
  await page.route('https://api.mfapi.in/**', (route) => route.abort());
  const dialog = await addInvestment(page);
  await dialog.getByLabel('Investment Name').fill('Anything');
  await dialog.getByText(/Follow a fund’s daily price/).click();
  await dialog.getByRole('button', { name: 'Search' }).click();
  await expect(dialog.getByText(/couldn’t be reached/)).toBeVisible();
});
