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
  page.setDefaultTimeout(8000);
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

const look = (page) =>
  page.evaluate(() => {
    const shown = (element) => element.getClientRects().length > 0;
    const all = (selector) => [...document.querySelectorAll(selector)];
    return {
      cards: all('[data-level-open]')
        .filter(shown)
        .map((card) => card.dataset.levelOpen),
      expanded: all('[data-level-open][aria-expanded="true"]').map(
        (card) => card.dataset.levelOpen,
      ),
      panels: all('.pipeline-panel')
        .filter(shown)
        .map((panel) => panel.dataset.explorerPanel),
      limits: all('h2').filter(
        (heading) => shown(heading) && heading.textContent === 'Known limits',
      ).length,
      search: location.search,
      moving: document.documentElement.classList.contains('is-expanding'),
    };
  });
const closed = {
  cards: ['naive', 'intermediate', 'advanced'],
  expanded: [],
  panels: [],
  limits: 0,
  search: '',
  moving: false,
};
const opened = (slug) => ({
  cards: closed.cards.filter((card) => card !== slug),
  expanded: [slug],
  panels: [slug],
  limits: 1,
  search: `?level=${slug}`,
  moving: false,
});
const card = (page, slug) => page.locator(`[data-level-open="${slug}"]`);
const focusedText = (page) =>
  page.evaluate(() => document.activeElement.textContent.trim());
// Motion is over once the stages are ready and the page has stopped scrolling.
async function settled(page, slug) {
  await page.waitForFunction(
    (slug) =>
      !document.querySelector('.is-expanding, .is-mounting') &&
      document
        .querySelector(`#${slug}-panel [data-pipeline]`)
        .classList.contains('pipeline-enhanced'),
    slug,
  );
  await still(page);
}
const still = (page) =>
  page.evaluate(async () => {
    for (let last = -1, same = 0; same < 6;) {
      await new Promise(requestAnimationFrame);
      same = scrollY === last ? same + 1 : 0;
      last = scrollY;
    }
  });
// Scrolls into the pinned stretch and expects the stages to advance in place.
async function pinsAndAdvances(page, slug, count) {
  const progress = page.locator(`#${slug}-panel [data-stage-progress]`);
  assert.equal(await progress.textContent(), `1 of ${count}`);
  const where = () =>
    page.evaluate(
      (slug) =>
        document
          .querySelector(`#${slug}-panel .pipeline-stages`)
          .getBoundingClientRect().top,
      slug,
    );
  await page.evaluate((slug) => {
    const spacer = document.querySelector(`#${slug}-panel .pin-spacer`);
    const length = spacer.offsetHeight - spacer.firstElementChild.offsetHeight;
    window.pin = { top: spacer.getBoundingClientRect().top + scrollY, length };
    scrollTo({ top: window.pin.top + length * 0.25, behavior: 'instant' });
  }, slug);
  await page.waitForTimeout(700);
  const before = await where();
  await page.evaluate(() =>
    scrollTo({
      top: window.pin.top + window.pin.length * 0.55,
      behavior: 'instant',
    }),
  );
  await page.waitForTimeout(700);
  assert.ok(Math.abs((await where()) - before) < 2, `${slug} is not pinned`);
  assert.notEqual(await progress.textContent(), `1 of ${count}`, slug);
  // No ancestor may carry a style that breaks a fixed-position pin.
  assert.deepEqual(
    await page.evaluate((slug) => {
      const found = [];
      let element = document.querySelector(`#${slug}-panel .pin-spacer`);
      for (; element; element = element.parentElement) {
        const { transform, filter, willChange } = getComputedStyle(element);
        if (transform !== 'none' || filter !== 'none' || willChange !== 'auto')
          found.push(element.className);
      }
      return found;
    }, slug),
    [],
  );
}

