// Finds Enter handlers on text fields and tells whether they leave the composing Enter to the input method.
import ts from 'typescript';

const KEY_ATTR = /^onKey(Down|Up|Press)(Capture)?$/;
const TEXT_TYPES = new Set(['', 'text', 'search']);
const FIELD_COMPONENT = /(input|textarea|textfield|textbox|searchbar|editor|composer)$/i;
export const GUARD = /isComposing|(keyCode|which)\s*(===?|!==?)\s*229|229\s*(===?|!==?)\s*[\w.$?]*(keyCode|which)|\b\w*[cC]ompos(ing|ition)\w*(\.current)?\b|\bisIme\w*|\bime[A-Z]\w*/;
const K = ts.SyntaxKind;

const isFn = (n) => !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n));
const unwrap = (n) => {
  while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n))) n = n.expression;
  return n;
};
export function parse(path, text) {
  const kind = /\.ts$/.test(path) ? ts.ScriptKind.TS : /\.(jsx|m?js)$/.test(path) ? ts.ScriptKind.JSX : ts.ScriptKind.TSX;
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
}
const propName = (n) => ts.isPropertyAccessExpression(n) ? n.name.text
  : ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) ? n.argumentExpression.text : null;

// The event object and property behind an expression such as `e.key`, `e.key.toLowerCase()` or a destructured `key`.
function keyExpr(n, vars) {
  n = unwrap(n);
  if (!n) return null;
  const p = propName(n);
  if (p && ['key', 'code', 'keyCode', 'which', 'charCode'].includes(p)) return { prop: p, event: n.expression.getText() };
  if (ts.isIdentifier(n) && vars.has(n.text)) return vars.get(n.text);
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && /^to(Lower|Upper)Case$/.test(n.expression.name.text)) return keyExpr(n.expression.expression, vars);
  return null;
}
const literal = (n) => { n = unwrap(n); return n && ts.isStringLiteralLike(n) ? n.text : n && ts.isNumericLiteral(n) ? +n.text : undefined; };
const isEnter = (v, p) => (typeof v === 'string' && /^(numpad)?enter$/i.test(v)) || (v === 13 && p !== 'key' && p !== 'code');

function modifierOf(n) {
  let c = n;
  while (c.parent && (ts.isParenthesizedExpression(c.parent) || (ts.isBinaryExpression(c.parent)
    && [K.AmpersandAmpersandToken, K.BarBarToken].includes(c.parent.operatorToken.kind)))) c = c.parent;
  const t = c.getText().replace(/!\s*[\w.$?]*(ctrlKey|metaKey|altKey|shiftKey)/g, '');
  return /ctrlKey|metaKey/.test(t) ? 'ctrl' : '';
}

/** Every comparison with Enter inside a function body. */
export function enterTests(fn) {
  const vars = new Map(), out = [];
  const bind = (pattern, event) => {
    for (const e of pattern.elements) {
      const k = (e.propertyName || e.name).getText();
      if (['key', 'code', 'keyCode', 'which'].includes(k) && ts.isIdentifier(e.name)) vars.set(e.name.text, { prop: k, event });
    }
  };
  for (const p of fn.parameters || []) if (ts.isObjectBindingPattern(p.name)) bind(p.name, null);
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && n.initializer) {
      if (ts.isIdentifier(n.name)) { const k = keyExpr(n.initializer, vars); if (k) vars.set(n.name.text, k); }
      else if (ts.isObjectBindingPattern(n.name)) bind(n.name, n.initializer.getText());
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      const eq = op === K.EqualsEqualsEqualsToken || op === K.EqualsEqualsToken;
      const ne = op === K.ExclamationEqualsEqualsToken || op === K.ExclamationEqualsToken;
      if (eq || ne) for (const [a, b] of [[n.left, n.right], [n.right, n.left]]) {
        const k = keyExpr(a, vars);
        if (k && isEnter(literal(b), k.prop)) { out.push({ ...k, kind: ne ? 'notEqual' : 'equal', node: n }); break; }
      }
    }
    if (ts.isSwitchStatement(n)) {
      const k = keyExpr(n.expression, vars);
      if (k) for (const c of n.caseBlock.clauses) if (ts.isCaseClause(c) && isEnter(literal(c.expression), k.prop)) out.push({ ...k, kind: 'case', node: c, switchNode: n });
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ['includes', 'has'].includes(n.expression.name.text) && n.arguments.length === 1) {
      const k = keyExpr(n.arguments[0], vars), arr = unwrap(n.expression.expression);
      if (k && arr && ts.isArrayLiteralExpression(arr) && arr.elements.some((e) => isEnter(literal(e), k.prop))) out.push({ ...k, kind: 'list', node: n });
    }
    ts.forEachChild(n, visit);
  };
  if (fn.body) visit(fn.body);
  return out.map((t) => ({ ...t, modifier: modifierOf(t.node) }));
}

