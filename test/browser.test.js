// Runs only where a browser driver is installed. Uses the CHROME environment variable when it is set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { check } from '../src/index.js';

const chat = (script, form = false) => `<!doctype html><meta charset="utf-8"><title>chat</title><body>
${form ? '<form id="f">' : ''}<input id="box" aria-label="message">${form ? '</form>' : ''}<ul id="list"></ul><script>
const box = document.getElementById('box'), list = document.getElementById('list');
const send = () => { if (!box.value) return; const li = document.createElement('li'); li.textContent = box.value; list.append(li); box.value = ''; };
${script}</script>`;
const pages = {
  '/keydown': chat(`box.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });`),
  '/keyup': chat(`box.addEventListener('keyup', (e) => { if (e.key === 'Enter') send(); });`),
  '/half': chat(`box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) send(); });`),
  '/guarded': chat(`box.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') send(); });`),
  '/keypress': chat(`box.addEventListener('keypress', (e) => { if (e.key === 'Enter') send(); });`),
  '/form': chat(`document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); send(); });`, true),
  '/nothing': chat(''),
};
const driver = await import('playwright-core').catch(() => null);

test('the twin typing test tells broken pages from working ones', { skip: !driver && 'playwright-core is not installed', timeout: 240000 }, async (t) => {
  const server = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(pages[new URL(q.url, 'http://x').pathname] ?? ''); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await driver.chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
  const verdict = async (path, options) => (await check(browser, base + path, { load: 200, settle: 250, ...options }))[0];
  try {
    await t.test('an unguarded keydown handler is broken for Korean and for Japanese', async () => {
      const r = await verdict('/keydown');
      assert.equal(r.verdict, 'broken');
      assert.equal(r.problems.length, 2);
    });
    await t.test('keyup is broken too', async () => assert.equal((await verdict('/keyup')).verdict, 'broken'));
    for (const p of ['/guarded', '/keypress', '/form']) await t.test(`${p} passes`, async () => { const r = await verdict(p); assert.equal(r.verdict, 'ok'); assert.deepEqual(r.warnings, []); });
    await t.test('a guard without 229 passes with a note about Safari', async () => { const r = await verdict('/half'); assert.equal(r.verdict, 'ok'); assert.match(r.warnings[0], /229/); });
    await t.test('a field where Enter does nothing is reported as such', async () => assert.equal((await verdict('/nothing')).verdict, 'no-action'));
    for (const p of ['/keydown', '/keyup']) await t.test(`the snippet repairs ${p}`, async () => assert.equal((await verdict(p, { shim: true })).verdict, 'ok'));
  } finally { await browser.close(); server.close(); }
});
