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
const origin = new URL(base).origin;
const routes = [
  '',
  'compare/',
  'pipeline/',
  'pipeline/?level=advanced',
  'results/',
  'naive/',
  'naive/?view=how-it-works',
  'intermediate/',
  'advanced/',
  'advanced/?view=how-it-works',
  'privacy/',
  'cookies/',
  '404.html',
];

// Opens a page and fails on console errors, page errors, third-party requests,
// horizontal overflow or anything written to browser storage.
async function visit(context, route, run) {
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && new URL(url).origin !== origin)
      problems.push(`third-party request: ${url}`);
  });
  await page.goto(`${base}/${route}`, { waitUntil: 'networkidle' });
  await run?.(page);
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    stored: [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
      ...(document.cookie ? [document.cookie] : []),
    ],
  }));
  assert.ok(state.overflow <= 0, `${route}: ${state.overflow}px overflow`);
  assert.deepEqual(state.stored, [], `${route}: storage used`);
  assert.deepEqual(problems, [], route);
  await page.close();
}
const pressed = (page) =>
  page.$$eval('[data-level-choice][aria-pressed="true"]', (choices) =>
    choices.map((choice) => choice.dataset.levelChoice),
  );
const resultPanels = (page) =>
  page.$$eval('[data-result-panel]', (panels) => {
    // A panel must also contain its own content.
    const wide = panels.filter(
      (panel) => panel.scrollWidth > panel.clientWidth,
    );
    if (wide.length) throw new Error('evidence panel overflows');
    return panels.map((panel) => panel.querySelector('h2').textContent);
  });
const pipelinePanels = (page) =>
  page.$$eval('[data-explorer-panel]:not([hidden])', (panels) =>
    panels.map((panel) => panel.dataset.explorerPanel),
  );
const islandReady = (page) =>
  page.waitForSelector('astro-island:not([ssr]) [data-level-choice]');

async function selections(context) {
  await visit(context, 'results/', async (page) => {
    await islandReady(page);
    assert.deepEqual(await resultPanels(page), [
      'Naive',
      'Intermediate',
      'Advanced',
    ]);
    // The count-up has to finish on the real number.
    await page.locator('.evidence-value').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () =>
        document.querySelector('.evidence-value [data-countup]').textContent ===
        '77.7',
    );
    for (const slug of ['naive', 'intermediate', 'advanced'])
      await page.locator(`[data-level-choice="${slug}"]`).press('Enter');
    await page.locator('.results-empty').waitFor();
    assert.equal(new URL(page.url()).search, '?levels=');
  });
  await visit(context, 'results/?levels=naive,advanced', async (page) => {
    await islandReady(page);
    await page.waitForFunction(
      () => document.querySelectorAll('[data-result-panel]').length === 2,
    );
    assert.deepEqual(await pressed(page), ['naive', 'advanced']);
    assert.deepEqual(await resultPanels(page), ['Naive', 'Advanced']);
  });
  for (const [route, slug] of [
    ['pipeline/', 'naive'],
    ['pipeline/?level=advanced', 'advanced'],
    ['pipeline/?level=unknown', 'naive'],
  ])
    await visit(context, route, async (page) => {
      assert.deepEqual(await pressed(page), [slug], route);
      assert.deepEqual(await pipelinePanels(page), [slug], route);
      assert.equal(await page.evaluate(() => scrollY), 0, `${route} scrolled`);
    });
}

try {
  await Promise.all(
    [375, 768, 1280].flatMap((width) =>
      ['no-preference', 'reduce'].map(async (reducedMotion) => {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion,
        });
        for (const route of routes) await visit(context, route);
        await selections(context);
        await context.close();
        console.log(`${width}px, motion ${reducedMotion}: passed`);
      }),
    ),
  );
  console.log('Every page and default selection passed.');
} finally {
  await browser.close();
}
