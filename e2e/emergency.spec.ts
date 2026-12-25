import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

test('the summary opens from Insurance, for one person or everyone', async ({ page }) => {
  await page.goto('/insurance');
  await page.getByRole('link', { name: /Emergency summary/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Emergency summary' })).toBeVisible();
  await expect(page.getByText('Life cover on Alex Morgan')).toBeVisible();
  const investments = page.getByRole('region', { name: 'Investments and accounts' });
  await expect(investments.getByText('Bank FD 2027')).toBeVisible();
  await page.getByRole('radio', { name: 'Jamie Morgan' }).click();
  await expect(investments.getByText('Bank FD 2027')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Call Priya Nair' })).toHaveAttribute(
    'href',
    'tel:+919000000001',
  );
});

test('filling a gap takes it off the list', async ({ page }) => {
  await page.goto('/emergency');
  const gaps = page.getByRole('button', { name: /gaps to fill/ });
  const before = parseInt((await gaps.textContent()) ?? '', 10);
  await gaps.click();
  const form = page.getByRole('dialog', { name: 'Fill the gaps' });
  await form.getByLabel('Claims helpline').first().fill('1800 111 2222');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect(gaps).toContainText(`${before - 1} gaps to fill`);
  await expect(page.getByRole('link', { name: 'Call Term life' })).toBeVisible();
});

test('the paper copy downloads as a PDF', async ({ page }) => {
  await page.goto('/emergency');
  await page.getByRole('button', { name: 'Save a copy to print' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/^emergency-summary-.*\.pdf$/);
  await expect(page.getByRole('dialog', { name: 'Save a copy to print?' })).toBeHidden();
});

test('the page and its forms fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/emergency');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  for (const [button, title] of [
    [/gaps to fill/, 'Fill the gaps'],
    ['Add contact', 'Add a contact'],
  ] as const) {
    await page.getByRole('button', { name: button }).click();
    const form = page.getByRole('dialog', { name: title });
    await expect(form).toBeVisible();
    expect(
      await form.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
    await form.getByRole('button', { name: 'Close' }).click();
    await expect(form).toBeHidden();
  }
});
