#!/usr/bin/env node
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { analyze } from '../src/analyze.js';
import { fix } from '../src/fix.js';

const HELP = `typetwice: type it once in English, once through an input method

  typetwice scan <path...> [--json]        find Enter handlers that act while text is still being composed
  typetwice fix <path...> [--write]        add the missing guard (prints the changes unless --write)
  typetwice check <url> [options]          prove it in a real browser
      --selector <css>   test only matching fields       --click <text>   click a button first (repeatable)
      --with-shim        load the guard snippet first    --channel <name> browser channel, for example chrome
  typetwice shim                           print the snippet that protects a whole page

Exit code 1: at least one unsafe or broken field. Exit code 2: nothing could be tested.`;
const SKIP = new Set(['node_modules', 'dist', 'build', '.git', '.next', 'coverage', 'vendor']);
const files = (p) => statSync(p).isDirectory()
  ? readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isSymbolicLink() || (e.isDirectory() && SKIP.has(e.name)) ? [] : files(join(p, e.name))))
  : /\.(tsx|jsx|js|mjs|ts)$/.test(p) && !/\.d\.ts$/.test(p) ? [p] : [];

const [command, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(name); return i < 0 ? false : (rest.splice(i, 1), true); };
const value = (name) => { const i = rest.indexOf(name); return i < 0 ? undefined : rest.splice(i, 2)[1]; };

if (command === 'scan' || command === 'fix') {
  const json = flag('--json'), write = flag('--write');
  if (!rest.length) { console.error('Give at least one file or folder.'); process.exit(2); }
  const out = [], total = { unsafe: 0, guarded: 0, 'safe-by-event': 0, unknown: 0 };
  let fixed = 0;
  for (const path of rest.flatMap(files)) {
    const text = readFileSync(path, 'utf8');
    if (!/onKey(Down|Up|Press)/.test(text)) continue;
    const { handlers } = analyze(path, text);
    for (const h of handlers) if (h.verdict in total) { total[h.verdict]++; out.push({ path: relative('.', path), line: h.line, tag: h.tag, event: h.event, verdict: h.verdict }); }
    if (command === 'fix') {
      const r = fix(path, text);
      fixed += r.fixed;
      if (r.changed && write) writeFileSync(path, r.code);
      else if (r.changed) {
        const a = text.split('\n'), b = r.code.split('\n');
        console.log(`\n${relative('.', path)}`);
        for (let i = 0, j = 0; j < b.length; i++, j++) {
          if (a[i] === b[j]) continue;
          if (a[i] === b[j + 1]) { console.log(`  + ${j + 1}: ${b[j].trim()}`); i--; continue; }
          console.log(`  - ${i + 1}: ${a[i]?.trim()}\n  + ${j + 1}: ${b[j].trim()}`);
        }
      }
      for (const m of r.manual) console.log(`  by hand: ${relative('.', path)}:${m.line} ${m.reason}`);
    }
  }
  if (json) console.log(JSON.stringify({ total, handlers: out }, null, 2));
  else if (command === 'scan') {
    for (const h of out) if (h.verdict === 'unsafe') console.log(`${h.path}:${h.line}  <${h.tag}> ${h.event} acts on Enter while text is still being composed`);
    console.log(`\n${total.unsafe} unsafe, ${total.guarded} guarded, ${total['safe-by-event']} on keypress, ${total.unknown} could not be read`);
  } else console.log(`\n${fixed} handler(s) ${write ? 'fixed' : 'would be fixed. Add --write to save.'}`);
  process.exitCode = command === 'scan' && total.unsafe ? 1 : 0;
} else if (command === 'check') {
  const selector = value('--selector'), channel = value('--channel'), shim = flag('--with-shim'), clicks = [];
  for (let c; (c = value('--click'));) clicks.push(c);
  const url = rest[0];
  if (!url) { console.error('Give a URL, for example http://localhost:5173'); process.exit(2); }
  const { chromium } = await import('playwright-core').catch(() => { console.error('This command needs a browser driver: npm install playwright-core'); process.exit(2); });
  const { check } = await import('../src/check.js');
  const browser = await chromium.launch({ headless: true, channel });
  const prepare = clicks.length ? async (page) => { for (const c of clicks) { await page.getByText(c, { exact: false }).first().click(); await page.waitForTimeout(300); } } : undefined;
  const report = await check(browser, url, { selector, prepare, shim });
  await browser.close();
  if (!report.length) console.log('No visible text field was found. Use --click to open one.');
  for (const f of report) {
    console.log(`${f.verdict.toUpperCase().padEnd(9)} <${f.tag}> ${f.label}`);
    for (const p of f.problems || []) console.log(`            ${p}`);
    for (const w of f.warnings || []) console.log(`            note: ${w}`);
    if (f.reason) console.log(`            ${f.reason}`);
  }
  process.exitCode = report.some((f) => f.verdict === 'broken') ? 1 : report.some((f) => f.verdict === 'ok') ? 0 : 2;
} else if (command === 'shim') {
  console.log(readFileSync(new URL('../shim/enter-guard.js', import.meta.url), 'utf8'));
} else { console.log(HELP); process.exitCode = command && command !== '--help' && command !== 'help' ? 2 : 0; }
