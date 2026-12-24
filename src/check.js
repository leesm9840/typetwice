// Types into a running page twice, once in English and once through an input method, and compares what happened.
import { readFileSync } from 'node:fs';
import * as T from './traces.js';

const PROBE = readFileSync(new URL('./probe.browser.js', import.meta.url), 'utf8');
const SHIM = readFileSync(new URL('../shim/enter-guard.js', import.meta.url), 'utf8');
const WORDS = { english: 'zqorvex', korean: '가온뷁', japanese: ['かおん', '家音鱻'] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TRIALS = {
  english: { word: WORDS.english, type: (c) => T.typeLatin(c, WORDS.english), press: T.enter.plain },
  koreanIdle: { word: WORDS.korean, type: (c) => T.typeKorean(c, WORDS.korean, true), press: null },
  koreanDone: { word: WORDS.korean, type: (c) => T.typeKorean(c, WORDS.korean, true), press: T.enter.plain },
  korean: { word: WORDS.korean, type: (c) => T.typeKorean(c, WORDS.korean, false), press: (c) => T.enter.korean(c, '뷁') },
  japaneseIdle: { word: WORDS.japanese[1], type: (c) => T.typeConverted(c, ...WORDS.japanese, true), press: null },
  japanese: { word: WORDS.japanese[1], type: (c) => T.typeConverted(c, ...WORDS.japanese, false), press: (c) => T.enter.converted(c, WORDS.japanese[1]) },
  safari: { word: WORDS.japanese[1], type: (c) => T.typeConverted(c, ...WORDS.japanese, false), press: (c) => T.enter.safari(c, WORDS.japanese[1]) },
};

const kinds = (x, idle) => {
  const k = [];
  if (x.sets > idle.sets) k.push('cleared');
  if (!x.present && idle.present) k.push('gone');
  if (x.echo > idle.echo) k.push('echo');
  if (x.calls > idle.calls || x.url !== idle.url) k.push('call');
  return k;
};

/**
 * @param {import('playwright-core').Browser} browser
 * @param {string} url
 * @param {{ selector?: string, prepare?: (page) => Promise<void>, shim?: boolean, settle?: number, load?: number, context?: object }} [options]
 */
export async function check(browser, url, options = {}) {
  const { selector, prepare, shim = false, settle = 700, load = 700 } = options;
  const open = async () => {
    const context = await browser.newContext(options.context);
    const page = await context.newPage();
    if (shim) await page.addInitScript(SHIM);
    await page.addInitScript(PROBE);
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await sleep(load);
    if (prepare) await prepare(page);
    return { context, page };
  };
  const first = await open();
  const fields = await first.page.evaluate((s) => window.__typetwice.fields(s), selector ?? null);
  await first.context.close();
  const report = [];
  for (const f of fields) {
    const run = {};
    for (const [name, t] of Object.entries(TRIALS)) {
      const { context, page } = await open();
      try {
        const cdp = await context.newCDPSession(page);
        if (!(await page.evaluate(([s, i]) => window.__typetwice.pick(s, i), [selector ?? null, f.index]))) { run[name] = null; continue; }
        await t.type(cdp);
        await sleep(150);
        await page.evaluate((w) => window.__typetwice.mark(w), t.word);
        if (t.press) await t.press(cdp);
        await sleep(settle);
        run[name] = await page.evaluate(([w, tail]) => window.__typetwice.look(w, tail), [t.word, name.startsWith('korean') ? '뷁' : null]);
      } finally { await context.close(); }
    }
    report.push({ ...f, ...judge(run), run });
  }
  return report;
}

export function judge(r) {
  if (!r.koreanIdle || !r.koreanDone || !r.korean || !r.japaneseIdle || !r.japanese) return { verdict: 'skipped', reason: 'the field could not be focused' };
  if (r.koreanIdle.typed === false) return { verdict: 'skipped', reason: 'the field did not accept the text' };
  const normal = kinds(r.koreanDone, r.koreanIdle);
  if (!normal.length) return { verdict: 'no-action', reason: 'Enter does nothing visible here' };
  const problems = [];
  if (kinds(r.japanese, r.japaneseIdle).some((k) => normal.includes(k))) problems.push('acts on the Enter that only confirms a conversion (Japanese, Chinese)');
  const k = r.korean, d = r.koreanDone, tidy = (v) => (v == null ? v : v.replace(/[\r\n]/g, '').trim());
  if (k.tail > d.tail) problems.push('sends the last Korean syllable again on its own');
  else if (k.echo > d.echo) problems.push('runs twice for one Korean Enter');
  if (tidy(k.value) !== tidy(d.value)) problems.push('leaves the last Korean syllable in the field');
  if (k.calls > d.calls) problems.push('makes extra calls for one Korean Enter');
  const warnings = [];
  if (!problems.length && r.safari && kinds(r.safari, r.japaneseIdle).some((k) => normal.includes(k))) warnings.push('Safari can report the key after the composition has ended: check keyCode 229 as well as isComposing');
  return { verdict: problems.length ? 'broken' : 'ok', problems, warnings };
}
