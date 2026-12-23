// Checks the level pages in the built site, plus a build with the demo unlocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'astro';

const root = fileURLToPath(new URL('..', import.meta.url));
const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function levelPage(dist, slug) {
  const html = readFileSync(join(dist, slug, 'index.html'), 'utf8');
  const nav =
    html.match(/<nav class="level-actions"[\s\S]*?<\/nav>/)?.[0] ?? '';
  return {
    html,
    title: html.match(/<title>([^<]*)/)[1],
    cards: [
      ...nav.matchAll(/<a ([^>]*data-view-link[^>]*)>([\s\S]*?)<\/a>/g),
    ].map(([, attributes, content]) => ({
      href: attributes.match(/href="([^"]*)"/)[1],
      current: /aria-current="page"/.test(attributes),
      text: text(content),
    })),
    compare: nav.match(
      /<a [^>]*href="([^"]*\/compare\/)"[^>]*>([\s\S]*?)<\/a>/,
    ),
    shown: [
      ...html.matchAll(
        /<(?:section|div)\b([^>]*data-view-panel="([^"]+)"[^>]*)>/g,
      ),
    ]
      .filter(([, attributes]) => !/\shidden/.test(attributes))
      .map((match) => match[2]),
  };
}
const card = (slug, view, content, current) => ({
  href: `/rag-ladder/${slug}/?view=${view}`,
  current,
  text: content,
});
const how = 'How it works See each stage of the pipeline';

function checkAdvanced(dist) {
  const page = levelPage(dist, 'advanced');
  assert.equal(page.title, 'Advanced · Run locally · RAG-Ladder');
  assert.deepEqual(page.shown, ['try']);
  assert.deepEqual(page.cards, [
    card('advanced', 'try', 'Run locally Set it up on your own machine', true),
    card('advanced', 'how-it-works', how, false),
  ]);
}

test('level pages open on How it works while the demo is locked', () => {
  const dist = join(root, 'dist');
  for (const [slug, name] of [
    ['naive', 'Naive'],
    ['intermediate', 'Intermediate'],
  ]) {
    const page = levelPage(dist, slug);
    assert.equal(page.title, `${name} · How it works · RAG-Ladder`);
    assert.deepEqual(page.shown, ['how-it-works']);
    assert.deepEqual(page.cards, [
      card(slug, 'how-it-works', how, true),
      card(
        slug,
        'try',
        'Try it Coming soon Ask questions on your own PDF',
        false,
      ),
    ]);
  }
  checkAdvanced(dist);
});

test('every level page links to Compare and renders its pipeline once', () => {
  for (const slug of ['naive', 'intermediate', 'advanced']) {
    const { html, compare } = levelPage(join(root, 'dist'), slug);
    assert.equal(compare?.[1], '/rag-ladder/compare/', slug);
    assert.equal(text(compare[2]), '← Compare all three levels', slug);
    assert.equal((html.match(/data-pipeline-explorer/g) || []).length, 1, slug);
    // Logo files carry their own ids; only the page's ids matter here.
    const ids = [
      ...html.replace(/<svg[\s\S]*?<\/svg>/g, '').matchAll(/\sid="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual(
      ids.filter((id, index) => ids.indexOf(id) !== index),
      [],
      `${slug}: duplicate ids`,
    );
  }
});

test('unlocking the demo alone restores Try it as the first, default view', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'rag-ladder-unlocked-'));
  process.env.ASTRO_TELEMETRY_DISABLED = '1';
  try {
    await build({
      root,
      outDir,
      cacheDir: join(outDir, '.cache'),
      logLevel: 'silent',
      vite: {
        plugins: [
          {
            name: 'unlock-demo-for-test',
            enforce: 'pre',
            transform(source, id) {
              if (id.split('?')[0].endsWith('/SafeTryDemo.tsx'))
                return source.replace(
                  'DEMO_LOCKED = true',
                  'DEMO_LOCKED = false',
                );
            },
          },
        ],
      },
    });
    for (const [slug, name] of [
      ['naive', 'Naive'],
      ['intermediate', 'Intermediate'],
    ]) {
      const page = levelPage(outDir, slug);
      assert.equal(page.title, `${name} · Try it · RAG-Ladder`);
      assert.deepEqual(page.shown, ['try']);
      assert.deepEqual(page.cards, [
        card(slug, 'try', 'Try it Ask questions on your own PDF', true),
        card(slug, 'how-it-works', how, false),
      ]);
    }
    checkAdvanced(outDir);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
