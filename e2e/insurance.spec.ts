import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

test('a renewal is marked from Wealth, and its premium reaches Money', async ({ page }) => {
  await page.goto('/debts');
  await page
    .getByRole('navigation', { name: 'Wealth sections' })
    .getByRole('link', { name: 'Insurance' })
    .click();
  await expect(page.getByRole('region', { name: 'Cover' })).toContainText('₹1.5 Cr');
  const row = page.getByRole('button', { name: /^Family health/ });
  await expect(row).toContainText('Due in 12 days');
  await row.click();
  await page
    .getByRole('dialog', { name: 'Family health' })
    .getByRole('button', { name: 'Mark as renewed' })
    .click();
  const form = page.getByRole('dialog', { name: 'Renew Family health' });
  await expect(form.getByRole('checkbox')).toBeChecked();
  await form.getByRole('button', { name: 'Mark as renewed' }).click();
  await expect(form).toBeHidden();
  await expect(row).not.toContainText('in 12 days');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Money' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Money' })).toBeVisible();
  // Phones show income first, with expenses behind a switch.
  const expenses = page.getByRole('button', { name: 'Expenses', exact: true });
  if (await expenses.isVisible()) await expenses.click();
  await expect(page.getByText('Health insurance').filter({ visible: true }).first()).toBeVisible();
});

test('every part of Wealth is in sight on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/investments', '/debts', '/insurance']) {
    await page.goto(path);
    const chips = page.getByRole('navigation', { name: 'Wealth sections' });
    await expect(chips).toBeVisible();
    expect(
      await chips.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
});

test('the insurance forms fit the screen', async ({ page }) => {
  await page.goto('/insurance');
  await page.getByRole('button', { name: 'Add policy' }).click();
  const form = page.getByRole('dialog', { name: 'Add a policy' });
  await expect(form).toBeVisible();
  expect(
    await form.evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
});
