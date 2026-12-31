import { expect, test, type Page } from '@playwright/test';

// The preview asks to approve a sample family member. It's set aside whenever it appears.
test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

const open = (page: Page, path: string) => page.goto(path);

const fitsTheScreen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('every page', () => {
  for (const path of [
    '/',
    '/cash-flow',
    '/investments',
    '/debts',
    '/insurance',
    '/analytics',
    '/analytics/income',
    '/analytics/mix',
    '/analytics/goals',
    '/analytics/budget',
    '/analytics/budget-actual',
    '/settings',
  ]) {
    test(`${path} opens and fits the screen`, async ({ page }) => {
      await open(page, path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(await fitsTheScreen(page)).toBe(true);
    });
  }

  for (const path of ['/features', '/privacy']) {
    test(`public ${path} opens and fits the screen`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await fitsTheScreen(page)).toBe(true);
    });
  }
});

test('an income is added and shows in the history', async ({ page, isMobile }) => {
  await open(page, '/cash-flow');
  const form = isMobile
    ? (await page.getByRole('button', { name: 'Add income' }).click(),
      page.getByRole('dialog', { name: 'Add Income' }))
    : page.locator('form').filter({ has: page.getByRole('button', { name: 'Add income' }) });
  await form.getByLabel('Amount (₹)').fill('4321');
  await form.getByRole('button', { name: 'Add income' }).click();
  await expect(page.getByText('₹4,321').first()).toBeVisible();
});

test('a retirement payout can be a fixed amount each quarter, and the settings stay open while typing', async ({
  page,
}) => {
  await open(page, '/analytics/goals?view=retirement');
  const planner = page.getByRole('region', { name: 'Retirement planner' });
  await planner.getByText('Your assumptions').click();
  await planner.getByRole('radio', { name: /Set each investment/ }).click();
  const list = planner.getByRole('list', { name: 'Each investment after retiring' });
  const first = list.getByRole('listitem').first();
  await first.getByRole('button', { name: /Edit$/ }).click();
  await first.getByRole('radio', { name: 'Income' }).click();
  await first.getByRole('radio', { name: '₹ amount' }).click();
  await first.getByRole('radio', { name: 'Quarterly' }).click();
  // A blank amount shows an error; typing one clears it without closing the settings.
  await first.getByLabel('Amount each quarter (₹)').fill('75000');
  await expect(list).toBeVisible();
  await expect(
    first.getByText(/₹75,000 a quarter from when you retire, about ₹25,000 a month/),
  ).toBeVisible();
  await expect(planner.getByText(/Payouts cover ₹/)).toBeVisible();
});

