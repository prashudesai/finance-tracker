import { expect, test, type Page } from '@playwright/test';

// The preview asks to approve a sample family member. It's set aside whenever it appears.
test.beforeEach(async ({ page }) => {
  const request = page.getByRole('dialog', { name: 'Family access request' });
  await page.addLocatorHandler(request, async () => {
    await request.getByRole('button', { name: 'Later' }).click();
  });
});

const box = async (page: Page, name: string) => {
  const found = await page.getByRole('button', { name, exact: true }).boundingBox();
  if (!found) throw new Error(`No ${name} button`);
  return found;
};

test('the current planning tab is fully on screen, even the last one', async ({ page }) => {
  for (const [path, name] of [
    ['/analytics/reports', 'Date range reports'],
    ['/analytics/budget', 'Yearly budget'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('main').getByRole('link', { name, exact: true })).toBeInViewport({
      ratio: 0.99,
    });
  }
});

test('the + sits in the header on a wide screen, and opens its menu', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Phones have it in the tab bar');
  await page.goto('/cash-flow');
  await expect(page.getByRole('heading', { name: 'Money', level: 1 })).toBeVisible();
  const add = await box(page, 'Add record');
  const theme = await page.getByRole('button', { name: /^Switch to/ }).boundingBox();
  const header = await page.getByRole('banner').boundingBox();
  if (!theme || !header) throw new Error('No header');
  expect(add.y + add.height).toBeLessThanOrEqual(header.y + header.height);
  expect(add.x).toBeGreaterThanOrEqual(theme.x + theme.width);
  await page.getByRole('button', { name: 'Add record' }).click();
  await expect(page.getByRole('button', { name: 'Loan or debt' })).toBeInViewport();
  const menu = await page.locator('#quick-add-menu').boundingBox();
  if (!menu) throw new Error('No menu');
  // It opens under the +, lined up with it, not somewhere over the page.
  expect(menu.y).toBeLessThan(header.y + header.height + 20);
  expect(Math.abs(menu.x + menu.width - (add.x + add.width))).toBeLessThan(20);
});

test('the install prompt stays on one line on a wide screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'A wide screen layout');
  await page.goto('/');
  const how = await box(page, 'Show me how');
  const close = await box(page, 'Not now');
  expect(how.width).toBeLessThan(200);
  expect(Math.abs(how.y + how.height / 2 - (close.y + close.height / 2))).toBeLessThan(4);
});

test('on phones the lower Insights charts open from their titles', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Wide screens show every chart');
  await page.goto('/analytics');
  const trend = page.getByRole('combobox', { name: 'Trend' });
  await expect(page.getByText('Monthly surplus trend')).toBeVisible();
  await expect(trend).toBeHidden();
  await page.getByText('Monthly surplus trend').click();
  await expect(trend).toBeVisible();
});

test('the goals page counts the same goals everywhere', async ({ page }) => {
  await page.goto('/analytics/goals');
  const plan = page.getByRole('region', { name: 'Your plan' });
  const list = page.getByRole('region', { name: 'Goals', exact: true });
  const count = /\d+ of \d+/;
  await expect(list.getByText(/on track · tap/)).toBeVisible();
  const listed = (await list.getByText(/on track · tap/).innerText()).match(count)?.[0];
  expect(listed).toBeTruthy();
  await expect(plan.getByText(listed ?? '', { exact: true })).toBeVisible();
});

test('no text on a phone is smaller than 11px', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Phones scale text down');
  for (const path of ['/', '/analytics', '/analytics/projection', '/analytics/reports']) {
    await page.goto(path);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main *')]
        .filter(
          (element) =>
            !element.closest('svg') &&
            [...element.childNodes].some((node) => node.nodeType === 3 && node.nodeValue?.trim()) &&
            parseFloat(getComputedStyle(element).fontSize) < 10.95,
        )
        .map((element) => element.textContent),
    );
    expect(small, path).toEqual([]);
  }
});

test('no page scrolls sideways on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/cash-flow', '/insurance', '/emergency', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
      path,
    ).toBeLessThanOrEqual(0);
  }
});

test('the flow chart fills a wide card, with no label over a bar or another', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'A wide screen layout');
  await page.goto('/cash-flow');
  await page.getByRole('button', { name: 'See where it went' }).click();
  const chart = page.getByRole('group', { name: 'Money flow' });
  await expect(chart).toBeVisible();
  const { gap, crossed } = await chart.evaluate((svg) => {
    const card = (svg.parentElement as HTMLElement).getBoundingClientRect();
    const boxes = (selector: string) =>
      [...svg.querySelectorAll(selector)].map((node) => ({
        name: node.textContent || 'a bar',
        box: node.getBoundingClientRect(),
      }));
    const labels = boxes('text');
    // The bars at each end of a band, without the wider areas that take a tap.
    const others = [...labels, ...boxes('rect:not([class])')];
    return {
      gap: Math.abs(Math.round(card.right - svg.getBoundingClientRect().right)),
      // A line's box is a little taller than its letters, so neighbouring lines may just touch.
      crossed: labels.flatMap((a, index) =>
        others
          .slice(index + 1)
          .filter(
            (b) =>
              a.box.left < b.box.right &&
              b.box.left < a.box.right &&
              a.box.top + 5 < b.box.bottom &&
              b.box.top + 5 < a.box.bottom,
          )
          .map((b) => `${a.name} / ${b.name}`),
      ),
    };
  });
  expect(gap).toBe(0);
  expect(crossed).toEqual([]);
});

for (const width of [320, 340, 356, 375, 390, 401, 430]) {
  test(`at ${width}px the header name and the flow chart both fit`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'Phone widths');
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/cash-flow');
    await page.getByRole('button', { name: 'See where it went' }).click();
    const chart = page.getByRole('group', { name: 'Money flow' });
    await expect(chart).toBeVisible();

    // Every label ends inside the chart, and the chart fills its card.
    const past = await chart.evaluate((svg) => {
      const { right } = (svg.parentElement as HTMLElement).getBoundingClientRect();
      return {
        labels: [...svg.querySelectorAll('text')]
          .filter((text) => text.getBoundingClientRect().right > right + 0.5)
          .map((text) => text.textContent),
        gap: Math.abs(Math.round(right - svg.getBoundingClientRect().right)),
      };
    });
    expect(past).toEqual({ labels: [], gap: 0 });

    // "My finances" ends before its arrow, which sits in the padding after it.
    const spare = await page.getByRole('combobox', { name: 'Family profile' }).evaluate((node) => {
      const style = getComputedStyle(node);
      const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room =
        node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return room - pen.measureText('My finances').width;
    });
    expect(spare).toBeGreaterThanOrEqual(-0.5);
  });
}
