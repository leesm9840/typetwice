# typetwice

[한국어](README.ko.md)

Type it once in English, once through an input method. typetwice finds, proves and fixes Enter handlers that break Korean, Japanese and Chinese typing.

On a Mac, a person who types Korean, Japanese or Chinese presses Enter to finish a character or accept a conversion. A handler like this one takes that Enter as "send":

```jsx
<input onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
```

Korean users get their last syllable sent a second time. Japanese and Chinese users send half a sentence. In Chrome on Windows and Linux the same code works, so tests rarely show it.

![One Enter in Chrome on macOS. With onKeyDown a Korean message is sent twice and a Japanese one too early. With onKeyPress, a native form, or onKeyDown plus the check, both work.](docs/one-enter.png)

## Use it

```bash
git clone https://github.com/leesm9840/typetwice
cd typetwice
npm install

node bin/typetwice.js scan ../my-app/src      # list unsafe handlers
node bin/typetwice.js fix  ../my-app/src      # show the changes
node bin/typetwice.js fix  ../my-app/src --write
```

To see it happen in a real browser, install the driver and point `check` at a running page. It replays the order of events that macOS produces, so it works on any system, including a Linux build server.

```bash
npm install playwright-core
npx playwright-core install chromium
node bin/typetwice.js check http://localhost:5173 --click "Open chat"
```

```
BROKEN    <input> Message
            acts on the Enter that only confirms a conversion (Japanese, Chinese)
            sends the last Korean syllable again on its own
```

`scan` and `check` exit with code 1 when they find a problem, so they can stop a build. `check` exits with code 2 when it found no field to test.

| Command | What it does |
| --- | --- |
| `scan <path...> [--json]` | Reads React source and lists Enter handlers on text fields: unsafe, guarded, or on keypress |
| `fix <path...> [--write]` | Adds the missing check. Handlers it cannot change safely are listed for you to edit |
| `check <url> [--selector css] [--click text] [--with-shim] [--channel chrome]` | Types into every visible field, in English and through an input method, and compares |
| `shim` | Prints a 1 kB snippet for the page head that protects every field on the page |

## Fix it by hand

```js
if (e.nativeEvent.isComposing || e.keyCode === 229) return;   // React
if (e.isComposing || e.keyCode === 229) return;               // plain DOM
```

Check both. In some Safari versions the composition has already ended when the key arrives, and only 229 is left. A native `<form onSubmit>` needs no check.

## Why this exists

We scanned 12,780 React sites written by 88 AI models ([a public dataset](https://huggingface.co/datasets/lmarena-ai/arena-webdev-preferences) from July 2026).

- 996 of them handle Enter in a text field themselves. **2** check for composition.
- In a browser that replayed the macOS order of events, 583 of 589 unprotected `onKeyDown` handlers acted on an Enter that only confirmed a conversion. None of 24 `onKeyPress` handlers and none of 96 native forms did.
- The snippet repaired 579 of 584 broken fields. The source fix repaired 204 of 207.

On real Macs (macOS 15.8 and 26.7), typing through Apple's own Korean, Japanese and Chinese input methods produced the same order of events. In Chrome, 37 TodoMVC apps behaved as predicted in all 74 trials on each of two Macs. The test is in [test/real-macos](test/real-macos).

In the browser we typed into each field with finished text and again through the replayed input method, and compared both with a page on which Enter was not pressed.

## Limits

- Chrome and Safari on a Mac are affected. Firefox on a Mac names the key `Process`, and Safari reports no composition for Korean, so those cases work.
- Phones were not tested.
- `scan` and `fix` follow functions within one file. A handler imported from another file is reported as unreadable, not as safe.
- `scan` and `fix` look at handlers on the text field itself. A handler on a surrounding element or on `window` can react to the same Enter. `check` finds those, and the snippet covers them.
- `check` tests fields that are visible after the page has loaded and after the clicks you give it.
- Vue, Svelte and plain HTML work with `check` and `shim`, but not with `scan` and `fix`.

## Tests

```bash
npm test
```

The browser tests run when `playwright-core` is installed and are skipped otherwise.

MIT License