test('a withdrawal shows its working, then books the profit', async ({ page }) => {
  await open(page, '/investments');
  await page.getByRole('button', { name: /^Mutual Funds/ }).click();
  await page
    .getByRole('button', { name: /^Withdraw from/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: /^Withdraw from/ });
  await dialog.getByLabel('Amount withdrawn (₹)').fill('100000');
  await expect(dialog.getByText('Booked profit', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Save withdrawal' }).click();
  await expect(page.getByText('Booked profit').first()).toBeVisible();
});

test('a new investment type is added, chosen and saved with its investment', async ({ page }) => {
  await open(page, '/investments');
  await page.getByRole('button', { name: 'Add record' }).click();
  await page.locator('#quick-add-menu').getByRole('button', { name: 'New investment' }).click();
  const form = page.getByRole('dialog', { name: 'Add investment', exact: true });
  await form.getByLabel('Investment Name').fill('Startup shares');
  await form.getByRole('button', { name: '+ New type' }).click();
  const type = page.getByRole('dialog', { name: 'Add investment type' });
  await type.getByLabel('Name').fill('Unlisted Shares');
  await type.getByLabel('Growth calculation').selectOption('market');
  await type.getByRole('button', { name: 'Save and select' }).click();
  // The form behind keeps what was typed; the page used to reload and lose it all.
  await expect(type).toBeHidden();
  await expect(form.getByRole('radio', { name: /^Unlisted Shares/ })).toBeChecked();
  await expect(form.getByLabel('Investment Name')).toHaveValue('Startup shares');
  await form.getByLabel('Invested Amount (₹)').fill('50000');
  await form.getByLabel('Current Value (₹)').fill('55000');
  await form.getByRole('button', { name: 'Save investment' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('button', { name: /^Unlisted Shares/ })).toBeVisible();
});

test('a withdrawal is added to the bank, even before a balance already typed in', async ({
  page,
}) => {
  await open(page, '/investments');
  await page.getByRole('button', { name: /^Mutual Funds/ }).click();
  await page
    .getByRole('button', { name: /^Withdraw from/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: /^Withdraw from/ });
  await dialog.getByLabel('Amount withdrawn (₹)').fill('25000');
  const save = dialog.getByRole('button', { name: 'Save withdrawal' });
  await expect(save).toBeEnabled();
  // The sample family's balance for the start of this month closes the last one.
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth(), 0);
  const day = [last.getFullYear(), last.getMonth() + 1, last.getDate()];
  await dialog
    .getByLabel('Date', { exact: true })
    .fill(day.map((part) => String(part).padStart(2, '0')).join('-'));
  await expect(dialog.getByRole('radio', { name: 'No, add it to the bank' })).toBeChecked();
  const status = await dialog.getByRole('status').innerText();
  const [before = 0, after = 0] = [...status.matchAll(/₹([\d,]+)/g)].map((match) =>
    Number(match[1]?.replaceAll(',', '')),
  );
  expect(after - before).toBe(25_000);
  await save.click();
  await expect(dialog).toBeHidden();
});

test('a gold loan adds to what is left this month', async ({ page }) => {
  const left = async () => {
    await expect(page.getByText('Left so far this month')).toBeVisible();
    // The figure counts up when the page opens.
    await page.waitForTimeout(1_000);
    const text = await page.getByRole('region', { name: 'Selected month' }).innerText();
    return Number(text.match(/Left so far this month\s*₹([\d,]+)/)?.[1]?.replaceAll(',', ''));
  };
  await open(page, '/cash-flow');
  const before = await left();
  expect(before).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Wealth', exact: true }).filter({ visible: true }).click();
  await page
    .getByRole('link', { name: /^Loans/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Add loan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a loan' });
  // A home loan is paid to the builder, so it doesn't.
  await expect(dialog.getByRole('radio', { name: 'To a seller or builder' })).toBeChecked();
  await dialog.getByLabel('Debt Type').selectOption('Gold Loan');
  await expect(dialog.getByRole('radio', { name: 'Into our bank' })).toBeChecked();
  await dialog.getByLabel('Principal Amount (₹)').fill('300000');
  await dialog.getByLabel('Interest Rate (% p.a.)').fill('9');
  await dialog.getByLabel('EMI (₹)', { exact: true }).fill('0');
  await expect(dialog.getByRole('status')).toContainText('ready to spend or invest');
  await dialog.getByRole('button', { name: 'Save loan' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Money', exact: true }).filter({ visible: true }).click();
  expect(await left()).toBe(before + 300_000);
});

test('quick setup opens a form and moves on once it is saved', async ({ page }) => {
  await open(page, '/?setup');
  const setup = page.getByRole('region', { name: 'Set up your finances' });
  await expect(setup.getByText('Add your income')).toBeVisible();
  for (let step = 0; step < 4; step += 1) {
    await setup.getByRole('button', { name: 'Skip step' }).click();
  }
  await setup.getByRole('button', { name: 'Set bank balance' }).click();
  // The sample data already has this month's balance, so what it comes to is filled in.
  await page
    .getByRole('dialog', { name: 'Set bank balance' })
    .getByRole('button', {
      name: /^Save bank balance/,
    })
    .click();
  await expect(setup.getByText('Choose how it looks')).toBeVisible();
});

test('first login answers who can read the records, with real encryption', async ({ page }) => {
  await page.goto('/setup');
  await expect(page.getByRole('heading', { name: "We know what you're thinking." })).toBeVisible();
  const scrambled = page.getByText(/^Scrambled:/).locator('..');
  await page.getByLabel('Type something private').fill('Rent 18000');
  await expect(scrambled).not.toContainText('Rent');
  const before = await scrambled.textContent();
  await page.getByLabel('Type something private').fill('Rent 18001');
  await expect(scrambled).not.toHaveText(before ?? '');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Agree and continue' })).toBeVisible();
  expect(await fitsTheScreen(page)).toBe(true);
});

// These check animations, so they run with motion on, unlike the rest.
test.describe('animations', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the privacy animation plays through to the family step', async ({ page }) => {
    await page.goto('/privacy');
    const current = page.locator('[aria-current="step"] strong');
    await expect(current).toHaveText('You type it');
    await expect(current).toHaveText('Only family can open it', { timeout: 12_000 });
  });
  test('Settings shows how to install, and the guide plays', async ({ page }) => {
    await open(page, '/settings');
    await page.getByRole('button', { name: /App & updates/ }).click();
    await page.getByRole('button', { name: 'How to install' }).click();
    const guide = page.getByRole('dialog', { name: 'How to install' });
    const current = guide.locator('[aria-current="step"] strong');
    await expect(current).not.toHaveText(/^$/);
    const first = await current.textContent();
    await expect(current).not.toHaveText(first ?? '', { timeout: 5000 });
    expect(await fitsTheScreen(page)).toBe(true);
  });
});