async function openSwitchClose(page) {
  assert.deepEqual(await look(page), closed);
  await card(page, 'naive').click();
  await settled(page, 'naive');
  assert.deepEqual(await look(page), opened('naive'));
  assert.equal(await focusedText(page), 'Naive');
  const gap = await page.evaluate(
    () =>
      document.querySelector('#naive-panel').getBoundingClientRect().top -
      document.querySelector('.site-header').getBoundingClientRect().bottom,
  );
  assert.ok(gap >= 0 && gap < 40, `panel sits ${gap}px below the header`);
  await pinsAndAdvances(page, 'naive', 5);

  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await card(page, 'intermediate').click();
  await settled(page, 'intermediate');
  assert.deepEqual(await look(page), opened('intermediate'));
  assert.equal(await focusedText(page), 'Intermediate');
  await pinsAndAdvances(page, 'intermediate', 6);

  await page.keyboard.press('Escape');
  await closes(page, 'intermediate');
}
// Everything the pipeline added is gone and the reader is back at its card.
async function closes(page, slug) {
  await page.waitForFunction(
    () => !document.querySelector('.is-expanding, .pipeline-enhanced'),
  );
  await page.waitForFunction(() => !location.search);
  assert.deepEqual(await look(page), closed);
  assert.equal(await page.locator('.pin-spacer').count(), 0);
  const [focused, box, height] = await page.evaluate(() => [
    document.activeElement.dataset.levelOpen,
    document.activeElement.getBoundingClientRect().toJSON(),
    innerHeight,
  ]);
  assert.equal(focused, slug);
  assert.ok(box.top >= 80 && box.top < height, `card at ${box.top}px`);
}

