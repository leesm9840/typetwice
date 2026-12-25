// What both tests need: a compiled key presser, the input sources, and a way to bring a browser to the front.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';

export const here = new URL('.', import.meta.url).pathname;
export const sh = (cmd, ...a) => { const r = spawnSync(cmd, a, { encoding: 'utf8', timeout: 60000 }); return ((r.stdout ?? '') + (r.stderr ?? '')).trim(); };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const setup = (out, name) => {
  mkdirSync(out, { recursive: true }); writeFileSync(`${out}/${name}.txt`, '');
  execFileSync('swiftc', ['-O', here + 'keys.swift', '-o', out + '/keys'], { stdio: 'inherit' });
  return {
    say: (...a) => { const s = a.join(' '); console.log(s); appendFileSync(`${out}/${name}.txt`, s + '\n'); },
    keys: (...a) => sh(out + '/keys', ...a.map(String)),
  };
};
export const LANG = {
  en: { source: 'com.apple.keylayout.ABC', text: [4, 14, 37, 37, 31] },                                         // hello
  ko: { source: 'com.apple.inputmethod.Korean.2SetKorean', text: [5, 4, 40, 15, 2, 37, 1, 5, 31, 49, 13, 45, 17, 35, 2, 16] }, // 확인해 주세요
  ja: { source: 'com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese', text: [40, 0, 34, 5, 34, 49] },            // kaigi, space: 会議
  zh: { source: 'com.apple.inputmethod.SCIM.ITABC', text: [45, 34, 4, 0, 31] },                                  // nihao
};
const PARENTS = ['com.apple.inputmethod.Korean', 'com.apple.inputmethod.Kotoeri.RomajiTyping', 'com.apple.inputmethod.Kotoeri', 'com.apple.inputmethod.SCIM'];
export const enable = (keys) => keys('enable', ...PARENTS, ...Object.values(LANG).map((l) => l.source));
export const activate = (app) => sh('osascript', '-e', `tell application "System Events" to set frontmost of (first process whose name is "${app === 'Firefox' ? 'firefox' : app}") to true`);
