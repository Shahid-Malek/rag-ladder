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
const hero = () =>
  read('index.html').match(/<section[^>]*id="hero"[\s\S]*?<\/section>/)[0];

test('published numbers are the ones the copy was written for', () => {
  const table = (name) => ids.map((id) => metric(id, name));
  assert.deepEqual(table('location_hit@5').map(percent), [
    '79.9',
    '87.0',
    '90.8',
  ]);
  assert.deepEqual(table('hit@1').map(percent), ['46.2', '45.1', '59.8']);
  assert.deepEqual(
    table('mrr@5').map((value) => value.toFixed(2)),
    ['0.72', '0.75', '0.87'],
  );
  assert.deepEqual(table('recall@5').map(percent), ['83.8', '88.4', '91.9']);
  assert.deepEqual(
    table('mrr@5').map((value) => value.toFixed(3)),
    ['0.721', '0.754', '0.866'],
  );
  assert.deepEqual(ids.map(seconds).map(duration), ['16 ms', '48 ms', '1.9 s']);
});

test('every full-size level card leads with the right-page score from final_results.json', () => {
  const home = cards(read('index.html'));
  const compare = cards(read('compare/index.html'));
  assert.equal(home.length, 6);
  assert.equal(compare.length, 3);
  [...home.slice(3), ...compare].forEach((card, index) => {
    const value = metric(ids[index % 3], 'location_hit@5');
    assert.match(card, new RegExp(`>${percent(value)} percent<`));
    assert.match(card, new RegExp(`data-countup="${value * 100}"`));
    assert.match(visible(card), /Found the right page/);
    assert.doesNotMatch(card, /Hit@|Hit at/);
  });
  // The full-size cards keep their description and link text.
  [...home.slice(3), ...compare].forEach((card) =>
    assert.match(visible(card), /Explore (Naive|Intermediate|Advanced)/),
  );
});

