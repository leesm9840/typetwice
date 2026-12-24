/*! enter-guard (typetwice) MIT
 * Paste into <head> before the app's own scripts.
 * While an input method is composing, the Enter key belongs to the input method. This keeps that one key press,
 * and the keyup that belongs to it, away from the app's handlers. The composed text is still committed as usual. */
(function () {
  if (typeof window === 'undefined' || window.__enterGuard) return;
  window.__enterGuard = true;
  var swallowUp = false;
  function isEnter(e) { return e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter'; }
  window.addEventListener('keydown', function (e) {
    if (!isEnter(e)) return;
    // isComposing: Chrome, Edge, Firefox. 229: Safari versions that report the key after the composition has ended.
    swallowUp = e.isComposing || e.keyCode === 229;
    if (swallowUp) e.stopImmediatePropagation();
  }, true);
  window.addEventListener('keyup', function (e) {
    if (swallowUp && isEnter(e)) { swallowUp = false; e.stopImmediatePropagation(); }
  }, true);
})();
