import { expect, test, type Page } from '@playwright/test';

/** What the + menu, search or a reminder asked for opens once, not each time the page is drawn. */

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

async function addFromMenu(page: Page, choice: string, title: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add record' }).click();
  await page.locator('#quick-add-menu').getByRole('button', { name: choice, exact: true }).click();
  const form = page.getByRole('dialog', { name: title });
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(form).toBeHidden();
  return form;
}

/** Long enough for a form that is going to reopen to do so. */
async function expectStaysClosed(page: Page, form: ReturnType<Page['getByRole']>) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForTimeout(600);
  await expect(form).toHaveCount(0);
}

const FORMS = [
  ['Income', 'Add Income'],
  ['New loan or debt', 'Add a loan'],
  ['Insurance policy', 'Add a policy'],
] as const;

for (const [choice, title] of FORMS) {
  test(`${title} stays closed after a reload`, async ({ page }) => {
    const form = await addFromMenu(page, choice, title);
    await page.reload();
    await expectStaysClosed(page, form);
  });
}

test('a closed form stays closed on going back to its page', async ({ page }) => {
  const form = await addFromMenu(page, 'Income', 'Add Income');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/cash-flow/);
  await expectStaysClosed(page, form);
});

test('a closed form stays closed when amounts are hidden', async ({ page }) => {
  const form = await addFromMenu(page, 'Income', 'Add Income');
  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expectStaysClosed(page, form);
});

test('the + menu still opens the same form twice', async ({ page }) => {
  await addFromMenu(page, 'Income', 'Add Income');
  await page.getByRole('button', { name: 'Add record' }).click();
  await page.locator('#quick-add-menu').getByRole('button', { name: 'Income' }).click();
  await expect(page.getByRole('dialog', { name: 'Add Income' })).toBeVisible();
});
