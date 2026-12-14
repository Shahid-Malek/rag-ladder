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

try {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
  });
  // Keep the test offline: stub the star count and the LinkedIn tab.
  await context.route('https://api.github.com/**', (route) =>
    route.fulfill({ json: { stargazers_count: 7 } }),
  );
  await context.route('https://www.linkedin.com/**', (route) =>
    route.fulfill({ body: 'stub' }),
  );
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  const menu = page.locator('.mobile-menu');
  await menu.locator('summary').click();
  assert.equal(await menu.getAttribute('open'), '');
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    menu.locator('.menu-byline').click(),
  ]);
  await tab.close();
  // An external link opens a new tab, so no page-load closes the menu for us.
  assert.equal(await menu.getAttribute('open'), null);
  console.log('mobile menu closes after the external byline tap');
} finally {
  await browser.close();
}
