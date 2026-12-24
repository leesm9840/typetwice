// Runs inside the page before the app does.
(() => {
  if (window.__typetwice) return;
  const S = { field: null, sets: 0, calls: 0, base: null };
  const wrap = (o, k) => { const f = o[k]; if (typeof f === 'function') o[k] = function (...a) { S.calls++; return f.apply(this, a); }; };
  wrap(window, 'fetch'); wrap(XMLHttpRequest.prototype, 'send');
  for (const k of ['alert', 'confirm', 'prompt', 'open']) window[k] = () => { S.calls++; return k === 'confirm'; };
  for (const C of [HTMLInputElement, HTMLTextAreaElement]) {
    const d = Object.getOwnPropertyDescriptor(C.prototype, 'value');
    Object.defineProperty(C.prototype, 'value', { ...d, set(v) { if (this === S.field && d.get.call(this) !== String(v)) S.sets++; return d.set.call(this, v); } });
  }
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 3 && r.height > 3 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.disabled && !e.readOnly; };
  const all = (selector) => [...document.querySelectorAll(selector || 'input,textarea,[contenteditable]')].filter((e) => {
    if (e.tagName === 'INPUT' && !['', 'text', 'search'].includes((e.getAttribute('type') || '').toLowerCase())) return false;
    if (e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA' && !e.isContentEditable) return false;
    return visible(e);
  });
  const count = (t, w) => (w ? t.split(w).length - 1 : 0);
  const own = () => (S.field ? S.field.value ?? S.field.innerText : '');
  const text = () => { let t = document.body.innerText || ''; if (S.field?.isContentEditable && own()) t = t.replace(own(), ''); return t; };
  window.__typetwice = {
    fields: (s) => all(s).map((e, index) => ({ index, tag: e.tagName.toLowerCase(), label: e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.name || e.id || '' })),
    pick: (s, i) => { const e = all(s)[i]; if (!e) return false; S.field = e; e.scrollIntoView({ block: 'center' }); e.focus(); if (e.select) e.select(); return document.activeElement === e; },
    mark: () => { S.sets = 0; S.calls = 0; },
    look: (word, tail) => { const t = text(), f = S.field, present = !!f?.isConnected && f.checkVisibility(); const v = present ? own() : null;
      return { value: v, typed: v == null ? null : v.includes(word), present, sets: S.sets, calls: S.calls, url: location.href, echo: count(t, word),
        tail: tail ? t.split('\n').filter((l) => l.includes(tail) && !l.includes(word)).length : 0 }; },
  };
})();
