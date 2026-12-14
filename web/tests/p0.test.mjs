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
