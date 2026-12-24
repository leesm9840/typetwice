// Types through Apple's own input methods into real browsers on a real Mac and records what the page receives.
// Meant for a disposable machine (GitHub's macOS runners): it switches the input source and presses keys system-wide.
import { createServer } from 'node:http';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { page } from './page.mjs';

const here = new URL('.', import.meta.url).pathname, out = process.argv[2] ?? 'out';
mkdirSync(out, { recursive: true });
const sh = (cmd, ...a) => { const r = spawnSync(cmd, a, { encoding: 'utf8', timeout: 60000 }); return ((r.stdout ?? '') + (r.stderr ?? '')).trim(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shim = readFileSync(here + '../../shim/enter-guard.js', 'utf8');
writeFileSync(out + '/summary.txt', ''); const say = (...a) => { const s = a.join(' '); console.log(s); appendFileSync(out + '/summary.txt', s + '\n'); };

execFileSync('swiftc', ['-O', here + 'keys.swift', '-o', out + '/keys'], { stdio: 'inherit' });
const keys = (...a) => sh(out + '/keys', ...a.map(String));

const LANG = {
  en: { source: 'com.apple.keylayout.ABC', text: [4, 14, 37, 37, 31] },                                         // hello
  ko: { source: 'com.apple.inputmethod.Korean.2SetKorean', text: [5, 4, 40, 15, 2, 37, 1, 5, 31, 49, 13, 45, 17, 35, 2, 16] }, // 확인해 주세요
  ja: { source: 'com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese', text: [40, 0, 34, 5, 34, 49] },            // kaigi, space: 会議
  zh: { source: 'com.apple.inputmethod.SCIM.ITABC', text: [45, 34, 4, 0, 31] },                                  // nihao
};
const PARENTS = ['com.apple.inputmethod.Korean', 'com.apple.inputmethod.Kotoeri.RomajiTyping', 'com.apple.inputmethod.Kotoeri', 'com.apple.inputmethod.SCIM'];
const IMPL = ['none', 'keydown', 'composing', 'both', 'snippet', 'keypress', 'form'];
const BROWSERS = (process.env.BROWSERS || 'Google Chrome,Safari,Firefox').split(',');

const state = {}; let next = null;
const server = createServer((q, r) => {
  if (q.method === 'POST') { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { const s = JSON.parse(b); state[s.run] = s; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ next })); }); return; }
  const m = /^\/p\/([a-z]+)\/([\w-]+)$/.exec(q.url); r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(m ? page(m[1], m[2], shim) : '');
});
await new Promise((r) => server.listen(8123, '127.0.0.1', r));

say(sh('sw_vers', '-productVersion'), sh('uname', '-m'));
say(keys('enable', ...PARENTS, ...Object.values(LANG).map((l) => l.source)));
await sleep(1500); say(keys('status'));

