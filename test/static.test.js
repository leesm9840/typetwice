import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, fix } from '../src/index.js';

const verdicts = (code) => analyze('a.tsx', code).handlers.map((h) => h.verdict);
const wrap = (attr) => `export const A = () => <input ${attr} />;`;

test('an inline keydown handler without a guard is unsafe', () => {
  assert.deepEqual(verdicts(wrap(`onKeyDown={(e) => e.key === 'Enter' && send()}`)), ['unsafe']);
});
test('common guards are recognised', () => {
  for (const g of ['!e.nativeEvent.isComposing', '!composingRef.current', 'e.keyCode !== 229', '!isComposing'])
    assert.deepEqual(verdicts(wrap(`onKeyDown={(e) => { if (e.key === 'Enter' && ${g}) send(); }}`)), ['guarded'], g);
});
test('keypress does not fire for a composing Enter, Ctrl+Enter is deliberate', () => {
  assert.deepEqual(verdicts(wrap(`onKeyPress={(e) => e.key === 'Enter' && send()}`)), ['safe-by-event']);
  assert.deepEqual(verdicts(wrap(`onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }}`)), ['no-enter']);
  assert.deepEqual(verdicts(wrap(`onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) send(); }}`)), ['unsafe']);
});
test('named, memoised, curried and delegated handlers are followed', () => {
  assert.deepEqual(verdicts(`const A = () => { const onKey = (e) => { if (e.key !== 'Enter') return; send(); }; return <textarea onKeyDown={onKey} />; };`), ['unsafe']);
  assert.deepEqual(verdicts(`const A = () => { const onKey = useCallback((e) => { switch (e.key) { case 'Enter': send(); } }, []); return <input onKeyDown={onKey} />; };`), ['unsafe']);
  assert.deepEqual(verdicts(`const onEnter = (fn) => (e) => { if (e.key === 'Enter') fn(); }; const A = () => <input onKeyDown={onEnter(send)} />;`), ['unsafe']);
  assert.deepEqual(verdicts(`function handle(e) { if (['Enter', ','].includes(e.key)) add(); } const A = () => <input onKeyDown={(e) => handle(e)} />;`), ['unsafe']);
});
test('buttons, number fields and unrelated keys are left alone', () => {
  assert.deepEqual(verdicts(`const A = () => <div role="button" onKeyDown={(e) => e.key === 'Enter' && go()} />;`), []);
  assert.deepEqual(verdicts(wrap(`type="number" onKeyDown={(e) => e.key === 'Enter' && go()}`)), []);
  assert.deepEqual(verdicts(wrap(`onKeyDown={(e) => e.key === 'Escape' && close()}`)), ['no-enter']);
});
test('a field inside a form with onSubmit is reported as a native form field', () => {
  const r = analyze('a.tsx', `const A = () => <form onSubmit={go}><input /></form>;`);
  assert.equal(r.handlers.length, 0);
  assert.equal(r.fields[0].form, true);
});

const roundTrip = (code) => { const r = fix('a.tsx', code); assert.deepEqual(analyze('a.tsx', r.code).handlers.map((h) => h.verdict), ['guarded'], r.code); return r.code; };
test('fix adds the guard and is stable when run again', () => {
  const cases = [
    wrap(`onKeyDown={(e) => e.key === 'Enter' && send()}`),
    wrap(`onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}`),
    wrap(`onKeyDown={(e) => { if (e.key !== 'Enter') return; send(); }}`),
    wrap(`onKeyDown={(e) => { if (e.key !== 'Enter' && e.key !== ' ') return; send(); }}`),
    wrap(`onKeyDown={(ev) => { switch (ev.key) { case 'Enter': send(); break; case 'Escape': close(); } }}`),
    wrap(`onKeyDown={(e) => { if (['Enter', ','].includes(e.key)) add(); }}`),
    `const A = () => { const onKey = (e) => { const k = e.key; if (k === 'Enter') send(); }; return <input onKeyDown={onKey} />; };`,
  ];
  for (const c of cases) { const once = roundTrip(c); assert.equal(fix('a.tsx', once).changed, false); }
});
test('fixed handlers behave: composing Enter is ignored, plain Enter still works', () => {
  const run = (body, ev) => { let n = 0; new Function('e', 'send', `(${body})(e)`)(ev, () => n++); return n; };
  const key = (o) => ({ key: 'Enter', keyCode: 13, shiftKey: false, nativeEvent: { isComposing: false }, preventDefault() {}, ...o });
  for (const body of [`(e) => e.key === 'Enter' && send()`, `(e) => { if (e.key !== 'Enter') return; send(); }`, `(e) => { if (e.key !== 'Enter' && e.key !== ' ') return; send(); }`,
    `(e) => { switch (e.key) { case 'Enter': send(); } }`, `(e) => { if (e.key === 'Enter' || e.key === ' ') send(); }`]) {
    const out = fix('a.tsx', wrap(`onKeyDown={${body}}`)).code, fixed = out.slice(out.indexOf('{(e)') + 1, out.lastIndexOf('} />'));
    assert.equal(run(fixed, key()), 1, body);
    assert.equal(run(fixed, key({ keyCode: 229, nativeEvent: { isComposing: true } })), 0, body);
    assert.equal(run(fixed, key({ keyCode: 229 })), 0, 'Safari order: ' + body);
    assert.equal(run(fixed, key({ key: 'a', keyCode: 65 })), 0, body);
  }
});
test('what cannot be fixed safely is reported, not guessed', () => {
  assert.match(fix('a.tsx', wrap(`onKeyUp={(e) => e.key === 'Enter' && send()}`)).manual[0].reason, /keydown/);
  assert.match(fix('a.tsx', wrap(`onKeyDown={({ key }) => key === 'Enter' && send()}`)).manual[0].reason, /destructured/);
});
