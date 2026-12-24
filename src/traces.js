// What a page receives when Enter is pressed while the last piece of text is still being composed.
// The order for Chromium on macOS follows RenderWidgetHostViewCocoa keyEvent: in the Chromium source.
const key = (cdp, p) => cdp.send('Input.dispatchKeyEvent', p);
const ENTER = { key: 'Enter', code: 'Enter', nativeVirtualKeyCode: 36 };
const composing = (cdp, k = 'Enter', code = 'Enter') => key(cdp, { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: 229 });
const down = (cdp) => key(cdp, { type: 'keyDown', ...ENTER, windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
const up = (cdp) => key(cdp, { type: 'keyUp', ...ENTER, windowsVirtualKeyCode: 13 });
const setComposition = (cdp, text) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
const commit = (cdp, text) => cdp.send('Input.insertText', { text });

const LEAD = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', VOWEL = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const TAIL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** The states a syllable goes through while it is typed: 한 → ㅎ, 하, 한. */
export function syllableSteps(s) {
  const c = s.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return [[s, s]];
  const a = Math.floor(c / 588), b = Math.floor((c % 588) / 28), d = c % 28;
  const out = [[LEAD[a], LEAD[a]], [String.fromCharCode(0xac00 + a * 588 + b * 28), VOWEL[b]]];
  if (d) out.push([s, TAIL[d]]);
  return out;
}
export async function typeLatin(cdp, text) {
  for (const ch of text) {
    const p = { key: ch, code: /[a-z]/i.test(ch) ? 'Key' + ch.toUpperCase() : '', windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) };
    await key(cdp, { type: 'keyDown', ...p, text: ch, unmodifiedText: ch });
    await key(cdp, { type: 'keyUp', ...p });
  }
}
/** Types a Korean word. The last syllable stays in composition unless `finish` is true. */
export async function typeKorean(cdp, word, finish) {
  const w = [...word];
  for (let i = 0; i < w.length; i++) {
    for (const [state, jamo] of syllableSteps(w[i])) {
      await composing(cdp, jamo, '');
      await setComposition(cdp, state);
      await key(cdp, { type: 'keyUp', key: jamo, code: '', windowsVirtualKeyCode: 0 });
    }
    if (i < w.length - 1 || finish) await commit(cdp, w[i]);
  }
}
/** Types a reading and converts it, as Japanese and Chinese input methods do. The result stays in composition. */
export async function typeConverted(cdp, reading, result, finish) {
  for (let i = 1; i <= reading.length; i++) {
    await composing(cdp, 'a', '');
    await setComposition(cdp, reading.slice(0, i));
    await key(cdp, { type: 'keyUp', key: 'a', code: '', windowsVirtualKeyCode: 0 });
  }
  await composing(cdp, ' ', 'Space');
  await setComposition(cdp, result);
  await key(cdp, { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  if (finish) await commit(cdp, result);
}
export const enter = {
  plain: async (cdp) => { await down(cdp); await up(cdp); },
  // Korean: the input method finishes the syllable and passes the key on, so a second, real keydown follows.
  korean: async (cdp, last) => { await composing(cdp); await commit(cdp, last); await up(cdp); await down(cdp); await up(cdp); },
  // Japanese, Chinese: the input method uses the key up. No real keydown follows.
  converted: async (cdp, last) => { await composing(cdp); await commit(cdp, last); await up(cdp); },
  // Safari versions that end the composition before reporting the key.
  safari: async (cdp, last) => { await commit(cdp, last); await composing(cdp); await up(cdp); },
};