/** Analyze one source file. Returns the key handlers on text fields plus the fields that rely on a native form. */
export function analyze(path, text) {
  const sf = parse(path, text), fns = new Map(), handlers = [], fields = [];
  const register = (name, f) => { if (name && f && !fns.has(name)) fns.set(name, f); };
  const fnOf = (e) => {
    e = unwrap(e);
    if (isFn(e)) return e;
    if (e && ts.isCallExpression(e) && /(useCallback|useEvent|useEffectEvent|debounce|throttle)$/.test(e.expression.getText()) && e.arguments[0]) return fnOf(e.arguments[0]);
    return null;
  };
  (function collect(n) {
    if (ts.isFunctionDeclaration(n) && n.name) register(n.name.text, n);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) register(n.name.text, fnOf(n.initializer));
    if (ts.isMethodDeclaration(n)) register(n.name.getText(), n);
    if (ts.isPropertyDeclaration(n) && n.initializer) register(n.name.getText(), fnOf(n.initializer));
    ts.forEachChild(n, collect);
  })(sf);
  const resolve = (e, d = 0) => {
    e = unwrap(e);
    if (!e || d > 3) return [];
    if (isFn(e)) return [e];
    if (ts.isIdentifier(e)) return fns.has(e.text) ? [fns.get(e.text)] : [];
    if (ts.isPropertyAccessExpression(e)) return fns.has(e.name.text) ? [fns.get(e.name.text)] : [];
    if (ts.isConditionalExpression(e)) return [...resolve(e.whenTrue, d + 1), ...resolve(e.whenFalse, d + 1)];
    if (ts.isBinaryExpression(e)) return [...resolve(e.left, d + 1), ...resolve(e.right, d + 1)];
    if (ts.isCallExpression(e)) {
      const out = [], c = unwrap(e.expression);
      if (ts.isIdentifier(c) && fns.has(c.text)) {
        const body = fns.get(c.text).body;
        const inner = body && !ts.isBlock(body) ? unwrap(body)
          : body && ts.isBlock(body) ? unwrap(body.statements.find((s) => ts.isReturnStatement(s) && s.expression && isFn(unwrap(s.expression)))?.expression) : null;
        if (isFn(inner)) out.push(inner);
      }
      for (const a of e.arguments) out.push(...resolve(a, d + 1));
      return out;
    }
    return [];
  };
  // the handler plus the local functions it hands the event to
  const withHelpers = (f) => {
    const all = [f], names = (f.parameters || []).map((p) => p.name.getText());
    (function visit(n) {
      if (ts.isCallExpression(n)) {
        const c = unwrap(n.expression);
        if (ts.isIdentifier(c) && fns.has(c.text) && n.arguments.some((a) => names.includes(a.getText())) && !all.includes(fns.get(c.text))) all.push(fns.get(c.text));
      }
      ts.forEachChild(n, visit);
    })(f.body || f);
    return all;
  };
  const attributes = (el) => {
    const m = {};
    for (const a of el.attributes.properties) if (ts.isJsxAttribute(a)) m[a.name.getText()] = a.initializer === undefined ? true : ts.isJsxExpression(a.initializer) ? a.initializer.expression : a.initializer;
    return m;
  };
  const formOf = (n) => { for (let p = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && /^(form|\w*Form|motion\.form)$/.test(p.openingElement.tagName.getText())) return p.openingElement; return null; };
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  (function visit(n) {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText(), base = tag.replace(/^motion\./, ''), A = attributes(n);
      const type = A.type && A.type !== true ? (ts.isStringLiteralLike(A.type) ? A.type.text.toLowerCase() : '{}') : '';
      const isField = base === 'input' ? TEXT_TYPES.has(type) || type === '{}' : base === 'textarea' || A.contentEditable !== undefined || (/^[A-Z]/.test(base) && FIELD_COMPONENT.test(base));
      if (isField) {
        const form = formOf(n), FA = form ? attributes(form) : null;
        const mine = Object.keys(A).filter((k) => KEY_ATTR.test(k) && A[k] && A[k] !== true);
        if (!mine.length) fields.push({ tag, line: line(n), form: !!(FA && (FA.onSubmit || FA.action)) });
        for (const k of mine) {
          const list = resolve(A[k]).flatMap(withHelpers), tests = list.flatMap((f) => enterTests(f).map((t) => ({ ...t, fn: f })));
          const source = list.map((f) => f.getText()).join('\n');
          const event = 'key' + KEY_ATTR.exec(k)[1].toLowerCase();
          const plain = tests.filter((t) => t.modifier !== 'ctrl');
          const guarded = GUARD.test(source);
          const verdict = !list.length ? 'unknown' : !plain.length ? 'no-enter' : guarded ? 'guarded' : event === 'keypress' ? 'safe-by-event' : 'unsafe';
          handlers.push({ path, line: line(A[k]), tag, attribute: k, event, verdict, guarded, tests, source: source.slice(0, 600) });
        }
      }
    }
    ts.forEachChild(n, visit);
  })(sf);
  return { path, handlers, fields, sourceFile: sf };
}