const cases = {
  'closed by default and for an unknown level': () =>
    Promise.all(
      ['pipeline/', 'pipeline/?level=unknown'].map((route) =>
        visit({}, route, async (page) => {
          assert.deepEqual(
            { ...(await look(page)), search: '' },
            closed,
            route,
          );
          assert.equal(await page.evaluate(() => scrollY), 0);
          assert.match(await card(page, 'naive').textContent(), /5 stages/);
          assert.match(
            await card(page, 'naive').textContent(),
            /Open pipeline/,
          );
        }),
      ),
    ),
  'open, switch and Escape, desktop': () =>
    visit({}, 'pipeline/', openSwitchClose),
  'open, switch and Escape, phone': () =>
    visit(
      { viewport: { width: 375, height: 812 }, hasTouch: true },
      'pipeline/',
      openSwitchClose,
    ),
  'Close stays reachable partway through the stages': () =>
    Promise.all(
      // The short window pins only the cards.
      [900, 620].map((height) =>
        visit(
          { viewport: { width: 1280, height } },
          'pipeline/',
          async (page) => {
            await card(page, 'advanced').click();
            await settled(page, 'advanced');
            await pinsAndAdvances(page, 'advanced', 6);
            const close = page.locator('#advanced-panel [data-pipeline-close]');
            const { y } = await close.first().boundingBox();
            assert.ok(y > 80 && y < 200, `Close is at ${y}px`);
            await close.first().click();
            await closes(page, 'advanced');
          },
        ),
      ),
    ),
  'phones get a second Close after the last stage': () =>
    visit(
      { viewport: { width: 375, height: 812 } },
      'pipeline/',
      async (page) => {
        await card(page, 'naive').click();
        await settled(page, 'naive');
        const close = page.locator('#naive-panel [data-pipeline-close]');
        const stages = await page
          .locator('#naive-panel .pin-spacer')
          .boundingBox();
        assert.equal(await close.count(), 2);
        assert.ok((await close.first().boundingBox()).y < stages.y);
        assert.ok(
          (await close.last().boundingBox()).y >= stages.y + stages.height,
        );
        await close.last().click();
        await closes(page, 'naive');
      },
    ),
  'a linked level loads open, unanimated and at the top': () =>
    visit({}, 'pipeline/', async (page) => {
      await page.addInitScript(() => {
        window.seen = new Set();
        const record = () => {
          const cards = [...document.querySelectorAll('[data-level-open]')];
          if (cards.length)
            window.seen.add(
              cards.filter((card) => card.getClientRects().length).length,
            );
          if (document.querySelector('.is-expanding'))
            window.seen.add('moving');
          if (performance.now() < 1000) requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      });
      await page.goto(`${base}/pipeline/?level=advanced`);
      await settled(page, 'advanced');
      await page.waitForFunction(() => performance.now() > 1000);
      assert.deepEqual(await look(page), opened('advanced'));
      assert.equal(await page.evaluate(() => scrollY), 0);
      assert.deepEqual(await page.evaluate(() => [...window.seen]), [2]);
    }),
  'fast clicks always end on the last choice': () =>
    visit({}, 'pipeline/', async (page) => {
      const click = (...steps) =>
        page.evaluate(async (steps) => {
          for (const [selector, wait] of steps) {
            document.querySelector(selector).click();
            await new Promise((done) => setTimeout(done, wait));
          }
        }, steps);
      const open = (slug) => `[data-level-open="${slug}"]`;
      for (const wait of [0, 60, 250]) {
        await click(
          [open('naive'), wait],
          [open('advanced'), wait],
          [open('intermediate'), wait],
        );
        await settled(page, 'intermediate');
        assert.deepEqual(await look(page), opened('intermediate'));
        await click(
          ['#intermediate-panel [data-pipeline-close]', wait],
          [open('naive'), wait],
          ['#naive-panel [data-pipeline-close]', wait],
        );
        await closes(page, 'naive');
        assert.equal(await page.locator('.is-mounting').count(), 0);
      }
    }),
  'opening is one movement, from the card to the finished panel': () =>
    Promise.all(
      [1280, 375].map((width) =>
        visit(
          { viewport: { width, height: 900 } },
          'pipeline/',
          async (page) => {
            const seen = await page.evaluate(async () => {
              const root = document.documentElement;
              const card = document.querySelector('[data-level-open="naive"]');
              const panel = document.querySelector('#naive-panel');
              const from = card.offsetWidth;
              const widths = [],
                stretched = [];
              card.click();
              const frame = () => new Promise(requestAnimationFrame);
              const moves = () =>
                document
                  .getAnimations()
                  .filter(({ effect }) =>
                    effect.pseudoElement?.startsWith('::view-transition'),
                  );
              const isBox = ({ effect, animationName }) =>
                !animationName &&
                effect.pseudoElement === '::view-transition-group(pipeline)';
              const limit = performance.now() + 5000;
              while (!moves().some(isBox) && performance.now() < limit)
                await frame();
              // Steps through the movement, so a busy machine sees every part of it.
              const all = moves();
              const { duration } = all.find(isBox).effect.getTiming();
              all.forEach((move) => move.pause());
              for (let step = 0; step < 20; step++) {
                all.forEach((move) => {
                  move.currentTime = (duration * step) / 20;
                });
                const width = (part) =>
                  parseFloat(
                    getComputedStyle(
                      root,
                      `::view-transition-${part}(pipeline)`,
                    ).width,
                  );
                widths.push(width('group'));
                if (Math.abs(width('new') - panel.offsetWidth) > 1)
                  stretched.push(width('new'));
              }
              all.forEach((move) => move.play());
              while (
                root.classList.contains('is-expanding') &&
                performance.now() < limit
              )
                await frame();
              // Nothing is left to load, fade or scroll once it stops.
              const top = scrollY;
              const ready =
                !!panel.querySelector('.pipeline-enhanced') &&
                !document.querySelector('.is-mounting');
              await new Promise((done) => setTimeout(done, 700));
              return {
                from,
                to: panel.offsetWidth,
                widths,
                stretched,
                ready,
                moved: scrollY - top,
              };
            });
            assert.ok(
              Math.abs(seen.widths[0] - seen.from) < 2,
              'not from the card',
            );
            seen.widths.forEach((width, i) =>
              assert.ok(!i || width >= seen.widths[i - 1] - 0.5, 'it shrank'),
            );
            assert.ok(Math.abs(seen.widths.at(-1) - seen.to) < 2);
            assert.deepEqual(seen.stretched, []);
            assert.ok(seen.ready, 'the stages arrived late');
            assert.equal(seen.moved, 0, 'the page scrolled afterwards');
          },
        ),
      ),
    ),
  'Escape at any point while it opens closes it again': () =>
    visit({}, 'pipeline/', async (page) => {
      for (const wait of [0, 40, 200, 450]) {
        await page.evaluate(async (wait) => {
          document.querySelector('[data-level-open="naive"]').click();
          if (wait) await new Promise((done) => setTimeout(done, wait));
          document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          );
        }, wait);
        await page.waitForTimeout(900);
        await closes(page, 'naive');
      }
    }),
  'a reader who scrolls while it opens is left alone': () =>
    visit({}, 'pipeline/', async (page) => {
      await page.evaluate(async () => {
        document.querySelector('[data-level-open="naive"]').click();
        await new Promise((done) => setTimeout(done, 200));
        scrollTo({ top: 90, behavior: 'instant' });
      });
      await settled(page, 'naive');
      assert.equal(await page.evaluate(() => scrollY), 90);
    }),
  'stages show as a plain list when motion is slow to load': () =>
    visit({}, 'pipeline/', async (page) => {
      // Never answered, like a stalled connection.
      await page.route(/ScrollTrigger/, () => {});
      await page.reload({ waitUntil: 'load' });
      await card(page, 'naive').click();
      await page.waitForTimeout(2600);
      const opacity = await page
        .locator('#naive-panel [data-pipeline]')
        .evaluate((element) => getComputedStyle(element).opacity);
      assert.equal(opacity, '1');
      assert.equal(await page.locator('.is-mounting').count(), 0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }),
  'a click still counts when the window is resized just before it': () =>
    visit({}, 'pipeline/', async (page) => {
      // Stalled, so the click is still waiting when the resize is handled.
      await page.route(/ScrollTrigger/, () => {});
      await page.reload({ waitUntil: 'load' });
      await page.evaluate(async () => {
        Object.defineProperty(window, 'innerWidth', { value: innerWidth - 1 });
        dispatchEvent(new Event('resize'));
        await new Promise((done) => setTimeout(done, 90));
        document.querySelector('[data-level-open="naive"]').click();
      });
      await page.waitForTimeout(2600);
      assert.deepEqual(await look(page), opened('naive'));
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }),
  'reduced motion opens, switches and closes at once': () =>
    visit({ reducedMotion: 'reduce' }, 'pipeline/', async (page) => {
      const now = (selector) =>
        page.evaluate((selector) => {
          document.querySelector(selector).click();
          return document.querySelectorAll('.is-expanding').length;
        }, selector);
      assert.equal(await now('[data-level-open="naive"]'), 0);
      assert.deepEqual(await look(page), opened('naive'));
      assert.equal(await now('[data-level-open="advanced"]'), 0);
      assert.deepEqual(await look(page), opened('advanced'));
      await still(page);
      const tops = await page.$$eval('#advanced-panel [data-stage]', (stages) =>
        stages.map((stage) => stage.getBoundingClientRect().top),
      );
      assert.equal(tops.length, 6);
      assert.deepEqual(
        tops,
        tops.toSorted((a, b) => a - b),
      );
      assert.equal(await page.locator('.pin-spacer').count(), 0);
      await page.keyboard.press('Escape');
      await closes(page, 'advanced');
    }),
  'level pages stay open with no cards and no Close': () =>
    visit({}, 'naive/', async (page) => {
      await page.waitForSelector('.pipeline-enhanced');
      assert.equal(
        await page.locator('[data-level-open], [data-pipeline-close]').count(),
        0,
      );
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('[data-pipeline]').isVisible());
    }),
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
