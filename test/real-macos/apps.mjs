// Types through Apple's input methods into the TodoMVC apps in Google Chrome and compares with what the replayed events predicted.
// usage: node apps.mjs <todomvc/examples> <out>
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { LANG, activate, enable, here, setup, sh, sleep } from './lib.mjs';

const root = process.argv[2], out = process.argv[3] ?? 'out', { say, keys } = setup(out, 'apps');
const predicted = JSON.parse(readFileSync(here + 'predicted.json', 'utf8'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const base = (n) => ['dist', 'build', 'public', '.'].map((c) => join(root, n, c)).find((d) => existsSync(join(d, 'index.html')));
createServer((q, r) => {
  const n = q.headers.host.split('.')[0].replace(/--/g, '_'), dir = predicted[n] && base(n); let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  // *.localhost is a secure context, which some of the apps need.
  const f = dir && join(dir, p); if (!f || !existsSync(f) || !statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', MIME[extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(f));
}).listen(8125, '127.0.0.1');

say(sh('sw_vers', '-productVersion'), sh('uname', '-m')); enable(keys); await sleep(1500);
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-gpu', '--use-mock-keychain'] });
say('Chrome', browser.version());
const read = (page) => page.evaluate(() => ({ items: [...document.querySelectorAll('.todo-list li, #todo-list li, div#todo-list label')].map((e) => (e.querySelector('label') ?? e).textContent.trim()), left: (document.querySelector('.new-todo, #new-todo, input[placeholder*="needs to be done"]') ?? {}).value ?? null, log: window.__log }));
const results = [];
for (const lang of ['ko', 'ja']) for (const n of Object.keys(predicted)) {
  let R = null;
  for (let attempt = 0; attempt < 3 && !R?.typed; attempt++) {
    const context = await browser.newContext({ viewport: null }); const page = await context.newPage();
    try {
      await context.route((u) => !u.hostname.endsWith('.localhost'), (r) => r.abort());
      await page.addInitScript(() => { window.__log = []; for (const t of ['keydown', 'keypress', 'keyup', 'compositionstart', 'compositionend']) addEventListener(t, (e) => window.__log.push([t, e.key ?? '', e.keyCode ?? '', e.isComposing ?? '', e.data ?? '']), true); });
      await page.goto(`http://${n.replace(/_/g, '--')}.localhost:8125/`); await sleep(900);
      const field = page.locator('.new-todo, #new-todo, input[placeholder*="needs to be done"]').first();
      activate('Finder'); await sleep(250); keys('select', LANG[lang].source); activate('Google Chrome'); await page.bringToFront(); await sleep(350);
      await field.click(); await sleep(300);
      keys('press', 70, ...LANG[lang].text); await sleep(lang === 'ja' ? 700 : 350);
      const before = await read(page); keys('press', 60, 36); await sleep(1000); const after = await read(page);
      const typed = before.log.some((e) => e[0] === 'compositionstart') && (lang === 'ja' || before.left === '확인해 주세요');
      const enter = after.log.slice(before.log.length); const confirming = enter.some((e) => e[0] === 'keydown' && e[2] === 229);
      const fails = lang === 'ko' ? !(after.items.length === 1 && after.items[0] === '확인해 주세요' && !after.left) : after.items.length > 0;
      R = { app: n, lang, attempt, typed: typed && confirming, fails, predicted: predicted[n][lang === 'ko' ? 1 : 0] === 1, before: before.left, items: after.items, left: after.left, enter };
    } catch (e) { R = { app: n, lang, attempt, typed: false, error: String(e.message).slice(0, 160) }; }
    await context.close();
  }
  results.push(R);
  say(`${lang} ${n} ${!R.typed ? 'NOT TYPED ' + (R.error ?? R.before) : (R.fails === R.predicted ? 'as predicted' : 'DIFFERENT') + (R.fails ? ' fails' : ' fine')} items=${JSON.stringify(R.items)} left="${R.left}"`);
}
for (const lang of ['ko', 'ja']) { const q = results.filter((r) => r.lang === lang && r.typed); say(`TOTAL ${lang}: typed ${q.length}, fail ${q.filter((r) => r.fails).length}, as predicted ${q.filter((r) => r.fails === r.predicted).length}`); }
writeFileSync(out + '/apps.json', JSON.stringify(results, null, 1));
await browser.close(); process.exit(0);
