// One text field and one way of handling Enter. The page reports every event and everything that was sent.
export const page = (impl, run, shim) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${run}</title>
${impl === 'snippet' ? `<script>${shim}</script>` : ''}
<body style="font:24px system-ui;padding:40px"><p>${run}</p>
${impl === 'form' ? '<form id="form">' : ''}<input id="box" autofocus autocomplete="off" style="font:inherit;width:90%">${impl === 'form' ? '</form>' : ''}<ul id="list"></ul>
<script>
const box = document.getElementById('box'), log = [], sent = [];
for (const type of ['keydown', 'keypress', 'keyup', 'compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input'])
  addEventListener(type, (e) => { if (e.target === box) log.push([type, e.key ?? '', e.keyCode ?? '', e.isComposing ?? '', e.data ?? '', box.value]); }, true);
const send = () => { if (!box.value) return; sent.push(box.value); const li = document.createElement('li'); li.textContent = box.value; list.append(li); box.value = ''; };
const enter = (e) => e.key === 'Enter';
({
  keydown: () => box.addEventListener('keydown', (e) => { if (enter(e)) send(); }),
  snippet: () => box.addEventListener('keydown', (e) => { if (enter(e)) send(); }),
  composing: () => box.addEventListener('keydown', (e) => { if (enter(e) && !e.isComposing) send(); }),
  both: () => box.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) return; if (enter(e)) send(); }),
  keypress: () => box.addEventListener('keypress', (e) => { if (enter(e)) send(); }),
  form: () => document.getElementById('form').addEventListener('submit', (e) => { e.preventDefault(); send(); }),
  none: () => {},
})[${JSON.stringify(impl)}]();
box.focus();
const tick = async () => {
  try {
    const r = await fetch('/report', { method: 'POST', body: JSON.stringify({ run: ${JSON.stringify(run)}, ua: navigator.userAgent, focused: document.hasFocus() && document.activeElement === box, value: box.value, log, sent }) });
    const { next } = await r.json(); if (next && next !== location.pathname) return location.replace(next);
  } catch {}
  setTimeout(tick, 120);
};
tick();
</script></body></html>`;
