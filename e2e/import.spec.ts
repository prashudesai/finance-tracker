import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

// The preview asks to approve a sample family member. It's set aside whenever it appears.
test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

async function choose(page: Page, file: string) {
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: /Import a statement/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Import statement' });
  await dialog.locator('input[type=file]').setInputFiles(fixture(file));
  return dialog;
}

test('a CSV statement is checked, sorted and added', async ({ page }) => {
  const dialog = await choose(page, 'statement.csv');
  await expect(dialog.getByText('statement.csv')).toBeVisible();
  await expect(dialog.getByText('1 row couldn’t be read')).toBeVisible();
  await expect(
    dialog.getByText(/Every amount agrees with the statement’s running balance/),
  ).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'To add · 5' })).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'Left out · 5' })).toBeVisible();

  // Choosing a category for one Swiggy order sets the other.
  const categories = dialog.getByRole('combobox', { name: 'Expense category' });
  await categories.nth(0).selectOption('Entertainment');
  await expect(dialog.getByText('Entertainment set for 1 more from SWIGGY.')).toBeVisible();
  await expect(categories.nth(1)).toHaveValue('Entertainment');

  await dialog.getByRole('tab', { name: /Left out/ }).click();
  await expect(dialog.getByText(/Credit card bill: import the card’s statement/)).toBeVisible();

  await dialog.getByRole('button', { name: 'Add 5' }).click();
  await expect(dialog.getByRole('group', { name: 'Confirm' })).toContainText('Add 5 entries?');
  await dialog.getByRole('button', { name: 'Yes, add 5' }).click();
  await expect(dialog.getByText('Added 5 entries')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();

  // Importing the same file again finds them all recorded.
  await page.getByRole('button', { name: /Import a statement/ }).click();
  await page
    .getByRole('dialog', { name: 'Import statement' })
    .locator('input[type=file]')
    .setInputFiles(fixture('statement.csv'));
  await expect(page.getByRole('tab', { name: 'To add · 0' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Recorded · 5' })).toBeVisible();
});

test('the tabs above the entries each stay on one line, at any text size', async ({ page }) => {
  // All four tabs show only once some entries are already recorded.
  const first = await choose(page, 'statement.csv');
  await first.getByRole('button', { name: 'Add 5' }).click();
  await first.getByRole('button', { name: 'Yes, add 5' }).click();
  await first.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Import a statement/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Import statement' });
  await dialog.locator('input[type=file]').setInputFiles(fixture('statement.csv'));
  const tabs = dialog.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for (const scale of ['1', '1.3']) {
    await page.evaluate((value) => {
      const root = document.documentElement.style;
      root.fontSize = `${Number(value) * 100}%`;
      root.setProperty('--text-scale', value);
    }, scale);
    for (const tab of await tabs.all()) {
      // One line of text is one box; a wrapped one is two or more.
      const lines = await tab.evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
      });
      expect(lines, `${await tab.textContent()} at ${scale}`).toBe(1);
    }
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('a PDF statement is read into the same columns', async ({ page }) => {
  const dialog = await choose(page, 'statement.pdf');
  await expect(dialog.getByText(/5 transactions/)).toBeVisible();
  await expect(
    dialog.getByText(/Every amount agrees with the statement’s running balance/),
  ).toBeVisible();
  await expect(dialog.getByText('APOLLO PHARMACY KORAMANGALA in Koramangala branch')).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'To add · 4' })).toBeVisible();
});

test('a credit card statement picks every purchase and asks before adding', async ({ page }) => {
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: /Import a statement/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Import statement' });
  await dialog.getByRole('radio', { name: 'Credit card' }).click();
  await dialog.locator('input[type=file]').setInputFiles(fixture('card-statement.pdf'));
  await expect(dialog.getByText(/6 transactions/)).toBeVisible();
  // Four purchases to add and a refund to take off one; the payment to the card is left out.
  await expect(dialog.getByRole('tab', { name: 'To add · 5' })).toBeVisible();
  await expect(dialog.getByText('₹1,900 after its refund')).toBeVisible();
  await expect(dialog.getByText(/Refund, comes off AMAZON PAY INDIA PRIVATE/)).toBeVisible();
  await expect(dialog.getByText(/Purchases total ₹6,490/)).toBeVisible();
  await dialog.getByRole('tab', { name: /Left out/ }).click();
  await expect(dialog.getByText(/Payment to the card/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Add 4' }).click();
  const confirm = dialog.getByRole('group', { name: 'Confirm' });
  await expect(confirm).toContainText('Add 4 entries?');
  await expect(confirm).toContainText('4 to spending, ₹6,191 · 1 refund taken off');
  await confirm.getByRole('button', { name: 'Yes, add 4' }).click();
  await expect(dialog.getByText('Added 4 entries')).toBeVisible();
});

test('an Excel statement is read, and can fill in month balances', async ({ page }) => {
  const dialog = await choose(page, 'statement.xlsx');
  await expect(dialog.getByText(/3 transactions/)).toBeVisible();
  await expect(
    dialog.getByText(/Every amount agrees with the statement’s running balance/),
  ).toBeVisible();
  await dialog.getByText(/Fill in bank balances/).click();
  const balance = dialog.getByRole('checkbox', { name: /Start of November 2026: ₹49,550/ });
  await expect(balance).not.toBeChecked();
  await balance.check();
  await dialog.getByRole('button', { name: /^Add \d/ }).click();
  await expect(dialog.getByRole('group', { name: 'Confirm' })).toContainText('1 bank balance');
  await dialog.getByRole('button', { name: /^Yes, add/ }).click();
  await expect(dialog.getByText(/1 bank balance set/)).toBeVisible();
});

test('a locked PDF asks for its password', async ({ page }) => {
  const dialog = await choose(page, 'statement-locked.pdf');
  const field = dialog.getByLabel('Statement password');
  await field.fill('wrong');
  await dialog.getByRole('button', { name: 'Open' }).click();
  await expect(dialog.getByText(/That password didn’t open it/)).toBeVisible();
  await field.fill('ABCD1234');
  await dialog.getByRole('button', { name: 'Open' }).click();
  await expect(dialog.getByText(/5 transactions/)).toBeVisible();
});

test('a file that isn’t a statement says so', async ({ page }) => {
  const dialog = await choose(page, '../app.spec.ts');
  await expect(dialog.getByRole('alert')).toBeVisible();
});
