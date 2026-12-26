import { expect, test, type Page } from '@playwright/test';

/** Everyday tasks: adding, finding and reviewing, with as few taps as they should take. */

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

const add = async (page: Page, name: string) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add record' }).click();
  await page.getByRole('button', { name, exact: true }).click();
};

test('an expense is the amount, a category and Add', async ({ page, isMobile }) => {
  await add(page, 'Expense or loan payment');
  const dialog = page.getByRole('dialog', { name: 'Add Expense' });
  const amount = dialog.getByLabel('Amount (₹)');
  await expect(amount).toBeFocused();
  // Key by key, so the commas move under the cursor.
  await page.keyboard.type('123456');
  await expect(amount).toHaveValue('1,23,456');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('9');
  await expect(amount).toHaveValue('19,23,456');
  await page.keyboard.press('Backspace');
  await expect(amount).toHaveValue('1,23,456');
  await page.keyboard.press('Delete');
  await expect(amount).toHaveValue('13,456');
  if (isMobile) await expect(dialog.getByLabel('Date', { exact: true })).toBeHidden();
  await dialog.getByRole('radio', { name: 'Transport' }).click();
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('₹13,456').first()).toBeVisible();
});

test('money goes into an investment without finding it first', async ({ page }) => {
  await add(page, 'Money into an investment');
  const dialog = page.getByRole('dialog', { name: 'Money into an investment' });
  await dialog.getByLabel('Which one?').selectOption({ label: 'Balanced Index Fund' });
  await dialog.getByLabel('Amount (₹)').fill('50000');
  await dialog.getByRole('button', { name: 'Save contribution' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Added contribution' })).toBeVisible();
});

test('a statement import starts from the + menu', async ({ page }) => {
  await add(page, 'Import a statement');
  await expect(page.getByRole('dialog', { name: 'Import statement' })).toBeVisible();
});

test('search is in the header, without scrolling to the end of a page', async ({ page }) => {
  await page.goto('/investments');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('transport');
  await expect(dialog.getByRole('button', { name: 'Open' }).first()).toBeVisible();
});

test('ordinary months are reviewed together, and Undo brings them back', async ({ page }) => {
  await page.goto('/cash-flow');
  const list = page.getByRole('button', { name: /months to review/ });
  const before = await list.innerText();
  await list.click();
  const dialog = page.getByRole('dialog', { name: 'Months to review' });
  const mark = dialog.getByRole('button', { name: /^Mark \d+ months reviewed$/ });
  const count = Number((await mark.innerText()).match(/\d+/)?.[0]);
  expect(count).toBeGreaterThan(2);
  await dialog.getByRole('checkbox').first().uncheck();
  await dialog.getByRole('button', { name: `Mark ${count - 1} months reviewed` }).click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(list).not.toHaveText(before, { useInnerText: true });
  await page
    .getByRole('status')
    .filter({ hasText: `Reviewed ${count - 1} months` })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(list).toHaveText(before, { useInnerText: true });
});

test('balance history on a phone is a line a month, opening for its figures', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'A computer has room for the table');
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: 'View balance history' }).click();
  const dialog = page.getByRole('dialog', { name: 'Balance history' });
  const line = dialog.getByRole('listitem').first();
  expect((await line.boundingBox())?.height).toBeLessThan(70);
  const remove = line.getByRole('button', { name: /^Delete opening balance/ });
  await expect(remove).toBeHidden();
  await line.locator('summary').click();
  await expect(line.getByText('Opening balance')).toBeVisible();
  await expect(remove).toBeVisible();
});

test('a goal’s plan reads as sentences, not one piece a line', async ({ page }) => {
  await page.goto('/analytics/goals');
  await page.getByText("Riya's college").first().click();
  const sentence = page.getByText(/^Heading for/).first();
  await expect(sentence).toBeVisible();
  const { height, line } = await sentence.evaluate((node) => ({
    height: node.getBoundingClientRect().height,
    line: Number.parseFloat(getComputedStyle(node).fontSize) * 1.7,
  }));
  // One line, or two on a narrow card; the three pieces used to take three.
  expect(height).toBeLessThan(line * 2);
});

test('the loan form shows the essentials, and opens what holds a mistake', async ({ page }) => {
  await add(page, 'New loan or debt');
  const dialog = page.getByRole('dialog', { name: 'Add a loan' });
  await expect(dialog.getByLabel('Principal Amount (₹)')).toBeVisible();
  const notes = dialog.getByLabel('Notes (Optional)');
  await expect(notes).toBeHidden();
  await dialog.getByText('More options').click();
  await notes.fill('x'.repeat(501));
  await dialog.getByText('More options').click();
  await expect(notes).toBeHidden();
  await dialog.getByLabel('Principal Amount (₹)').fill('100000');
  await dialog.getByLabel('Interest Rate (% p.a.)').fill('10');
  await dialog.getByLabel('EMI (₹)', { exact: true }).fill('5000');
  await dialog.getByRole('button', { name: 'Save loan' }).click();
  await expect(dialog.getByText('Use 500 characters or fewer.')).toBeVisible();
});
