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
  'naive/?view=try',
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
    // No section draws a number or a divider line, by markup or by CSS.
    dividers: [...document.querySelectorAll('main, main [data-section]')]
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          style.counterReset !== 'none' ||
          parseFloat(style.borderTopWidth) > 0 ||
          parseFloat(style.borderBottomWidth) > 0
        );
      })
      .map((element) => element.className),
    stored: [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
      ...(document.cookie ? [document.cookie] : []),
    ],
  }));
  assert.ok(state.overflow <= 0, `${route}: ${state.overflow}px overflow`);
  assert.deepEqual(state.dividers, [], `${route}: section dividers`);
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
  page.$$eval('.pipeline-panel:not([hidden])', (panels) =>
    panels.map((panel) => panel.dataset.explorerPanel),
  );
const islandReady = (page) =>
  page.waitForSelector('astro-island:not([ssr]) [data-level-choice]');

async function homeHero(context, width) {
  await visit(context, '', async (page) => {
    // The count-up has to finish on the real numbers.
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('#hero [data-countup]')]
          .map((value) => value.textContent)
          .join() === '79.9,87.0,90.8',
    );
    const layout = await page.evaluate(() => {
      const box = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const middle = ({ top, height }) => top + height / 2;
      return {
        // All nine stacked numbers and three headings with their summaries, shown or not.
        values: [
          ...document.querySelectorAll('#hero .stat-value [data-comparison]'),
          ...document.querySelectorAll('#hero h2 [data-comparison]'),
          ...document.querySelectorAll('.hero-summary [data-comparison]'),
        ].map((value) => {
          const card = value.closest('.stat-card, .hero-stat-panel');
          const style = getComputedStyle(card);
          const edge = card.getBoundingClientRect();
          const { left, right, height } = value.getBoundingClientRect();
          return {
            oneLine:
              height < parseFloat(getComputedStyle(value).fontSize) * 1.5,
            fits:
              left >= edge.left + parseFloat(style.paddingLeft) - 1 &&
              right <= edge.right - parseFloat(style.paddingRight) + 1,
          };
        }),
        labelsFit: [...document.querySelectorAll('#hero .stat-card')].every(
          (card) => card.scrollWidth <= card.clientWidth,
        ),
        // Title and number sit in the middle of the card, as one group.
        cardOffsets: [...document.querySelectorAll('#hero .stat-card')].flatMap(
          (card) => {
            const edge = card.getBoundingClientRect();
            const title = card
              .querySelector('.eyebrow')
              .getBoundingClientRect();
            const value = card
              .querySelector('.stat-value')
              .getBoundingClientRect();
            const across = ({ left, right }) => (left + right) / 2;
            return [
              across(title) - across(edge),
              across(value) - across(edge),
              (title.top + value.bottom) / 2 - middle(edge),
            ].map(Math.abs);
          },
        ),
        // No empty band above or below the content.
        gaps: [
          box('.hero-grid').top - box('#hero').top,
          box('#hero').bottom - box('.hero-grid').bottom,
        ],
        headingOffset: Math.abs(
          (box('#hero h2 [data-comparison]').left +
            box('#hero h2 [data-comparison]').right) /
            2 -
            (box('.hero-stat-panel').left + box('.hero-stat-panel').right) / 2,
        ),
        copyBottom: box('.hero-copy').bottom,
        panelTop: box('.hero-stat-panel').top,
        offCentre: Math.abs(
          middle(box('.hero-copy')) - middle(box('.hero-stat-panel')),
        ),
      };
    });
    assert.equal(layout.values.length, 15);
    for (const value of layout.values)
      assert.deepEqual(value, { oneLine: true, fits: true }, `${width}px`);
    assert.ok(
      Math.max(...layout.cardOffsets) <= 3,
      `${width}px off centre: ${layout.cardOffsets}`,
    );
    assert.ok(layout.headingOffset <= 1, `${width}px heading off centre`);
    assert.ok(layout.labelsFit, `${width}px: a card overflows`);
    assert.ok(Math.max(...layout.gaps) <= 80, `${width}px: ${layout.gaps}`);
    if (width > 1000) assert.ok(layout.offCentre < 2, `${layout.offCentre}px`);
    else assert.ok(layout.panelTop > layout.copyBottom, 'cards above headline');
  });
}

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
  for (const [route, open] of [
    ['pipeline/', []],
    ['pipeline/?level=advanced', ['advanced']],
    ['pipeline/?level=unknown', []],
  ])
    await visit(context, route, async (page) => {
      assert.deepEqual(await pipelinePanels(page), open, route);
      assert.equal(await page.evaluate(() => scrollY), 0, `${route} scrolled`);
    });
}

// Headings are split into lines while they enter; that must not move the page.
async function headingsKeepTheirHeight(context) {
  for (const route of ['', 'compare/'])
    await visit(context, route, async (page) => {
      const heights = await page.evaluate(async () => {
        const found = [];
        for (const heading of document.querySelectorAll('[data-section] h2')) {
          const before = heading.offsetHeight;
          const text = heading.textContent.trim();
          heading.scrollIntoView({ block: 'center', behavior: 'instant' });
          const limit = performance.now() + 1000;
          while (performance.now() < limit) {
            if (heading.querySelector('.section-headline-line')) {
              found.push({ text, before, during: heading.offsetHeight });
              break;
            }
            await new Promise(requestAnimationFrame);
          }
        }
        return found;
      });
      // One already on screen when the page loads does not animate.
      assert.ok(heights.length, `${route}: no headings animated`);
      for (const { text, before, during } of heights)
        assert.equal(during, before, `"${text}" changes height`);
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
        await homeHero(context, width);
        await selections(context);
        if (reducedMotion !== 'reduce') await headingsKeepTheirHeight(context);
        await context.close();
        console.log(`${width}px, motion ${reducedMotion}: passed`);
      }),
    ),
  );
  // The page container is narrowest relative to the two columns near 1001px.
  await Promise.all(
    [320, 767, 1000, 1001, 1024, 1060, 1100, 1160, 1440].map(async (width) => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce',
      });
      await homeHero(context, width);
      await context.close();
    }),
  );
  console.log('Every page and default selection passed.');
} finally {
  await browser.close();
}
