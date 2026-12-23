import assert from 'node:assert/strict';

// Run against npm run preview; use an existing Playwright installation/browser.
const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await playwright[process.env.BROWSER || 'chromium'].launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE && {
    executablePath: process.env.BROWSER_EXECUTABLE,
  }),
});
const base = (
  process.env.TEST_BASE_URL || 'http://127.0.0.1:4321/rag-ladder/'
).replace(/\/$/, '');

const state = (page) =>
  page.evaluate(() => ({
    shown: [...document.querySelectorAll('[data-view-panel]')]
      .filter((panel) => panel.getClientRects().length)
      .map((panel) => panel.dataset.viewPanel),
    current: [...document.querySelectorAll('[data-view-link]')]
      .filter((link) => link.getAttribute('aria-current') === 'page')
      .map((link) => link.dataset.viewLink),
  }));
const only = (view) => ({ shown: [view], current: [view] });

async function views(context) {
  const page = await context.newPage();
  // Records which view is visible at every frame from the first one.
  await page.addInitScript(() => {
    window.seen = [];
    const record = () => {
      for (const panel of document.querySelectorAll('[data-view-panel]'))
        if (panel.getClientRects().length)
          window.seen.push(panel.dataset.viewPanel);
      if (performance.now() < 1000) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  for (const [route, view, title] of [
    ['naive/', 'how-it-works', 'Naive · How it works'],
    ['naive/?view=unknown', 'how-it-works', 'Naive · How it works'],
    ['naive/?view=try', 'try', 'Naive · Try it'],
    ['intermediate/', 'how-it-works', 'Intermediate · How it works'],
    ['intermediate/?view=try', 'try', 'Intermediate · Try it'],
    ['advanced/', 'try', 'Advanced · Run locally'],
    ['advanced/?view=how-it-works', 'how-it-works', 'Advanced · How it works'],
  ]) {
    await page.goto(`${base}/${route}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => performance.now() > 1000);
    assert.deepEqual(await state(page), only(view), route);
    assert.equal(await page.title(), `${title} · RAG-Ladder`);
    assert.deepEqual(
      await page.evaluate(() => [...new Set(window.seen)]),
      [view],
      `${route}: flash of the other view`,
    );
  }
  await page.goto(`${base}/naive/`, { waitUntil: 'networkidle' });
  for (const view of ['try', 'how-it-works', 'try']) {
    await page.locator(`[data-view-link="${view}"]`).click();
    await page.waitForFunction(
      () => !document.querySelector('[data-view-leaving]'),
    );
    assert.deepEqual(await state(page), only(view));
    assert.equal(new URL(page.url()).search, `?view=${view}`);
  }
  await page.close();
}

async function layout(context, width) {
  const page = await context.newPage();
  for (const level of ['naive', 'intermediate', 'advanced']) {
    await page.goto(`${base}/${level}/`, { waitUntil: 'networkidle' });
    const [first, second, compare] = await page.$$eval(
      '.level-actions > a',
      (links) =>
        links.map((link) => {
          const { x, y, width, height } = link.getBoundingClientRect();
          return { x, y, width, height };
        }),
    );
    for (const card of [first, second])
      assert.ok(card.height >= (width < 768 ? 88 : 120), `${level} ${width}`);
    assert.ok(Math.abs(first.width - second.width) < 1);
    if (width < 768) assert.ok(second.y >= first.y + first.height);
    else assert.equal(first.y, second.y);
    assert.ok(compare.height >= 48);
  }
  await page.close();
}

// Compare must not depend on where the reader came from.
async function compare(context) {
  const page = await context.newPage();
  for (const from of ['', 'results/']) {
    await page.goto(`${base}/${from}`, { waitUntil: 'networkidle' });
    await page.locator('footer a', { hasText: 'Naive' }).click();
    await page.waitForURL('**/naive/');
    await page.locator('.level-compare').click();
    await page.waitForFunction(() => !location.pathname.endsWith('/naive/'));
    assert.equal(
      new URL(page.url()).pathname,
      `${new URL(base).pathname}/compare/`,
      `from /${from}`,
    );
  }
  await page.close();
}

async function withoutJavaScript() {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const level of ['naive', 'intermediate', 'advanced']) {
    await page.goto(`${base}/${level}/`);
    assert.equal(
      await page.locator('[data-pipeline]:visible').count(),
      1,
      `${level}: one pipeline`,
    );
  }
  await context.close();
}

try {
  await Promise.all([
    withoutJavaScript(),
    ...[375, 768, 1280].map(async (width) => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
      });
      await views(context);
      await layout(context, width);
      await compare(context);
      await context.close();
      console.log(`${width}px level views: passed`);
    }),
  ]);
  console.log('Level views, action cards and Compare passed.');
} finally {
  await browser.close();
}