const activate = (app) => sh('osascript', '-e', `tell application "System Events" to set frontmost of (first process whose name is "${app === 'Firefox' ? 'firefox' : app}") to true`);
const open = (app, url) => {
  if (app === 'Firefox') { mkdirSync('/tmp/ff', { recursive: true }); writeFileSync('/tmp/ff/user.js', ['browser.preonboarding.enabled=false', 'termsofuse.bypassNotification=true', 'datareporting.policy.dataSubmissionPolicyBypassNotification=true', 'browser.aboutwelcome.enabled=false', 'browser.shell.checkDefaultBrowser=false', 'browser.startup.homepage_override.mstone="ignore"'].map((l) => { const [k, v] = l.split('='); return `user_pref("${k}", ${v});`; }).join('\n')); }
  if (!url) return activate(app);
  if (app === 'Safari') return sh('open', '-a', app, url);
  // Started directly: `open` would ask whether the freshly downloaded browser may run.
  const args = app === 'Firefox' ? ['-no-remote', '-profile', '/tmp/ff', url]
    : ['--remote-debugging-port=9222', '--user-data-dir=/tmp/cr-' + app.replace(/\W/g, ''), '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--disable-search-engine-choice-screen', url];
  spawn(`/Applications/${app}.app/Contents/MacOS/${app === 'Firefox' ? 'firefox' : app}`, args, { detached: true, stdio: 'ignore' }).unref();
  return 'started';
};
const until = async (test, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (test()) return true; await sleep(80); } return false; };
const front = () => sh('sh', '-c', 'lsappinfo info -only name $(lsappinfo front)'); let shots = 0; const shot = () => sh('screencapture', '-x', `${out}/shot${++shots}.png`);
const look = async () => {
  say(sh('sh', '-c', 'ps -Ao pid,etime,comm | grep -iE "chrome|firefox|safari|UIAgent|SecurityAgent" | grep -v Helper | head -12'));
  try { say(JSON.stringify((await (await fetch('http://127.0.0.1:9222/json/list')).json()).map((t) => [t.type, t.url, t.title])).slice(0, 600)); } catch (e) { say('no debugging port:', e.message); }
  if (process.env.PICTURES) { sh('sips', '-Z', '900', '-s', 'format', 'jpeg', '-s', 'formatOptions', '35', `${out}/shot${shots}.png`, '--out', `${out}/s.jpg`); try { console.log(`PICTURE${shots}:` + readFileSync(out + '/s.jpg').toString('base64')); } catch {} }
};
const brief = (e) => e[0].startsWith('key') ? `${e[0]}(${e[1]},${e[2]},${e[3]})` : `${e[0]}[${e[4]}]`;

const results = [];
browser: for (const app of BROWSERS) {
  const tag = app.replace('Google ', '').toLowerCase(); let opened = false;
  for (const [lang, L] of Object.entries(LANG)) {
    activate('Finder'); await sleep(500); const now = keys('select', L.source); say(`-- ${app} ${lang} input source: ${now}`);
    for (const impl of lang === 'en' ? ['none', 'keydown'] : ['none', ...IMPL.filter((i) => i !== 'none')]) for (let attempt = 0; attempt < 3; attempt++) {
      const run = `${tag}-${lang}-${impl}-${attempt}`, url = `/p/${impl}/${run}`; next = url;
      if (!opened) { say(app, open(app, 'http://127.0.0.1:8123' + url)); opened = true; await until(() => state[run], 60000); await sleep(1000); open(app); } else if (impl === 'none' || attempt) open(app);
      if (!(await until(() => state[run]?.focused, Object.keys(state).some((k) => k.startsWith(tag + '-')) ? 8000 : 60000))) { open(app); if (!(await until(() => state[run]?.focused, 6000))) { shot(); await look(); say(run, 'page not focused', JSON.stringify(state[run] ?? null)?.slice(0, 200), front()); if (!Object.keys(state).some((k) => k.startsWith(tag + '-'))) continue browser; continue; } }
      await sleep(impl === 'none' ? 1200 : 350);
      keys('press', 70, ...L.text); await sleep(lang === 'ja' ? 700 : 350);
      const before = structuredClone(state[run]); keys('press', 60, 36); await sleep(1100);
      const after = structuredClone(state[run]); const composed = before.log.some((e) => e[0] === 'compositionstart');
      const ok = lang === 'en' ? before.value === 'hello' : lang === 'ko' ? before.value === '확인해 주세요' : composed;
      results.push({ os: sh('sw_vers', '-productVersion'), app, ua: after.ua, lang, impl, attempt, ok, composed, before: before.value, sent: after.sent, value: after.value, enter: after.log.slice(before.log.length), typing: impl === 'none' ? before.log : undefined });
      say(`${run} ${ok ? '' : 'NOT TYPED '}${composed ? '' : 'no composition events '}before="${before.value}" sent=${JSON.stringify(after.sent)} left="${after.value}" | ${after.log.slice(before.log.length).filter((e) => !/input$|start$|update$/.test(e[0])).map(brief).join(' ')}`);
      if (ok) break;
    }
  }
  sh('pkill', '-x', app === 'Firefox' ? 'firefox' : app); await sleep(1500);
}
writeFileSync(out + '/result.json', JSON.stringify(results, null, 1));
server.close(); server.closeAllConnections?.(); process.exit(0);
