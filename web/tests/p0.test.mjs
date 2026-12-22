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
const htmlFiles = readdirSync(dist, { recursive: true }).filter((f) =>
  f.endsWith('.html'),
);
const html = (file) => readFileSync(join(dist, file), 'utf8');
// Visible copy only: drop inline scripts/styles so code identifiers don't count.
const text = (file) =>
  html(file).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');

test('built HTML has no placeholder or "private local path" copy', () => {
  for (const file of htmlFiles) {
    const page = text(file);
    for (const phrase of [
      /pending/i,
      /private local/i,
      /private setup/i,
      /owner contact/i,
      /private-local-workflows/,
    ])
      assert.doesNotMatch(page, phrase, `${file} contains ${phrase}`);
  }
});

test('Advanced page shows copyable run-locally commands and the README link', () => {
  const page = html('advanced/index.html');
  for (const command of [
    'git clone https://github.com/Shahid-Malek/rag-ladder.git &amp;&amp; cd rag-ladder',
    'python3.12 -m venv .venv &amp;&amp; source .venv/bin/activate',
    'pip install -r requirements.txt',
    'cp .env.example .env',
    'python bake_models.py',
    'python app.py',
    '-F level=3',
    'http://127.0.0.1:8000/ingest',
    'http://127.0.0.1:8000/ask',
  ])
    assert.ok(page.includes(command), `missing command: ${command}`);
  assert.match(page, /bge-m3/);
  assert.match(page, /uses OpenRouter to caption figures/);
  assert.ok(
    page.includes(
      'href="https://github.com/Shahid-Malek/rag-ladder#-run-it-locally"',
    ),
  );
});

test('tech strip lists the stack in order, without Oracle, LlamaIndex or PostgreSQL', () => {
  const page = html('index.html');
  const strip = page.slice(page.indexOf('id="parts"'));
  const firstCopy = strip.slice(
    0,
    strip.indexOf('aria-hidden="true"><div class="tech-item"'),
  );
  const names = [
    ...firstCopy.matchAll(
      /class="tech-item"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g,
    ),
  ].map((m) => m[1]);
  assert.deepEqual(names, [
    'Python',
    'FastAPI',
    'FAISS',
    'pgvector',
    'BM25',
    'Qdrant',
    'Docling',
    'BGE reranker',
    'LangGraph',
    'Astro',
    'Cloudflare',
  ]);
  // The duplicate copy stays hidden from assistive technology.
  assert.match(strip, /<div class="marquee-copy" aria-hidden="true">/);
  for (const file of htmlFiles) assert.doesNotMatch(text(file), /Oracle/);
});

test('no page claims a hosted demo is live today', () => {
  for (const file of htmlFiles) {
    const page = text(file);
    assert.doesNotMatch(page, /Hosted session/i, file);
    // Every "hosted demo" mention must say it is planned.
    for (const [mention] of page.matchAll(/[^<.;"]*hosted demo[^<.;"]*/gi))
      assert.match(mention, /planned/i, `${file}: "${mention}"`);
    assert.doesNotMatch(page, /try a hosted|hosted speed/i, file);
  }
  const compare = text('compare/index.html');
  assert.match(
    compare,
    /<th scope="row">Availability<\/th><td>Hosted demo \(planned\) · runs locally today<\/td><td>Hosted demo \(planned\) · runs locally today<\/td><td>Runs locally<\/td>/,
  );
  assert.match(
    html('intermediate/index.html'),
    /<meta name="description" content="Markdown, OCR and hybrid retrieval. Conversation history is planned for the hosted demo.">/,
  );
});

const linkedin = 'https://www.linkedin.com/in/shahidmalekai';
const resume = '/rag-ladder/Shahid_Malek_AIML.pdf';
// Finds an <a> by its href and returns the opening tag plus visible text.
const anchor = (page, href) =>
  page.match(new RegExp(`<a[^>]*href="${href}"[^>]*>([\\s\\S]*?)</a>`))?.[0];

test('footer on every page has the author row with labelled links', () => {
  const pages = htmlFiles.filter(
    (f) => !html(f).includes('http-equiv="refresh"'),
  );
  assert.ok(pages.length >= 10);
  for (const file of pages) {
    const footer = text(file).match(/<footer[\s\S]*<\/footer>/)?.[0] ?? '';
    assert.match(footer, /Built by Shahid Malek/, file);
    for (const [href, name] of [
      [linkedin, 'LinkedIn'],
      ['https://github.com/Shahid-Malek', 'GitHub'],
    ]) {
      const link = anchor(footer, href);
      assert.ok(link, `${file}: missing ${name}`);
      assert.match(link, /target="_blank"/);
      assert.match(link, /rel="noopener noreferrer"/);
      assert.match(link, new RegExp(`aria-label="${name}[^"]+"`));
    }
    const email = anchor(footer, 'mailto:contact@shahidmalek.com');
    assert.ok(email, `${file}: missing Email`);
    assert.match(email, /aria-label="Email[^"]+"/);
    assert.doesNotMatch(email, /target=/);
  }
});

// The résumé PDF is held back for now: no page may link to a missing file.
test('pages link to the résumé only when the PDF is in dist', () => {
  const shipped = existsSync(join(dist, resume.replace('/rag-ladder/', '')));
  for (const file of htmlFiles) {
    const linked = html(file).includes(resume);
    assert.ok(!linked || shipped, `${file} links to a missing résumé`);
  }
});

test('header links "by Shahid Malek" to LinkedIn on desktop and in the mobile menu', () => {
  const header = text('index.html').match(/<header[\s\S]*<\/header>/)[0];
  const links = [
    ...header.matchAll(new RegExp(`<a[^>]*href="${linkedin}"[^>]*>`, 'g')),
  ].map(([tag]) => tag);
  assert.equal(links.length, 2);
  for (const tag of links) {
    assert.match(tag, /target="_blank"/);
    assert.match(tag, /rel="noopener noreferrer"/);
    assert.match(tag, /aria-label="by Shahid Malek[^"]+"/);
  }
  const menu = header.slice(header.indexOf('class="mobile-menu"'));
  assert.ok(menu.includes(`href="${linkedin}"`), 'mobile menu link missing');
});

test('wordmark reads "RAG Ladder" with a space', () => {
  const header = text('index.html').match(/<header[\s\S]*<\/header>/)[0];
  const footer = text('index.html').match(/<footer[\s\S]*<\/footer>/)[0];
  assert.match(header, /<span[^>]*>RAG Ladder<\/span>/);
  assert.match(footer, /class="footer-name"[^>]*>\s*RAG Ladder\s*</);
});