// One entry per stacked comparison: its index, whether it is exposed, its copy.
const stacked = (html) =>
  html
    .split(/(?=<span data-comparison=")/)
    .slice(1)
    .map((part) => ({
      index: Number(part.match(/data-comparison="(\d)"/)[1]),
      exposed: !/^<span[^>]*aria-hidden="true"/.test(part),
      spoken: part.match(/class="sr-only">([^<]*)</)?.[1],
      shown: visible(
        part
          .replace(/<(\/h2|\/p)>[\s\S]*$/, '')
          .replace(/<span class="sr-only">[^<]*<\/span>/, ''),
      )
        .replace(/\s+/g, ' ')
        .trim()
        .replace(' %', '%'),
    }));
const comparisons = [
  ['Found the right page', 'location_hit@5'],
  ['Key terms found', 'recall@5'],
  ['Ranking quality (out of 1)', 'mrr@5'],
];

test('hero stacks three comparisons and exposes only the first', () => {
  const panel = hero().match(/<div class="hero-stat-panel"[\s\S]*$/)[0];
  const heading = stacked(panel.match(/<h2[\s\S]*?<\/h2>/)[0]);
  assert.deepEqual(
    heading.map(({ index, exposed, shown }) => [index, exposed, shown]),
    comparisons.map(([title], index) => [index, index === 0, title]),
  );
  const summary = stacked(
    panel.match(/<p class="hero-summary[\s\S]*?<\/p>/)?.[0] ?? '',
  );
  assert.deepEqual(
    summary.map(({ index, exposed, shown }) => [index, exposed, shown]),
    [
      [0, true, 'Within top 5 results'],
      [1, false, 'Expected keywords in results'],
      [2, false, 'How high answers rank'],
    ],
  );
  const stats = cards(panel);
  assert.equal(stats.length, 3);
  stats.forEach((card, level) => {
    const name = ['Naive', 'Intermediate', 'Advanced'][level];
    assert.ok(visible(card).includes(name.toUpperCase()));
    assert.ok(
      card.includes(
        `href="/rag-ladder/${name.toLowerCase()}/?view=how-it-works"`,
      ),
    );
    assert.deepEqual(
      stacked(card),
      comparisons.map(([title, key], index) => {
        const value = metric(ids[level], key);
        const text = key === 'mrr@5' ? value.toFixed(3) : percent(value);
        return {
          index,
          exposed: index === 0,
          spoken: `${title}: ${text}${key === 'mrr@5' ? '' : ' percent'}`,
          shown: key === 'mrr@5' ? text : `${text}%`,
        };
      }),
    );
  });
  // Only the first comparison counts up.
  assert.deepEqual(
    [...panel.matchAll(/data-countup="([^"]+)"/g)].map((m) => Number(m[1])),
    ids.map((id) => metric(id, 'location_hit@5') * 100),
  );
});

test('hero controls are named buttons', () => {
  const controls = hero().match(/<div class="hero-controls"[\s\S]*$/)[0];
  assert.deepEqual(
    [
      ...controls.matchAll(/<button type="button"[^>]*aria-label="([^"]+)"/g),
    ].map((m) => m[1]),
    [
      'Show found the right page',
      'Show key terms found',
      'Show ranking quality (out of 1)',
    ],
  );
});

test('hero keeps its headline, description and four buttons without the extra lines', () => {
  const copy = visible(hero());
  assert.match(copy, /Same notes\. Three ways to answer\./);
  assert.match(copy, /Which search method finds the right page/);
  const actions = hero().match(/<div class="hero-actions"[\s\S]*?<\/div>/)[0];
  assert.deepEqual(
    [...actions.matchAll(/<a [\s\S]*?<\/a>/g)].map(([a]) => visible(a).trim()),
    ['Naive', 'Intermediate', 'Advanced', 'See the results'],
  );
  assert.doesNotMatch(
    copy,
    /can only be run locally|STUDENT-NOTES|STEP BY STEP|Explore the (ladder|pipelines)/i,
  );
});

test('no page has a section number, small label or divider line', () => {
  const labels =
    /THE LADDER|FROM NOTES TO EVIDENCE|CHOOSE A PIPELINE|KNOWN LIMITS|BUILT FROM INSPECTABLE PARTS|THREE APPROACHES, STEP BY STEP|YOUR NOTES, YOUR QUESTIONS|THE COMPARISON|THE SAVED (MEASUREMENTS|EVIDENCE)|TRADE-OFFS YOU CAN INSPECT|LEGAL \/|PRIVACY NOTICE|COOKIES AND STORAGE|PAGE NOT FOUND/;
  for (const file of htmlFiles) {
    assert.doesNotMatch(
      read(file),
      /section-(line|marker|number)|<p class="eyebrow">(?![^<]*\/ STAGE)/,
      file,
    );
    assert.doesNotMatch(visible(read(file)), labels, file);
  }
  for (const file of files.filter((name) => /\.(css|m?js)$/.test(name)))
    assert.doesNotMatch(read(file), /section-(line|marker|number)/, file);
  // The real demo is not rendered while it is locked, so check its source.
  assert.doesNotMatch(
    readFileSync(
      new URL('../src/components/TryDemo.tsx', import.meta.url),
      'utf8',
    ),
    /0\d \/ [A-Z]/,
  );
});

test('every section has a heading or an accessible name', () => {
  for (const file of htmlFiles)
    for (const [section, attributes] of read(file).matchAll(
      /<section([^>]*)>[\s\S]*?<\/section>/g,
    ))
      assert.ok(
        /aria-label(ledby)?="/.test(attributes) || /<h[12]\b/.test(section),
        `${file}: unnamed <section${attributes}>`,
      );
});

test('significance and speed notes appear on Compare and not on the homepage', () => {
  const home = visible(read('index.html'));
  assert.doesNotMatch(
    home,
    /statistically|significan|answerable questions|times as long|retrieval time|Time\/query|\d m?s\b/i,
  );
  const compare = visible(read('compare/index.html'));
  const note =
    'Measured on 184 answerable questions. Advanced’s gains over Naive in MRR@5 and Recall@5 are statistically distinguishable; the Hit@5 differences are not, and Hit@1 was not tested. Advanced can also return longer passages than the other two levels, which can help its scores.';
  assert.ok(compare.includes(note));
  assert.ok(visible(read('results/index.html')).includes(note));
  assert.match(
    compare,
    /Right page found has no published significance test either, and Advanced’s longer passages can help that score too\./,
  );
  const ratio = Number((seconds('L3') / seconds('L1')).toPrecision(2));
  assert.equal(ratio, 120);
  assert.ok(compare.includes(`takes about ${ratio} times as long as Naive`));
  assert.ok(
    compare.includes(
      'Mean local retrieval time from the saved evaluation run. Not a benchmark; answer generation is not included.',
    ),
  );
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
    assert.equal(verdict(pair, 'location_hit@5'), undefined);
  }
  assert.match(results.levels.L3.configuration, /parents up to 1500/);
  assert.match(results.levels.L1.configuration, /up to 400/);
  assert.match(results.levels.L2.configuration, /up to 400/);
});

test('Compare table keeps every metric and the retrieval time per query', () => {
  const compare = read('compare/index.html');
  const row = (label) => {
    const match = compare.match(
      new RegExp(`<tr>\\s*<th scope="row">${label}</th>[\\s\\S]*?</tr>`),
    );
    assert.ok(match, `Compare has no "${label}" row`);
    return [...match[0].matchAll(/<td[^>]*>([^<]+)<\/td>/g)].map((c) => c[1]);
  };
  const percents = (name) => ids.map((id) => `${percent(metric(id, name))}%`);
  assert.deepEqual(
    row('Right page found \\(top 5\\)'),
    percents('location_hit@5'),
  );
  assert.deepEqual(row('hit@1'), percents('hit@1'));
  assert.deepEqual(row('recall@5'), percents('recall@5'));
  assert.deepEqual(
    row('mrr@5'),
    ids.map((id) => metric(id, 'mrr@5').toFixed(4)),
  );
  assert.deepEqual(
    row('Retrieval time per query'),
    ids.map((id) => `about ${duration(seconds(id))}`),
  );
  assert.doesNotMatch(visible(compare), /location_hit/);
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

test('metrics are explained in visible text on Compare', () => {
  const compare = read('compare/index.html');
  const terms = [...compare.matchAll(/<dt[^>]*>([^<]+)<\/dt>/g)].map(
    (term) => term[1],
  );
  assert.deepEqual(terms, [
    'Right page found',
    'Hit@1',
    'Hit@5',
    'MRR@5',
    'Recall@5',
  ]);
  assert.ok(
    visible(compare).includes(
      'How often the top 5 results included the page, or every page, needed to answer. Measured on 184 answerable questions.',
    ),
  );
  assert.ok(
    visible(compare).includes(
      'How often the first result contained all the evidence needed to answer.',
    ),
  );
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

test('Pipeline is server-rendered with nothing open by default', () => {
  const page = read('pipeline/index.html');
  const cards = [
    ...page.matchAll(
      /<button[^>]*data-level-open="(\w+)"[^>]*>[\s\S]*?<\/button>/g,
    ),
  ];
  assert.deepEqual(
    cards.map(([, slug]) => slug),
    ['naive', 'intermediate', 'advanced'],
  );
  for (const [html, slug] of cards) {
    assert.match(html, /aria-expanded="false"/, slug);
    assert.ok(html.includes(`aria-controls="${slug}-panel"`), slug);
    assert.ok(page.includes(`id="${slug}-panel"`), slug);
    assert.doesNotMatch(html, /aria-pressed|selection-check/, slug);
    const stages = page.match(new RegExp(`id="${slug}-stage-`, 'g')).length;
    assert.ok(visible(html).includes(`${stages} stages`), slug);
    assert.match(visible(html), /Open pipeline/, slug);
  }
  assert.match(visible(cards[2][0]), /Local only/);
  const panels = [
    ...page.matchAll(/<\w+[^>]*data-explorer-panel="\w+"[^>]*>/g),
  ].map(([tag]) => /\shidden/.test(tag));
  assert.ok(panels.length >= 3);
  assert.ok(panels.every(Boolean), 'a pipeline is open by default');
  // Without JavaScript the page still leads to every walkthrough.
  const notice = page.match(/<noscript>[\s\S]*?<\/noscript>/g).join('');
  for (const slug of ['naive', 'intermediate', 'advanced'])
    assert.ok(notice.includes(`/rag-ladder/${slug}/?view=how-it-works`), slug);
});

test('nothing shipped talks to the GitHub API or counts stars', () => {
  const shipped = files.filter((file) =>
    /(\.(html|m?js)|_headers)$/.test(file),
  );
  assert.ok(shipped.includes('_headers'));
  assert.ok(shipped.some((file) => file.endsWith('.js')));
  for (const file of shipped) {
    assert.doesNotMatch(read(file), /api\.github\.com/, file);
    assert.doesNotMatch(read(file), /stargazers|data-stars/, file);
  }
  assert.match(read('_headers'), /connect-src 'self';/);
});

test('header links to the repository and the hero no longer repeats it', () => {
  const repo = 'href="https://github.com/Shahid-Malek/rag-ladder"';
  const home = read('index.html');
  const header = home.match(/<header[\s\S]*?<\/header>/)[0];
  const link = header.match(new RegExp(`<a[^>]*${repo}[\\s\\S]*?</a>`))?.[0];
  assert.ok(link, 'header has no repository link');
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.match(link, /aria-label="View on GitHub[^"]*opens in a new tab[^"]*"/);
  assert.match(visible(link), /View on GitHub/);
  assert.ok(!home.match(/<main[\s\S]*<\/main>/)[0].includes(repo));
});

test('privacy and cookie pages describe today’s storage and the retired item', () => {
  for (const file of ['privacy/index.html', 'cookies/index.html']) {
    const copy = visible(read(file));
    assert.match(copy, /sets no cookies/, file);
    assert.match(copy, /stores nothing in your browser/, file);
    assert.match(copy, /rag-ladder:github-stars:v1/, file);
    assert.match(copy, /no longer used/, file);
    assert.match(copy, /No tracking/, file);
    assert.match(copy, /Last updated: 22 December 2026/, file);
    assert.doesNotMatch(read(file), /star count|Star button/i, file);
  }
  // The claim holds only while no shipped script touches storage.
  for (const file of files.filter((name) => /\.(html|m?js)$/.test(name)))
    assert.doesNotMatch(
      read(file),
      /(local|session)Storage\s*(\.\w|\[)|document\.cookie/,
      file,
    );
});

test('"Local only" badges appear only where a level is chosen or explained', () => {
  const badges = (html) => (html.match(/class="local-tag"/g) || []).length;
  const main = (file) => read(file).match(/<main[\s\S]*<\/main>/)[0];
  const home = read('index.html');
  assert.equal(badges(home.match(/<header[\s\S]*?<\/header>/)[0]), 2);
  assert.equal(badges(home.match(/<footer[\s\S]*<\/footer>/)[0]), 0);
  // One full-size Advanced card on the homepage and on Compare.
  assert.equal(badges(main('index.html')), 1);
  assert.equal(badges(cards(home)[5]), 1);
  assert.equal(badges(main('compare/index.html')), 1);
  assert.equal(badges(cards(read('compare/index.html'))[2]), 1);
  assert.equal(badges(main('results/index.html')), 1);
  assert.equal(badges(main('pipeline/index.html')), 1);
  assert.ok(badges(main('advanced/index.html')) >= 1);
});
