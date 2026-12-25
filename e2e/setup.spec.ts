import { expect, test } from '@playwright/test';

/** The app as a new person sees it, with nothing recorded. */

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
  await page.goto('/?empty');
});

test('setup gives the right net worth, and its message does not cover the tour', async ({
  page,
}) => {
  const setup = page.getByRole('region', { name: 'Set up your finances' });
  await setup.getByLabel('First name').fill('Asha');
  await setup.getByRole('button', { name: 'Continue' }).click();
  await setup.getByRole('button', { name: 'Add income' }).click();
  const income = page.getByRole('dialog', { name: 'Add income' });
  await income.getByLabel('Amount (₹)').fill('120000');
  await income.getByRole('button', { name: 'Add income' }).click();
  await setup.getByRole('button', { name: 'Skip step' }).click();
  await setup.getByRole('button', { name: 'Add investment' }).click();
  const holding = page.getByRole('dialog', { name: 'Add investment' });
  await holding.getByLabel('Investment Name').fill('Old FD');
  await holding.getByLabel('Invested Amount (₹)').fill('500000');
  await holding.getByLabel('Current Value (₹)').fill('500000');
  await holding.getByRole('button', { name: 'Save investment' }).click();
  await setup.getByRole('button', { name: 'Skip step' }).click();
  await setup.getByRole('button', { name: 'Set bank balance' }).click();
  const bank = page.getByRole('dialog', { name: 'Set bank balance' });
  await expect(bank.getByLabel('In the bank today (₹)')).toBeFocused();
  await bank.getByLabel('In the bank today (₹)').fill('250000');
  await bank.getByRole('button', { name: 'Save bank balance' }).click();
  await setup.getByRole('button', { name: 'Finish' }).click();
  await page
    .getByRole('region', { name: 'App tour' })
    .getByRole('button', { name: 'Next' })
    .click({ timeout: 2000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Money' })).toBeVisible();
  await page.getByRole('link', { name: 'Home' }).first().click();
  await expect(page.getByRole('region', { name: 'Net worth' })).toContainText('₹7,50,000');
});

test('no empty page scrolls sideways', async ({ page }) => {
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page
    .getByRole('region', { name: 'App tour' })
    .getByRole('button', { name: 'Skip' })
    .click();
  await expect(page.getByRole('region', { name: 'Finish setting up' })).toBeVisible();
  for (const path of [
    '/',
    '/analytics',
    '/analytics/mix',
    '/analytics/projection',
    '/analytics/budget',
  ]) {
    await page.goto(`${path}?empty`);
    await expect(page.locator('main')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  }
});
