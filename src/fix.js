// Adds the composition guard to unsafe Enter handlers. Text edits only, so formatting and comments survive.
import ts from 'typescript';
import { analyze } from './analyze.js';

const guardOf = (event) => /nativeEvent$/.test(event)
  ? { yes: `${event}.isComposing || ${event}.keyCode === 229`, no: `!${event}.isComposing && ${event}.keyCode !== 229` }
  : { yes: `${event}.nativeEvent.isComposing || ${event}.keyCode === 229`, no: `!${event}.nativeEvent.isComposing && ${event}.keyCode !== 229` };

const isAnd = (n) => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
const isOr = (n) => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken;

/** Returns { code, fixed, manual }. `manual` lists handlers that need a person (for example a destructured event). */
export function fix(path, text) {
  const { handlers } = analyze(path, text);
  const edits = new Map(), manual = [];
  let fixed = 0;
  const add = (pos, end, value) => edits.set(`${pos}:${end}`, { pos, end, value });
  for (const h of handlers) {
    if (h.verdict !== 'unsafe') continue;
    if (h.event === 'keyup') { manual.push({ ...h, reason: 'keyup arrives after the composition has ended; move this handler to keydown' }); continue; }
    const tests = h.tests.filter((t) => t.modifier !== 'ctrl');
    if (tests.some((t) => !t.event)) { manual.push({ ...h, reason: 'the event object is destructured, so there is nothing to ask' }); continue; }
    for (const t of tests) {
      const g = guardOf(t.event), n = t.node, src = n.getText(), start = n.getStart(), end = n.getEnd(), p = n.parent;
      if (t.kind === 'case') {
        const s = t.switchNode, at = s.getStart();
        const indent = /[^\n]*$/.exec(text.slice(0, at))[0].match(/^\s*/)[0];
        if (ts.isBlock(s.parent) || ts.isSourceFile(s.parent) || ts.isCaseClause(s.parent)) add(at, at, `if (${g.yes}) return;\n${indent}`);
        else manual.push({ ...h, reason: 'switch statement without a block' });
      } else if (t.kind === 'notEqual') {
        const v = `${src} || ${g.yes}`;
        add(start, end, isAnd(p) ? `(${v})` : v);
      } else {
        const v = `${src} && ${g.no}`;
        add(start, end, ts.isBinaryExpression(p) && !isAnd(p) && !isOr(p) ? `(${v})` : v);
      }
    }
    fixed++;
  }
  let code = text;
  for (const e of [...edits.values()].sort((a, b) => b.pos - a.pos || b.end - a.end)) code = code.slice(0, e.pos) + e.value + code.slice(e.end);
  return { code, fixed, manual, changed: code !== text };
}
