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

// Opens a page, runs the case and fails on any page or console error.
async function visit(options, route, run) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    ...options,
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto(`${base}/${route}`, { waitUntil: 'networkidle' });
  await run(page);
  assert.deepEqual(problems, [], route);
  await context.close();
}

// A slide may only ever show one readable card on top of the previous one.
async function stagesNeverShowThrough(page) {
  await page.waitForSelector('.pipeline-enhanced');
  const problems = await page.evaluate(async () => {
    const root = document.querySelector('.pipeline-enhanced');
    const stack = root.querySelector('.pipeline-stages');
    const cards = [...stack.querySelectorAll('[data-stage]')];
    const spacer = document.querySelector('.pin-spacer');
    const start = spacer.getBoundingClientRect().top + scrollY - 110;
    const length = spacer.offsetHeight - spacer.firstElementChild.offsetHeight;
    const found = [];
    let slides = 0;
    const steps = Array.from(
      { length: 41 },
      (_, i) => start + (length * i) / 40,
    );
    for (const y of [...steps, ...steps.toReversed()]) {
      scrollTo({ top: y, behavior: 'instant' });
      // Longer than one frame, shorter than the snap delay.
      await new Promise((done) => setTimeout(done, 60));
      const frame = stack.getBoundingClientRect();
      const visible = cards.filter((card) => {
        const box = card.getBoundingClientRect();
        return (
          box.left < frame.right - 1 &&
          box.right > frame.left + 1 &&
          Number(getComputedStyle(card).opacity) > 0
        );
      });
      if (visible.length < 2) continue;
      slides++;
      const top = visible.at(-1);
      if (visible.length > 2) found.push(`${visible.length} cards at ${y}`);
      if (getComputedStyle(top).opacity !== '1')
        found.push(`${top.id} at opacity ${getComputedStyle(top).opacity}`);
    }
    if (slides < 10) found.push(`only ${slides} slides sampled`);
    return found;
  });
  assert.deepEqual(problems, []);
}

const cases = {
  'stage cards never show through each other': () =>
    Promise.all(
      [1280, 375].map((width) =>
        visit(
          { viewport: { width, height: 900 } },
          'naive/?view=how-it-works',
          stagesNeverShowThrough,
        ),
      ),
    ),
};

try {
  const results = await Promise.allSettled(
    Object.entries(cases).map(async ([name, run]) => {
      try {
        await run();
        console.log(`${name}: passed`);
      } catch (error) {
        console.error(`${name}: FAILED\n${error.stack}`);
        throw error;
      }
    }),
  );
  const failed = results.filter(({ status }) => status === 'rejected').length;
  assert.equal(failed, 0, `${failed} pipeline cases failed`);
  console.log(`${results.length} pipeline browser cases passed.`);
} finally {
  await browser.close();
}
