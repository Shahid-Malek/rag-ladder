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

test('homepage carries one accurate significance note, right under the hero numbers', () => {
  const home = read('index.html');
  assert.equal((home.match(/data-significance-note/g) || []).length, 1);
  const note = visible(
    home.match(/<p[^>]*data-significance-note[\s\S]*?<\/p>/)[0],
  );
  assert.match(note, /184 answerable questions/);
  assert.match(
    note,
    /gains over Naive in MRR@5 and Recall@5 are statistically distinguishable/,
  );
  assert.match(note, /Hit@5 differences are not/);
  assert.match(note, /Hit@1 was not tested/);
  assert.match(note, /longer passages/);
  // No second note anywhere else on the page.
  assert.equal(
    (visible(home).match(/statistically|significan/gi) || []).length,
    1,
  );
  assert.ok(
    home.indexOf('data-significance-note') > home.indexOf('hero-stat-panel') &&
      home.indexOf('data-significance-note') < home.indexOf('pipeline-cta'),
  );
  // Compare and Results keep a full note.
  for (const file of ['compare/index.html', 'results/index.html'])
    assert.ok(visible(read(file)).includes(note.trim()), file);
});

test('the published paired comparisons support the significance note', () => {
  const verdict = (pair, name) =>
    results.paired_comparisons.find(
      (row) => row.comparison === pair && row.metric === name,
    )?.verdict;
  assert.equal(verdict('L3 minus L1', 'mrr@5'), 'distinguishable');
  assert.equal(verdict('L3 minus L1', 'recall@5'), 'distinguishable');
  for (const pair of ['L2 minus L1', 'L3 minus L1', 'L3 minus L2']) {
    assert.equal(verdict(pair, 'hit@5'), 'not distinguishable');
    assert.equal(verdict(pair, 'hit@1'), undefined);
  }
  assert.match(results.levels.L3.configuration, /parents up to 1500/);
  assert.match(results.levels.L1.configuration, /up to 400/);
  assert.match(results.levels.L2.configuration, /up to 400/);
});

test('retrieval time per query is shown by the hero numbers and in the Compare table', () => {
  const expected = ids.map(seconds).map(duration);
  const home = read('index.html');
  cards(home)
    .slice(0, 3)
    .forEach((card, index) =>
      assert.ok(visible(card).includes(`Time/query ${expected[index]}`), card),
    );
  const ratio = Number((seconds('L3') / seconds('L1')).toPrecision(2));
  assert.equal(ratio, 120);
  assert.ok(
    visible(home).includes(`takes about ${ratio} times as long as Naive`),
  );
  const compare = read('compare/index.html');
  const row = compare.match(
    /<tr>\s*<th scope="row">Retrieval time per query[\s\S]*?<\/tr>/,
  );
  assert.ok(row, 'Compare has no speed row');
  assert.deepEqual(
    [...row[0].matchAll(/<td[^>]*>([^<]+)<\/td>/g)].map((cell) => cell[1]),
    expected.map((value) => `about ${value}`),
  );
  const label =
    'Mean local retrieval time from the saved evaluation run. Not a benchmark; answer generation is not included.';
  for (const page of [home, compare]) assert.ok(visible(page).includes(label));
  assert.match(
    visible(read('results/index.html')),
    /response speed are not ranked here/,
  );
});

test('no page uses evaluation jargon in copy, captions or meta descriptions', () => {
  for (const file of htmlFiles)
    assert.doesNotMatch(
      read(file),
      /frozen|processing[- ]off|generation off/i,
      file,
    );
  for (const file of [
    'compare/index.html',
    'results/index.html',
    'pipeline/index.html',
  ])
    assert.match(
      visible(read(file)),
      /scores measure search only\. Query rewriting, retries and answer writing were turned off\./,
      file,
    );
});

test('metrics are explained in visible text', () => {
  assert.ok(
    visible(read('index.html')).includes(
      'Hit@1: how often the first result contained all the evidence needed to answer.',
    ),
  );
  const compare = read('compare/index.html');
  const terms = [...compare.matchAll(/<dt[^>]*>([^<]+)<\/dt>/g)].map(
    (term) => term[1],
  );
  assert.deepEqual(terms, ['Hit@1', 'Hit@5', 'MRR@5', 'Recall@5']);
});

test('homepage intro is plain English and promises no live demo', () => {
  const copy = visible(read('index.html'));
  assert.match(
    copy,
    /I built the same system three ways and measured what each step adds\./,
  );
  assert.doesNotMatch(copy, /upload your|ask questions about/i);
});

test('Results is server-rendered with all three levels selected', () => {
  const page = read('results/index.html');
  assert.equal((page.match(/data-result-panel/g) || []).length, 3);
  assert.equal((page.match(/aria-pressed="true"/g) || []).length, 3);
  assert.doesNotMatch(page, /Choose a level to see its saved evidence/);
});

test('Pipeline is server-rendered on Naive only', () => {
  const page = read('pipeline/index.html');
  const pressed = [
    ...page.matchAll(/data-level-choice="(\w+)" aria-pressed="(\w+)"/g),
  ].map((match) => match.slice(1));
  assert.deepEqual(pressed, [
    ['naive', 'true'],
    ['intermediate', 'false'],
    ['advanced', 'false'],
  ]);
  const panels = [
    ...page.matchAll(/<div data-explorer-panel="(\w+)"([^>]*)>/g),
  ].map(([, slug, rest]) => [slug, /\shidden/.test(rest)]);
  assert.deepEqual(panels, [
    ['naive', false],
    ['intermediate', true],
    ['advanced', true],
  ]);
});
