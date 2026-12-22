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
const headings = [
  'Found the right page',
  'Key terms found',
  'Ranking quality (out of 1)',
];
const summaries = [
  'Within top 5 results',
  'Expected keywords in results',
  'How high answers rank',
];
const numbers = [
  ['79.9%', '87.0%', '90.8%'],
  ['83.8%', '88.4%', '91.9%'],
  ['0.721', '0.754', '0.866'],
];

// Runs in the page: logs every change with its time, and counts live timers.
function instrument() {
  window.changes = [];
  window.frames = [];
  const beats = new Set();
  const { setInterval: set, clearInterval: clear } = window;
  window.setInterval = (fn, ms, ...rest) => {
    const id = set(fn, ms, ...rest);
    if (ms === 2500) beats.add(id);
    return id;
  };
  window.clearInterval = (id) => {
    beats.delete(id);
    clear(id);
  };
  window.liveBeats = () => beats.size;
  window.shown = () =>
    [...document.querySelectorAll('#hero h2 [data-comparison]')].findIndex(
      (item) => item.getAttribute('aria-hidden') !== 'true',
    );
  let last = {};
  new MutationObserver(() => {
    if (!document.querySelector('#hero h2 [data-comparison]')) {
      last = {};
      return;
    }
    const now = {
      panel: window.shown(),
      headline: document.querySelector('[data-headline]').textContent.trim(),
    };
    for (const kind of ['panel', 'headline'])
      if (last[kind] !== undefined && last[kind] !== now[kind])
        window.changes.push({ kind, value: now[kind], at: performance.now() });
    last = now;
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
}
const settled = (page) =>
  page.waitForFunction(
    () =>
      document.querySelectorAll('#hero [data-countup][data-countup-done]')
        .length === 3,
  );
const shown = (page) => page.evaluate(() => window.shown());
const panelChanges = (page) =>
  page.evaluate(() => window.changes.filter(({ kind }) => kind === 'panel'));
const now = (page) => page.evaluate(() => performance.now());
const between = (value, low, high, label) =>
  assert.ok(value >= low && value <= high, `${label}: ${Math.round(value)} ms`);
// No change for longer than one full turn.
async function staysPut(page, label) {
  const before = (await panelChanges(page)).length;
  await page.waitForTimeout(6000);
  assert.equal((await panelChanges(page)).length, before, label);
}
// The next change comes a full five seconds after `since`.
async function resumesFrom(page, since, label) {
  const before = (await panelChanges(page)).length;
  await page.waitForFunction(
    (count) =>
      window.changes.filter(({ kind }) => kind === 'panel').length > count,
    before,
    { timeout: 8000 },
  );
  between((await panelChanges(page))[before].at - since, 4800, 5600, label);
}
const leave = (page) => page.mouse.move(5, 300);
// What assistive technology gets, from the browser's own accessibility tree.
const exposed = async (page, index) => {
  for (const [level, name] of ['NAIVE', 'INTERMEDIATE', 'ADVANCED'].entries())
    assert.equal(
      await page
        .locator('.hero-stat-panel')
        .getByRole('link', {
          name: `${name} ${headings[index]}: ${numbers[index][level].replace('%', ' percent')}`,
          exact: true,
        })
        .count(),
      1,
      `${name}, comparison ${index}`,
    );
  assert.equal(
    await page
      .locator('.hero-stat-panel')
      .getByRole('heading', { name: headings[index], exact: true })
      .count(),
    1,
  );
  assert.deepEqual(
    await page
      .locator('.hero-summary [data-comparison]:not([aria-hidden])')
      .allTextContents(),
    [summaries[index]],
  );
};
const boxes = () =>
  [
    ...document.querySelectorAll(
      '#hero, .hero-stat-panel, #hero h2, .hero-summary, #hero .stat-card, #hero .eyebrow, #hero .stat-value, .hero-controls, .hero-controls button',
    ),
  ].map((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return [x, y + scrollY, width, height].map(Math.round).join();
  });

const scenarios = {
  async 'order, loop, timing and a still layout'(page) {
    await settled(page);
    const started = await now(page);
    await page.evaluate((source) => {
      const boxes = new Function(`return (${source})()`);
      const seen = new Set();
      window.layouts = seen;
      window.animated = new Set();
      window.longest = 0;
      const sample = () => {
        seen.add(boxes().join('|'));
        for (const animation of document
          .querySelector('.hero-stat-panel')
          .getAnimations({ subtree: true })) {
          if (!animation.effect.target.matches('[data-comparison]')) continue;
          animation.effect
            .getKeyframes()
            .forEach((frame) =>
              Object.keys(frame).forEach((key) => window.animated.add(key)),
            );
          window.longest = Math.max(
            window.longest,
            animation.effect.getComputedTiming().endTime,
          );
        }
        requestAnimationFrame(sample);
      };
      sample();
    }, boxes.toString());
    await page.waitForFunction(
      () => window.changes.filter(({ kind }) => kind === 'panel').length === 4,
      null,
      { timeout: 25000 },
    );
    const all = await page.evaluate(() => window.changes);
    const panel = all.filter(({ kind }) => kind === 'panel');
    assert.deepEqual(
      panel.map(({ value }) => value),
      [1, 2, 0, 1],
    );
    between(panel[0].at - started, 4700, 5500, 'first turn');
    panel.slice(1).forEach(({ at }, index) => {
      between(at - panel[index].at, 4800, 5300, 'one turn');
    });
    panel.forEach(({ at }) => {
      const headline = all.filter(
        (change) => change.kind === 'headline' && change.at < at,
      );
      between(at - headline.at(-1).at, 2300, 2800, 'offset from headline');
    });
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => ({
      layouts: window.layouts.size,
      animated: [...window.animated].sort(),
      longest: window.longest,
      status: document.querySelector('.hero-stat-panel [role="status"]')
        .textContent,
      countups: [...document.querySelectorAll('#hero [data-countup]')].map(
        (item) => item.textContent,
      ),
    }));
    assert.equal(seen.layouts, 1, 'something moved');
    assert.deepEqual(seen.animated, [
      'composite',
      'computedOffset',
      'easing',
      'offset',
      'opacity',
      'transform',
    ]);
    between(seen.longest, 500, 700, 'whole transition');
    assert.equal(seen.status, '', 'automatic changes are not announced');
    assert.deepEqual(seen.countups, ['79.9', '87.0', '90.8']);
  },

  async 'hover pauses, leaving gives a full turn'(page) {
    await settled(page);
    await page.locator('#hero h2').hover();
    await staysPut(page, 'changed under the pointer');
    const since = await now(page);
    await leave(page);
    await resumesFrom(page, since, 'after hover');
  },

  async 'keyboard focus pauses, leaving gives a full turn'(page) {
    await settled(page);
    await page.locator('.hero-actions a').last().focus();
    await page.keyboard.press('Tab');
    assert.ok(
      await page.evaluate(() =>
        document.activeElement.matches('#hero .stat-card:focus-visible'),
      ),
    );
    await staysPut(page, 'changed while focused');
    const since = await now(page);
    await page.keyboard.press('Shift+Tab');
    await resumesFrom(page, since, 'after focus');
  },

  async 'scrolling away or hiding the tab pauses'(page) {
    await settled(page);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await staysPut(page, 'changed off screen');
    let since = await now(page);
    await page.evaluate(() => scrollTo(0, 0));
    await resumesFrom(page, since, 'after scrolling back');
    const hide = (hidden) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, 'hidden', {
          configurable: true,
          value: hidden,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    await staysPut(page, 'changed in a hidden tab');
    since = await now(page);
    await hide(false);
    await resumesFrom(page, since, 'after showing the tab');
  },

  async 'every comparison counts up from zero'(page) {
    await settled(page);
    await page.evaluate(() => {
      window.counts = { 1: [], 2: [], 0: [] };
      const sample = () => {
        const index = window.shown();
        if (window.changes.some(({ kind }) => kind === 'panel'))
          window.counts[index].push(
            [
              ...document.querySelectorAll(
                `#hero .stat-value [data-comparison="${index}"] [data-number]`,
              ),
            ].map((item) => item.textContent),
          );
        requestAnimationFrame(sample);
      };
      sample();
    });
    await page.waitForFunction(
      () => window.changes.filter(({ kind }) => kind === 'panel').length === 3,
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(2200);
    const counts = await page.evaluate(() => window.counts);
    for (const index of [1, 2, 0]) {
      const final = numbers[index].map((text) => text.replace('%', ''));
      assert.deepEqual(
        counts[index][0],
        index === 2 ? Array(3).fill('0.000') : Array(3).fill('0.0'),
        `comparison ${index} start`,
      );
      assert.deepEqual(counts[index].at(-1), final, `comparison ${index} end`);
      for (let level = 0; level < 3; level++) {
        const values = counts[index].map((row) => Number(row[level]));
        assert.ok(new Set(values).size > 10, 'jumped instead of counting');
        values.forEach((value, at) =>
          assert.ok(!at || value >= values[at - 1], 'counted backwards'),
        );
      }
    }
  },

  async 'a dot shows its comparison, announces it and stops the cycle'(page) {
    const dot = (index) =>
      page.getByRole('button', {
        name: `Show ${headings[index].toLowerCase()}`,
        exact: true,
      });
    // During the count-up: it must settle, not keep writing while fading.
    await dot(2).click();
    assert.equal(await shown(page), 2);
    assert.deepEqual(
      await page
        .locator('#hero [data-countup]')
        .evaluateAll((all) => all.map((item) => item.textContent)),
      ['79.9', '87.0', '90.8'],
    );
    assert.equal(await dot(2).getAttribute('aria-pressed'), 'true');
    assert.equal(await dot(0).getAttribute('aria-pressed'), 'false');
    assert.equal(
      await page.locator('.hero-stat-panel [role="status"]').textContent(),
      'Ranking quality (out of 1): Naive 0.721, Intermediate 0.754, Advanced 0.866',
    );
    await exposed(page, 2);
    await leave(page);
    await staysPut(page, 'changed after choosing a dot');
    await dot(1).click();
    await exposed(page, 1);
    // Leaving mid-count lands the old numbers on their real values.
    await dot(0).click();
    assert.deepEqual(
      await page
        .locator('#hero .stat-value [data-comparison="1"] [data-number]')
        .evaluateAll((all) => all.map((item) => item.textContent)),
      ['83.8', '88.4', '91.9'],
    );
  },

  async 'leaving and returning keeps one timer'(page) {
    await settled(page);
    for (let trip = 0; trip < 2; trip++) {
      assert.equal(await page.evaluate(() => window.liveBeats()), 1);
      await page.locator('header a[href$="/compare/"]').first().click();
      await page.waitForURL('**/compare/');
      await page.waitForFunction(() => !document.querySelector('#hero'));
      assert.equal(await page.evaluate(() => window.liveBeats()), 0);
      await page.goBack();
      await page.waitForSelector('#hero');
      await leave(page);
      await settled(page);
    }
    await page.evaluate(() => (window.changes = []));
    await page.waitForFunction(
      () => window.changes.filter(({ kind }) => kind === 'panel').length === 2,
      null,
      { timeout: 14000 },
    );
    const changes = await panelChanges(page);
    assert.deepEqual(
      changes.map(({ value }) => value),
      [1, 2],
    );
    between(changes[1].at - changes[0].at, 4800, 5300, 'turn after returning');
    assert.equal(await page.evaluate(() => window.liveBeats()), 1);
  },
};
const reducedMotion = async (page) => {
  await settled(page);
  assert.equal(await shown(page), 0);
  await exposed(page, 0);
  await staysPut(page, 'cycled with reduced motion');
  const animations = await page.evaluate(() => {
    document.querySelectorAll('[data-show-comparison]')[1].click();
    return [
      ...document.querySelectorAll('.hero-stat-panel [data-comparison]'),
    ].flatMap((item) => item.getAnimations()).length;
  });
  assert.equal(animations, 0);
  assert.deepEqual(
    await page
      .locator('#hero .stat-value [data-comparison="1"] [data-number]')
      .evaluateAll((all) => all.map((item) => item.textContent)),
    ['83.8', '88.4', '91.9'],
  );
  await exposed(page, 1);
};
const measure = async (page, width) => {
  // On a phone the panel starts below the fold and counts up once in view.
  await page
    .locator('.stats-compact')
    .evaluate((grid) => grid.scrollIntoView({ block: 'center' }));
  await settled(page);
  const layouts = [];
  for (let index = 0; index < 3; index++) {
    await page.locator('[data-show-comparison]').nth(index).click();
    await leave(page);
    // Let the card's own hover lift, the fade and the count-up finish.
    await page.waitForTimeout(2200);
    assert.deepEqual(
      await page
        .locator('#hero .stat-value [data-comparison]:not([aria-hidden])')
        .evaluateAll((all) =>
          all.map((item) => item.querySelector('[aria-hidden]').textContent),
        ),
      numbers[index],
    );
    layouts.push(await page.evaluate(boxes));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.deepEqual(layouts[1], layouts[0], `${width}px shifted`);
  assert.deepEqual(layouts[2], layouts[0], `${width}px shifted`);
  for (const button of await page.locator('.hero-controls button').all()) {
    const { width: across, height } = await button.boundingBox();
    assert.ok(across >= 24 && height >= 24, 'tap area under 24px');
  }
};
const noScript = async (page) => {
  assert.equal(await page.locator('.hero-controls').isVisible(), false);
  await exposed(page, 0);
  assert.deepEqual(
    await page
      .locator('#hero [data-comparison]')
      .evaluateAll((all) => all.map((item) => getComputedStyle(item).opacity)),
    Array(5).fill(['1', '0', '0']).flat(),
  );
};

async function run(name, options, scenario) {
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
  await page.addInitScript(instrument);
  await page.goto(`${base}/`);
  try {
    await scenario(page);
  } catch (error) {
    error.message = `${name}: ${error.message}`;
    throw error;
  }
  assert.deepEqual(problems, [], name);
  await context.close();
  console.log(`${name}: passed`);
}

try {
  const outcomes = await Promise.allSettled([
    ...Object.entries(scenarios).map(([name, scenario]) =>
      run(name, {}, scenario),
    ),
    run('reduced motion', { reducedMotion: 'reduce' }, reducedMotion),
    run('no JavaScript', { javaScriptEnabled: false }, noScript),
    ...[375, 768, 1280].map((width) =>
      run(`${width}px layout`, { viewport: { width, height: 900 } }, (page) =>
        measure(page, width),
      ),
    ),
  ]);
  const failed = outcomes.filter(({ status }) => status === 'rejected');
  failed.forEach(({ reason }) => console.error(reason.message));
  assert.equal(failed.length, 0, `${failed.length} hero cycle cases failed`);
  console.log(`${outcomes.length} hero cycle cases passed.`);
} finally {
  await browser.close();
}
