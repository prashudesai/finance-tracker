import { expect, test, type Page } from '@playwright/test';

/**
 * iPhone scrolls to wherever a field is at the moment it's focused. One focused while its sheet
 * is still sliding in from below pushes the whole form off the top of the screen, so a field
 * must already be in its final place by then.
 */

test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const tops: number[] = [];
    Object.assign(window, { focusTops: tops });
    document.addEventListener('focusin', (event) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('dialog :is(input, select)')
      ) {
        tops.push(event.target.getBoundingClientRect().top);
      }
    });
  });
});

async function expectFocusedInPlace(page: Page) {
  const field = page.locator('dialog[open] :is(input, select):focus');
  await expect(field).toBeVisible();
  await page.waitForTimeout(500);
  const settled = await field.evaluate((element) => element.getBoundingClientRect().top);
  const [atFocus] = await page.evaluate(
    () => (window as unknown as { focusTops: number[] }).focusTops,
  );
  expect(Math.abs((atFocus ?? Infinity) - settled)).toBeLessThan(2);
}

for (const name of ['Income', 'Expense or loan payment', 'Money into an investment']) {
  test(`${name} opens with its first field already in place`, async ({ page }) => {
    await page.goto('/cash-flow');
    await page.getByRole('button', { name: 'Add record' }).click();
    await page.locator('#quick-add-menu').getByRole('button', { name, exact: true }).click();
    await expectFocusedInPlace(page);
  });
}

test('search opens with its field already in place', async ({ page }) => {
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expectFocusedInPlace(page);
});

test('the search box stays put as results come and go', async ({ page }) => {
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const field = page.getByRole('searchbox');
  const top = async () => Math.round((await field.boundingBox())?.y ?? -1);
  const status = page.getByRole('dialog', { name: 'Search' }).getByRole('status');
  await expect(status).toHaveText('Type at least two characters.');
  const first = await top();
  for (const [text, shown] of [
    ['salary', /match/],
    ['budget', /match/],
    ['zzzz', /0 matches/],
  ] as const) {
    await field.fill(text);
    await expect(status).toHaveText(shown);
    expect(await top(), text).toBe(first);
  }
});
