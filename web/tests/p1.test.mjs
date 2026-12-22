// Checks the built site; run `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
assert.ok(
  existsSync(dist),
  'dist/ missing: run `npm run build` before `npm test`',
);
const files = readdirSync(dist, { recursive: true });
const htmlFiles = files.filter((file) => file.endsWith('.html'));
const read = (file) => readFileSync(join(dist, file), 'utf8');
// Rendered copy as a reader sees it: no scripts, styles, tags or entities.
const visible = (html) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, ' ');
const results = JSON.parse(
  readFileSync(
    new URL('../../results/final_results.json', import.meta.url),
    'utf8',
  ),
);
const ids = ['L1', 'L2', 'L3'];
const percent = (value) => (value * 100).toFixed(1);
const metric = (id, name) => results.levels[id].overall.metrics[name];
const seconds = (id) =>
  results.levels[id].saved_overall_at_cutoffs['5'].query_seconds;
const duration = (value) =>
  value < 1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(1)} s`;
const cards = (html) =>
  [...html.matchAll(/<a class="stat-card[\s\S]*?<\/a>/g)].map(([card]) => card);

test('published numbers are the ones the copy was written for', () => {
  const table = (name) => ids.map((id) => metric(id, name));
  assert.deepEqual(table('hit@1').map(percent), ['46.2', '45.1', '59.8']);
  assert.deepEqual(
    table('mrr@5').map((value) => value.toFixed(2)),
    ['0.72', '0.75', '0.87'],
  );
  assert.deepEqual(table('recall@5').map(percent), ['83.8', '88.4', '91.9']);
  assert.deepEqual(ids.map(seconds).map(duration), ['16 ms', '48 ms', '1.9 s']);
});

test('every level card leads with Hit@1 from final_results.json', () => {
  const home = cards(read('index.html'));
  const compare = cards(read('compare/index.html'));
  assert.equal(home.length, 6);
  assert.equal(compare.length, 3);
  [...home, ...compare].forEach((card, index) => {
    const value = metric(ids[index % 3], 'hit@1');
    assert.match(card, new RegExp(`>${percent(value)} percent Hit at 1<`));
    assert.match(card, new RegExp(`data-countup="${value * 100}"`));
    assert.match(visible(card), /Hit@1/);
    assert.doesNotMatch(card, /Hit@5|Hit at 5/);
  });
});

test('hero cards show MRR@5 and Recall@5 for each level', () => {
  cards(read('index.html'))
    .slice(0, 3)
    .forEach((card, index) => {
      const copy = visible(card);
      const id = ids[index];
      assert.ok(copy.includes(`MRR@5 ${metric(id, 'mrr@5').toFixed(2)}`), copy);
      assert.ok(
        copy.includes(`Recall@5 ${percent(metric(id, 'recall@5'))}%`),
        copy,
      );
    });
});
